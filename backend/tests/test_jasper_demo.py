import pytest
from django.contrib.auth import get_user_model
from django.db import connections
from django.test.utils import CaptureQueriesContext
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from apps.evacuation.models import EvacuationNotice, Household
from apps.mutual_aid.models import AidOffer, AidRequest

BASE = "/api/demo/jasper/"
pytestmark = pytest.mark.django_db(databases=["default", "jasper"])


def test_shared_scenario_api_exists():
    client = APIClient()
    scenario = client.get(BASE + "scenario/").json()
    assert scenario["counts"] == {"requests": 21, "offers": 18}
    history = scenario["historical_mutual_aid"]
    assert (history["directions"]["request"], history["directions"]["offer"]) == (21, 18)
    assert client.get(BASE + "requests/?is_demonstration=true").json() == []
    assert client.get(BASE + "offers/?is_demonstration=true").json() == []


def test_replay_provenance_and_public_staging_areas():
    client = APIClient()
    for path, count in (("requests/", 21), ("offers/", 18)):
        records = client.get(BASE + path).json()
        assert {r["replay_source"]["number"] for r in records} == set(range(1, count + 1))
        assert all(r["replay_source"]["basis"] == "Aggregate aid patterns" for r in records)
        assert all(r["source"] is None for r in records)
        assert any(r["location"] is None for r in records)
        assert any(r["location"] and r["location"]["community"] == "Jasper" for r in records)
    features = client.get(BASE + "mutual-aid/map/").json()["features"]
    assert len(features) == 33
    assert {f["properties"]["provider_type"] for f in features} == {"individual", "business", "organization"}
    assert client.get("/api/mutual-aid/map/").json()["features"] == []


def test_legacy_replay_enriches_in_place_and_preserves_participant_records():
    client = APIClient()
    initial = client.get(BASE + "scenario/").json()
    author = participant(BASE)
    entry = author.post(BASE + "requests/", {"description": "Need medication today"}, format="json").json()
    # Recreate the original three fixtures per kind with their original IDs and timestamps.
    for model in (AidRequest, AidOffer):
        original = model.objects.using("jasper")
        original.filter(replay_number__gt=3).delete()
        original.update(replay_number=None)
    edited = AidOffer.objects.using("jasper").order_by("pk").first()
    edited.availability = "unavailable"
    edited.save(using="jasper")
    refreshed = client.get(BASE + "scenario/").json()
    assert refreshed["generation"] == initial["generation"]
    assert refreshed["counts"] == {"requests": 22, "offers": 18}
    assert client.get(BASE + "scenario/").json()["counts"] == refreshed["counts"]
    edited.refresh_from_db()
    assert edited.replay_number == 1 and edited.availability == "unavailable"
    assert "replay_source" not in author.get(BASE + f'requests/{entry["id"]}/').json()


def participant(prefix):
    token = APIClient().post(prefix + "households/", {}, format="json").json()["access_token"]
    return APIClient(HTTP_X_HOUSEHOLD_TOKEN=token)


def test_two_participants_and_live_records_survive_reset_in_isolation():
    live = participant("/api/")
    live_request = live.post("/api/requests/", {"description": "Live water request"}, format="json").json()
    live_notice = EvacuationNotice.objects.create(title="Live only", reason="Live incident")
    with CaptureQueriesContext(connections["default"]) as live_queries:
        public = APIClient()
        initial = public.get(BASE + "scenario/").json()
        assert initial["counts"]["offers"] > 0
        assert initial["incident"]["simulated"]
        assert public.get(BASE + "notices/active/").json() == initial["notice"]
        assert "Live only" not in str(initial)
        first, second = participant(BASE), participant(BASE)
        submission = first.post(BASE + "requests/", {
            "description": "We need water immediately", "latitude": 52.87, "longitude": -118.08
        }, format="json")
        assert submission.status_code == 201, submission.content
        entry = submission.json()
        assert entry["priority_source"] == "automatic"
        detail = BASE + f'requests/{entry["id"]}/'
        assert public.get(detail).json()["can_set_priority"] is True
        assert second.patch(detail, {"priority": "low"}, format="json").status_code == 200
        assert second.patch(detail, {"description": "changed"}, format="json").status_code == 403
        assert public.patch(detail, {"priority": "low"}, format="json").status_code == 404
        assert any(row["id"] == entry["id"] for row in second.get(BASE + "requests/").json())
        features = second.get(BASE + "mutual-aid/map/").json()["features"]
        assert any(f["id"] == f'request-{entry["id"]}' and f["properties"]["priority"] == "low" for f in features)
        assert public.post(BASE + "reset/", {}, format="json").status_code == 400
        assert public.get(BASE + "scenario/").json()["counts"]["requests"] == initial["counts"]["requests"] + 1
        reset = public.post(BASE + "reset/", {"confirm": "jasper"}, format="json").json()
        assert reset["counts"] == initial["counts"]
        assert reset["generation"] != initial["generation"]
        assert second.get(detail).status_code == 404
        assert first.get(BASE + "households/me/").status_code == 404
    assert not list(live_queries)
    assert list(AidRequest.objects.values_list("pk", flat=True)) == [live_request["id"]]
    assert Household.objects.count() == 1
    assert live.get("/api/notices/active/").json()["id"] == live_notice.pk


def test_credentials_and_privileged_routes_cannot_cross_scenarios():
    live = participant("/api/")
    demo = participant(BASE)
    assert demo.get("/api/households/me/").status_code == 404
    assert live.get(BASE + "households/me/").status_code == 404
    staff = get_user_model().objects.create_user("staff", is_staff=True)
    staff_client = APIClient(HTTP_AUTHORIZATION=f"Token {Token.objects.create(user=staff).key}")
    demo_id = demo.get(BASE + "requests/").json()[0]["id"]
    assert staff_client.patch(BASE + f"requests/{demo_id}/", {"priority": "high"}, format="json").status_code == 404
    assert staff_client.get(BASE + "admin/households/").status_code == 404
    assert demo.get(BASE + "auth/me/").status_code == 404
    assert demo.get(BASE + "map/feeds/wildfires/").status_code == 404


def test_historical_data_migrations_only_update_the_database_being_migrated():
    from importlib import import_module

    from django.apps import apps

    from apps.evacuation.models import DeviceCheckIn

    live = Household.objects.create()
    demo = Household.objects.using("jasper").create()
    DeviceCheckIn.objects.create(household=live, needs_emergency_services=True)
    DeviceCheckIn.objects.using("jasper").create(household=demo, needs_emergency_services=True)
    editor = connections["jasper"].schema_editor()
    import_module("apps.evacuation.migrations.0002_household_access_token").fill_tokens(apps, editor)
    import_module("apps.evacuation.migrations.0007_needs_emergency_services").invert(apps, editor)
    assert Household.objects.get().access_token == live.access_token
    assert Household.objects.using("jasper").get().access_token != demo.access_token
    assert DeviceCheckIn.objects.get().needs_emergency_services is True
    assert DeviceCheckIn.objects.using("jasper").get().needs_emergency_services is False
