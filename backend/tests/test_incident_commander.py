import pytest
from django.contrib.auth import get_user_model
from django.core.management import call_command
from rest_framework.test import APIClient

from apps.evacuation.geo import clean_polygon, point_in_polygon
from apps.accounts.permissions import IC_GROUP
from django.contrib.auth.models import Group
from apps.evacuation.models import EvacuationNotice, Household, SmsMessage
from tests.test_households import auth_client, resident_client

pytestmark = pytest.mark.django_db
# Square around (52.87, -118.08) ± 0.01
SQUARE = [[52.86, -118.09], [52.86, -118.07], [52.88, -118.07], [52.88, -118.09]]


@pytest.fixture
def seeded():
    call_command("seed_jasper")


@pytest.fixture
def ic():
    user = get_user_model().objects.create_user("commander", password="commander12345", is_staff=True)
    user.groups.add(Group.objects.create(name=IC_GROUP))
    res = APIClient().post("/api/auth/login/", {"username": "commander", "password": "commander12345"})
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Token {res.data['token']}")
    return client, res.data["user"]


@pytest.fixture
def staff():
    return auth_client(get_user_model().objects.create_user("clerk", password="x", is_staff=True))


def make(name, lat, lng, phone="780-555-9000"):
    return Household.objects.create(contact_name=name, phone=phone, latitude=lat, longitude=lng)


def test_point_in_polygon_and_validation():
    assert point_in_polygon(52.87, -118.08, SQUARE) and not point_in_polygon(52.9, -118.08, SQUARE)
    assert clean_polygon([[1, 2], [3, 4], [5, 6]]) == [[1.0, 2.0], [3.0, 4.0], [5.0, 6.0]]
    for bad in ([[1, 2]], "x", [[1, 2], [3, 4], [99, 6]], [[1, 2], [3, 4], ["a", 1]]):
        with pytest.raises(ValueError):
            clean_polygon(bad)


@pytest.mark.django_db(databases=["default", "jasper"])
def test_seed_creates_commander_and_about_fifty_clearly_fake_jasper_homes(seeded):
    call_command("seed_jasper")  # idempotent
    assert not Household.objects.exists()
    homes = Household.objects.using("jasper").exclude(latitude=None)
    assert 40 <= homes.count() <= 60
    assert all("(MOCK)" in h.contact_name and h.phone.startswith("780-555-") for h in homes)
    assert all(52.7 < h.latitude < 53.0 and -118.3 < h.longitude < -117.8 for h in homes)


def test_only_incident_commander_is_flagged_and_allowed(ic, staff):
    client, user = ic
    assert user["is_incident_commander"] is True
    assert client.get("/api/admin/map/households/").status_code == 200
    home = make("Live household", 52.87, -118.08)
    assert [h["id"] for h in client.get("/api/admin/map/households/").data] == [home.pk]
    me = staff.get("/api/auth/me/").data
    assert me["is_incident_commander"] is False
    body = {"polygon": SQUARE, "action": "sms", "message": "hi"}
    for url, method in (("/api/admin/map/households/", "get"), ("/api/admin/sms/", "get")):
        assert getattr(staff, method)(url).status_code == 403
    assert staff.post("/api/admin/send-to-area/", body, format="json").status_code == 403
    assert staff.post("/api/admin/notices/", {"title": "x", "reason": "y"}, format="json").status_code == 403
    assert APIClient().post("/api/admin/send-to-area/", body, format="json").status_code in (401, 403)


def test_area_notice_reaches_only_households_inside_polygon(ic):
    client, _ = ic
    inside, outside = make("In", 52.87, -118.08), make("Out", 52.95, -118.08)
    res = client.post("/api/admin/send-to-area/", {"polygon": SQUARE, "action": "notice", "reason": "Wildfire", "title": "Jasper"}, format="json")
    assert res.status_code == 201 and res.data["recipient_count"] == 1 and res.data["households"][0]["id"] == inside.id
    notice = EvacuationNotice.objects.get(id=res.data["notice_id"])
    assert notice.area_polygon == SQUARE and list(notice.households.all()) == [inside]
    seen = resident_client(inside.access_token).get("/api/notices/active/").data
    assert seen["title"] == "Jasper"
    assert not resident_client(outside.access_token).get("/api/notices/active/").data
    assert not APIClient().get("/api/notices/active/").data


