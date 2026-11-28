from datetime import datetime, timedelta, timezone
from unittest.mock import Mock

import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

from apps.mapping import alerts, feeds, wildfires
from apps.mapping.upstream import FeedError

NOW = datetime(2026, 11, 28, 16, tzinfo=timezone.utc)


@pytest.fixture(autouse=True)
def clean_cache():
    cache.clear()
    yield
    cache.clear()


def point(object_id):
    return {
        "type": "Feature", "id": object_id,
        "geometry": {"type": "Point", "coordinates": [-112.4, 58.2]},
        "properties": {"OBJECTID": object_id, "LABEL": f"HWF-{object_id}-2026",
                       "FIRE_TYPE": "Wildfire", "FIRE_STATUS": "Being Held",
                       "ASSESSMENT_ASSISTANCE_DATE": 0, "AREA_ESTIMATE": 1.2,
                       "FIRE_STATUS_DATE": "2026/11/28 07:12:00",
                       "SECRET_TEST_FIELD": "private"},
    }


def test_arcgis_pages_exact_inventory_and_public_fields(monkeypatch):
    monkeypatch.setattr(wildfires, "PAGE_SIZE", 2)
    reader = Mock()
    reader.json.side_effect = [
        {"objectIdFieldName": "OBJECTID", "objectIds": [3, 1, 2]},
        {"type": "FeatureCollection", "features": [point(2), point(1)]},
        {"type": "FeatureCollection", "features": [point(3)]},
    ]
    result = wildfires.layer_features(reader, 0)
    assert {x["properties"]["incident_id"] for x in result} == {"HWF-1-2026", "HWF-2-2026", "HWF-3-2026"}
    properties = result[0]["properties"]
    assert properties["status"] == "Being Held"
    assert properties["size_ha"] == 1.2
    assert properties["observed_at"] == "1970-01-01T00:00:00Z"
    assert properties["status_date_local"] == "2026/11/28 07:12:00"
    assert "SECRET_TEST_FIELD" not in properties
    assert reader.json.call_args_list[1].args[1]["objectIds"] == "1,2"


@pytest.mark.parametrize("response", [
    {"type": "FeatureCollection", "features": []},
    {"type": "FeatureCollection", "features": [point(3), point(3)]},
    {"type": "FeatureCollection", "features": [dict(point(2), geometry={"type": "Point", "coordinates": [52, -115]})]},
    {"type": "FeatureCollection", "features": [point(2)], "exceededTransferLimit": True},
    {"error": {"message": "service unavailable"}},
])
def test_incomplete_or_invalid_arcgis_result_rejects_entire_refresh(response):
    reader = Mock()
    reader.json.side_effect = [{"objectIdFieldName": "OBJECTID", "objectIds": [2]}, response]
    with pytest.raises(FeedError):
        wildfires.layer_features(reader, 0)


def test_arcgis_null_ids_must_be_confirmed_empty():
    reader = Mock()
    reader.json.side_effect = [{"objectIdFieldName": "OBJECTID", "objectIds": None}, {"count": 0}]
    assert wildfires.layer_features(reader, 8) == []
    reader.json.side_effect = [{"objectIdFieldName": "OBJECTID", "objectIds": None}, {"count": 12}]
    with pytest.raises(FeedError):
        wildfires.layer_features(reader, 8)


def cap(identifier="A", kind="Alert", event="wildfire", scope="Public", expires="2026-11-28T17:00:00Z", refs=""):
    return f"""<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
    <identifier>{identifier}</identifier><sender>AEMA</sender><sent>2026-11-28T15:00:00Z</sent>
    <scope>{scope}</scope><msgType>{kind}</msgType><status>Actual</status><references>{refs}</references>
    <info><language>en-CA</language><event>{event}</event><severity>Severe</severity>
    <expires>{expires}</expires><area><areaDesc>Example County</areaDesc>
    <polygon>54,-115 54,-114 55,-115 54,-115</polygon></area></info></alert>"""


def feed(*documents):
    entries = ''.join(f'<entry><content>{doc}</content></entry>' for doc in documents)
    return f'<feed xmlns="http://www.w3.org/2005/Atom"><updated>2026-11-28T15:30:00Z</updated>{entries}</feed>'.encode()


def test_alerts_exclude_superseded_expired_private_and_tests():
    reader = Mock()
    reader.read.return_value = feed(
        cap(), cap("B", kind="Cancel", refs="AEMA,A,2026-11-28T15:00:00Z"),
        cap("C", expires="2026-11-28T15:55:00Z"), cap("D", scope="Restricted"),
        cap("E", event="Test Message"), cap("F"),
    )
    rows, source_updated = alerts.collect(reader, NOW)
    assert source_updated == "2026-11-28T15:30:00Z"
    assert len(rows) == 1
    assert rows[0]["properties"]["name"] == "wildfire"
    assert rows[0]["properties"]["status"] == "Severe"
    assert rows[0]["geometry"]["coordinates"][0][0] == [-115.0, 54.0]


@pytest.mark.parametrize("xml", [
    b"<html/>", b"<feed/>", b'<!DOCTYPE test><feed/>',
    feed("<unexpected/>"),
    feed().replace(b"</feed>", b'<link rel="next" href="https://unrelated.invalid/"/></feed>'),
    feed().replace(b"</feed>", b'<entry><link href="https://unrelated.invalid/payload.xml"/></entry></feed>'),
])
def test_unrecognized_alert_payload_is_not_an_empty_feed(xml):
    reader = Mock()
    reader.read.return_value = xml
    with pytest.raises(FeedError):
        alerts.collect(reader, NOW)
    assert reader.read.call_count == 1


def test_feed_api_cache_success_failure_cooldown_and_old_snapshot(monkeypatch):
    clock = Mock(return_value=NOW)
    upstream = Mock(return_value=([point(1)], None))
    monkeypatch.setattr(feeds, "now", clock)
    monkeypatch.setattr(feeds, "refresh", upstream)
    client = APIClient()
    path = "/api/map/feeds/wildfires/"
    first = client.get(path)
    assert first.status_code == 200 and first.data["state"] == "fresh"
    assert client.get(path).data["state"] == "cached"
    assert upstream.call_count == 1
    clock.return_value += timedelta(minutes=6)
    upstream.side_effect = FeedError("secret detail")
    stale = client.get(path)
    assert stale.data["state"] == "stale" and stale.data["features"] == [point(1)]
    assert stale.data["retrieved_at"] == first.data["retrieved_at"]
    assert "secret detail" not in str(stale.data)
    assert client.get(path).data["state"] == "stale" and upstream.call_count == 2
    clock.return_value += timedelta(days=1)
    failed = client.get(path)
    assert failed.status_code == 503 and failed.data["state"] == "unavailable"
    assert failed.data["count"] is None
    assert client.get(path).status_code == 503 and upstream.call_count == 3
    assert client.post(path).status_code == 405


def test_small_perimeter_survives_generalization_and_keeps_capture_time():
    polygon = {"type": "Polygon", "coordinates": [[[-116.0, 55.0], [-116.1, 55.0], [-116.0, 55.1], [-116.0, 55.0]]]}
    row = {"type": "Feature", "id": 104, "properties": {"OBJECTID": 104, "FireNumber": "RWF-101-2026",
           "FIRE_STATUS": "Under Control", "AREA_ESTIMATE": 0, "CaptreDate": 1000,
           "GISFeatureLastUpdated": 2000}, "geometry": polygon}
    reader = Mock()
    reader.json.side_effect = [
        {"objectIdFieldName": "OBJECTID", "objectIds": [104]},
        {"type": "FeatureCollection", "features": [dict(row, geometry=None)]},
        {"type": "FeatureCollection", "features": [row]},
    ]
    result, = wildfires.layer_features(reader, 4)
    assert result["geometry"] == polygon and result["properties"]["size_ha"] == 0
    assert result["properties"]["observed_at"] == "1970-01-01T00:00:01Z"
    assert result["properties"]["updated_at"] == "1970-01-01T00:00:02Z"
    assert "maxAllowableOffset" in reader.json.call_args_list[1].args[1]
    assert "maxAllowableOffset" not in reader.json.call_args_list[2].args[1]


def test_official_empty_feed_does_not_accept_html_or_malformed_alternate():
    reader = Mock()
    reader.read.return_value = feed().replace(b"</feed>", b'<entry><link href="https://[bad/payload.xml"/></entry></feed>')
    with pytest.raises(FeedError):
        alerts.collect(reader, NOW)


def test_alert_links_only_fetch_government_cap_and_leave_unmapped_areas_without_pins():
    reader = Mock()
    base = "2026/11/28/2026-11-28T13_55_13-06_00=AlbertaEmergencyManagementAgency=A"
    page = f"https://www.alberta.ca/aea/cap/{base}.htm"
    index = feed().replace(b"</feed>", f'<entry><link href="{page}"/></entry></feed>'.encode())
    xml = cap().replace("<polygon>54,-115 54,-114 55,-115 54,-115</polygon>", "")
    reader.read.side_effect = [index, xml.encode()]
    rows, _ = alerts.collect(reader, NOW)
    assert len(rows) == 1 and rows[0]["geometry"] is None
    assert rows[0]["properties"]["unmapped_areas"] == 1
    assert rows[0]["properties"]["source_url"] == page
    assert reader.read.call_args.args[0] == f"https://www.alberta.ca/data/aea/cap/{base}.xml"