def test_mock_sms_is_recorded_not_sent_and_skips_homes_without_phone(ic):
    client, _ = ic
    make("A", 52.87, -118.08, phone="780-555-0001")
    make("B", 52.871, -118.081, phone="")
    make("Far", 53.5, -118.08)
    res = client.post("/api/admin/send-to-area/", {"polygon": SQUARE, "action": "sms", "message": "Leave via Hwy 16 west."}, format="json")
    assert res.status_code == 201 and res.data["mock"] is True
    assert res.data["recipient_count"] == 2 and res.data["sms_sent"] == 1 and res.data["skipped_no_phone"] == 1
    sms = SmsMessage.objects.get()
    assert sms.body.startswith("Leave") and [r.phone for r in sms.recipients.all()] == ["780-555-0001"]
    log = client.get("/api/admin/sms/").data
    assert log[0]["mock"] is True and log[0]["recipients"][0]["name"] == "A"
    assert not EvacuationNotice.objects.exists()


def test_send_validation(ic):
    client, _ = ic
    make("A", 52.87, -118.08)
    post = lambda body: client.post("/api/admin/send-to-area/", body, format="json")
    assert post({"polygon": [[1, 2]], "action": "sms", "message": "x"}).status_code == 400
    assert post({"polygon": SQUARE, "action": "sms"}).status_code == 400
    assert post({"polygon": SQUARE, "action": "notice"}).status_code == 400
    far = [[10, 10], [10, 11], [11, 11]]
    assert post({"polygon": far, "action": "sms", "message": "x"}).status_code == 400


# --- real SMS (Twilio, mocked HTTP) ---
import io
import json
import urllib.error
from unittest import mock

TWILIO_ENV = {
    "TWILIO_ACCOUNT_SID": "ACtest", "TWILIO_AUTH_TOKEN": "tok",
    "TWILIO_FROM_NUMBER": "+15550001111", "SMS_REAL_TEST_NUMBER": "+15550002222",
}


def sms_payload():
    return {"polygon": SQUARE, "action": "sms", "message": "Leave now"}


def test_sms_stays_mock_without_env(ic, monkeypatch):
    for k in TWILIO_ENV:
        monkeypatch.delenv(k, raising=False)
    make("A", 52.87, -118.08)
    client, _ = ic
    with mock.patch("urllib.request.urlopen") as net:
        res = client.post("/api/admin/send-to-area/", sms_payload(), format="json")
    assert res.status_code == 201 and res.data["mock"] is True and res.data["delivery_status"] == "mock"
    net.assert_not_called()
    assert client.get("/api/admin/sms/config/").data == {"real": False, "demo_phone": ""}


def test_real_sms_texts_only_the_test_number(ic, monkeypatch):
    for k, v in TWILIO_ENV.items():
        monkeypatch.setenv(k, v)
    make("A", 52.87, -118.08, phone="780-555-0101")
    make("B", 52.871, -118.081, phone="780-555-0102")
    client, _ = ic
    resp = mock.MagicMock()
    resp.__enter__.return_value.read.return_value = b'{"status": "queued"}'
    with mock.patch("urllib.request.urlopen", return_value=resp) as net:
        res = client.post("/api/admin/send-to-area/", sms_payload(), format="json")
    assert net.call_count == 1
    req = net.call_args[0][0]
    from urllib.parse import parse_qs
    sent = parse_qs(req.data.decode())
    assert sent["To"] == ["+15550002222"]
    assert "would reach 2 residents" in sent["Body"][0] and sent["Body"][0].startswith("[IAPGo demo]")
    assert res.data["mock"] is False and res.data["delivery_status"] == "sent" and res.data["sms_sent"] == 2
    assert client.get("/api/admin/sms/config/").data == {"real": True, "demo_phone": "***2222"}


def test_real_sms_provider_error_is_recorded(ic, monkeypatch):
    for k, v in TWILIO_ENV.items():
        monkeypatch.setenv(k, v)
    make("A", 52.87, -118.08)
    client, _ = ic
    err = urllib.error.HTTPError("u", 400, "bad", {}, io.BytesIO(json.dumps({"message": "Unverified number"}).encode()))
    with mock.patch("urllib.request.urlopen", side_effect=err):
        res = client.post("/api/admin/send-to-area/", sms_payload(), format="json")
    assert res.status_code == 201 and res.data["delivery_status"] == "failed"
    assert "Unverified number" in res.data["delivery_detail"]
    assert SmsMessage.objects.get().delivery_status == "failed"