def test_cached_alerts_expire_on_read_even_if_upstream_is_unreachable(monkeypatch):
    reader = Mock()
    reader.read.return_value = feed(cap(expires="2026-11-28T16:02:00Z"))
    rows, published = alerts.collect(reader, NOW)
    clock = Mock(return_value=NOW)
    upstream = Mock(return_value=(rows, published))
    monkeypatch.setattr(feeds, "now", clock)
    monkeypatch.setattr(feeds, "refresh", upstream)
    assert feeds.snapshot("alerts")["count"] == 1
    clock.return_value += timedelta(minutes=2)
    assert feeds.snapshot("alerts")["count"] == 0
    assert upstream.call_count == 1
    clock.return_value += timedelta(minutes=4)
    upstream.side_effect = FeedError("timeout")
    response = feeds.snapshot("alerts")
    assert response["count"] == 0 and response["state"] == "stale"


@pytest.mark.parametrize(("event", "response", "expected"), [
    ("Evacuation Alert", "Prepare", "alert"),
    ("Evacuation Order", "Evacuate", "order"),
    ("Wildfire", "Prepare", None),
    ("Hazardous Materials", "Evacuate", None),
    ("Evacuation order lifted", "Monitor", None),
])
def test_cap_warning_classification_requires_explicit_event(event, response, expected):
    reader = Mock()
    xml = cap(event=event).replace("<severity>", f"<responseType>{response}</responseType><severity>")
    reader.read.return_value = feed(xml)
    rows, _ = alerts.collect(reader, NOW)
    props = rows[0]["properties"]
    assert props["evacuation_type"] == expected
    assert props["area_role"] == "warning_coverage"
    assert props["response_types"] == [response]


def order_record(oid, status="Active", expired=None):
    return {"type": "Feature", "id": oid, "properties": {
        "OBJECTID": oid, "name": "Sample issued area", "evacuationorder": status, "issuing_agency": "Example County",
        "evacuationdateissued": 1795878000000, "evacuationdateexpired": expired, "type": "Fire",
        "link_to_alert": "javascript:alert(1)", "comments": "withheld"},
        "geometry": {"type": "Polygon", "coordinates": [[[-115, 53], [-114, 53], [-114, 54], [-115, 53]]] }}


def test_orders_filter_active_status_issued_time_and_expiry_at_serve_time(monkeypatch):
    from apps.mapping import orders
    reader = Mock()
    since = int(NOW.timestamp() * 1000)
    rows = [order_record(1), order_record(2, "Expired"), order_record(3, expired=since),
            order_record(4, expired=since + 60000)]
    reader.json.side_effect = [{"objectIdFieldName": "OBJECTID", "objectIds": [1, 2, 3, 4]},
                              {"type": "FeatureCollection", "features": rows}]
    clock = Mock(return_value=NOW)
    monkeypatch.setattr(feeds, "now", clock)
    monkeypatch.setattr(feeds, "Reader", lambda: reader)
    resp = APIClient().get("/api/map/feeds/orders/")
    assert resp.status_code == 200
    assert resp.data["count"] == 2
    props = resp.data["features"][0]["properties"]
    assert props["status"] == "Active" and props["evacuation_type"] == "order"
    assert props["area_role"] == "order_boundary" and props["expires_at"] is None
    assert props["issuer"] == "Example County" and props["source_url"] == orders.SOURCE_URL
    assert "comments" not in props and "last_edited_user" not in props
    clock.return_value += timedelta(minutes=2)
    assert feeds.snapshot("orders")["count"] == 1 and reader.json.call_count == 2


def test_order_feed_failure_never_means_zero(monkeypatch):
    monkeypatch.setattr(feeds, "refresh", Mock(side_effect=FeedError("timeout")))
    res = APIClient().get("/api/map/feeds/orders/")
    assert res.status_code == 503 and res.data["count"] is None and res.data["state"] == "unavailable"


def test_non_active_status_cannot_leak_into_current_wildfire_layer():
    reader = Mock()
    active, extinguished = point(1), point(2)
    extinguished["properties"]["FIRE_STATUS"] = "Extinguished"
    reader.json.side_effect = [{"objectIdFieldName": "OBJECTID", "objectIds": [1, 2]},
                              {"type": "FeatureCollection", "features": [extinguished, active]}]
    features = wildfires.layer_features(reader, 0)
    assert [f["properties"]["status"] for f in features] == ["Being Held"]


def test_old_publisher_index_is_stale_even_after_a_successful_retrieval(monkeypatch):
    upstream = Mock(return_value=([], "2026-11-27T12:00:00Z"))
    monkeypatch.setattr(feeds, "now", lambda: NOW)
    monkeypatch.setattr(feeds, "refresh", upstream)
    for _ in range(2):
        data = feeds.snapshot("alerts")
        assert data["state"] == "stale" and data["retrieved_at"] == "2026-11-28T16:00:00Z"
        assert "publisher" in data["message"].lower()
    assert upstream.call_count == 1
