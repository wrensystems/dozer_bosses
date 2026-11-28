import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from rest_framework.test import APIClient

from apps.accounts.permissions import IC_GROUP
from apps.evacuation.models import EvacuationNotice
from tests.test_households import auth_client, create_household, resident_client

pytestmark = pytest.mark.django_db
FORM = {"needs_emergency_services": False, "has_food": True, "has_water": False, "needs_medical": False, "has_transportation": True}


@pytest.fixture
def admin():
    """An Incident Commander: issuing and ending notices requires that role."""
    user = get_user_model().objects.create_user("boss", password="x", is_staff=True)
    user.groups.add(Group.objects.get_or_create(name=IC_GROUP)[0])
    return auth_client(user)


def test_no_active_notice_by_default():
    res = APIClient().get("/api/notices/active/")
    assert res.status_code == 200 and not res.data


def test_admin_issues_notice_and_resident_sees_it_until_deactivated(admin):
    res = admin.post("/api/admin/notices/", {"title": "Wildfire", "reason": "Fire near Elm Rd", "message": "Leave now"}, format="json")
    assert res.status_code == 201 and res.data["is_active"]
    seen = APIClient().get("/api/notices/active/").data
    assert seen["title"] == "Wildfire" and seen["reason"] == "Fire near Elm Rd"
    admin.post(f"/api/admin/notices/{res.data['id']}/deactivate/")
    assert not APIClient().get("/api/notices/active/").data


def test_new_notice_replaces_previous_active_one(admin):
    admin.post("/api/admin/notices/", {"title": "A", "reason": "r"}, format="json")
    admin.post("/api/admin/notices/", {"title": "B", "reason": "r"}, format="json")
    assert EvacuationNotice.objects.filter(is_active=True).count() == 1
    assert APIClient().get("/api/notices/active/").data["title"] == "B"


def test_notice_requires_a_reason(admin):
    res = admin.post("/api/admin/notices/", {"title": "A"}, format="json")
    assert res.status_code == 400 and "reason" in res.data


def test_residents_cannot_manage_notices():
    assert APIClient().post("/api/admin/notices/", {"title": "x"}, format="json").status_code in (401, 403)


def test_resident_response_saved_per_notice_and_updatable(admin):
    token = create_household()["access_token"]
    resident = resident_client(token)
    assert resident.put("/api/notices/active/response/", FORM, format="json").status_code == 404
    notice = admin.post("/api/admin/notices/", {"title": "Flood", "reason": "r"}, format="json").data
    assert resident.get("/api/notices/active/response/").data is None
    assert resident.put("/api/notices/active/response/", FORM, format="json").status_code == 200
    resident.put("/api/notices/active/response/", {**FORM, "needs_emergency_services": True}, format="json")
    assert resident.get("/api/notices/active/response/").data["needs_emergency_services"] is True
    assert EvacuationNotice.objects.get(pk=notice["id"]).responses.count() == 1


def test_response_requires_valid_household_token(admin):
    admin.post("/api/admin/notices/", {"title": "Flood", "reason": "r"}, format="json")
    assert APIClient().put("/api/notices/active/response/", FORM, format="json").status_code == 404


def test_stale_check_in_cannot_be_saved_for_a_replacement_notice(admin):
    resident = resident_client(create_household()["access_token"])
    original = admin.post("/api/admin/notices/", {"title": "Flood", "reason": "Rising water"}, format="json").data["id"]
    replacement = admin.post("/api/admin/notices/", {"title": "Wildfire", "reason": "Approaching fire"}, format="json").data["id"]
    url = "/api/notices/active/response/"

    rejected = resident.put(url, {**FORM, "notice": original}, format="json")
    assert rejected.status_code == 409
    assert resident.get(url).data is None
    accepted = resident.put(url, {**FORM, "notice": replacement}, format="json")
    assert accepted.status_code == 200
    assert accepted.data["notice"] == replacement


def test_malformed_check_in_still_returns_a_validation_error(admin):
    resident = resident_client(create_household()["access_token"])
    admin.post("/api/admin/notices/", {"title": "Flood", "reason": "Rising water"}, format="json")
    res = resident.put("/api/notices/active/response/", ["notice"], format="json")
    assert res.status_code == 400


def test_admin_sees_responses_with_attention_flags(admin):
    ok = resident_client(create_household()["access_token"])
    bad = resident_client(create_household()["access_token"])
    notice = admin.post("/api/admin/notices/", {"title": "Fire", "reason": "r"}, format="json").data
    ok.put("/api/notices/active/response/", FORM, format="json")
    bad.put("/api/notices/active/response/", {**FORM, "needs_emergency_services": True, "has_transportation": False}, format="json")
    rows = admin.get(f"/api/admin/notices/{notice['id']}/responses/").data
    assert {r["needs_attention"] for r in rows} == {True, False}
    assert rows[0]["needs_attention"] is True  # most recent first, here the unsafe one


def test_extended_safety_plan_round_trips():
    plan = {"safe_exits": "Back door", "child_pickup_name": "Sam", "gas_valve_location": "Garage",
            "pet_plan": "Aunt's house", "insurance_info": "Policy 123", "go_bag_ready": True}
    token = create_household({"safety_plan": plan})["access_token"]
    got = resident_client(token).get("/api/households/me/").data["safety_plan"]
    assert all(got[k] == v for k, v in plan.items())


def test_device_checkin_saved_without_notice_prefilled_and_updatable():
    client = resident_client(create_household()["access_token"])
    assert client.get("/api/households/me/checkin/").data is None
    assert client.put("/api/households/me/checkin/", FORM, format="json").status_code == 200
    client.put("/api/households/me/checkin/", {**FORM, "needs_emergency_services": True}, format="json")
    assert client.get("/api/households/me/checkin/").data["needs_emergency_services"] is True
    assert APIClient().put("/api/households/me/checkin/", FORM, format="json").status_code in (401, 403, 404)


def test_admin_reads_device_checkins_linked_to_device_id(admin):
    token = create_household()["access_token"]
    resident_client(token).put("/api/households/me/checkin/", {**FORM, "needs_medical": True}, format="json")
    rows = admin.get("/api/admin/checkins/").data
    rows = rows["results"] if isinstance(rows, dict) else rows
    assert rows[0]["device_id"] == token and rows[0]["needs_attention"] is True
    assert APIClient().get("/api/admin/checkins/").status_code in (401, 403)


def test_mock_911_call_is_recorded_for_admins_only_when_services_needed(admin):
    token = create_household()["access_token"]
    client = resident_client(token)
    sent = {**FORM, "needs_emergency_services": True, "mock_911_requested": True}
    assert client.put("/api/households/me/checkin/", sent, format="json").data["mock_911_at"]
    rows = admin.get("/api/admin/checkins/").data
    rows = rows["results"] if isinstance(rows, dict) else rows
    assert rows[0]["mock_911_at"] and rows[0]["device_id"] == token
    # Residents cannot forge the timestamp, and answering "No" clears it.
    client.put("/api/households/me/checkin/", {**FORM, "mock_911_at": "2020-01-01T00:00:00Z"}, format="json")
    assert client.get("/api/households/me/checkin/").data["mock_911_at"] is None


def test_location_is_saved_only_with_explicit_consent_and_exposed_to_admins(admin):
    token = create_household({"contact_name": "Sam", "phone": "555-1234"})["access_token"]
    client = resident_client(token)
    client.put("/api/households/me/checkin/", FORM, format="json")
    spot = {"latitude": 53.85, "longitude": -113.11, "accuracy_m": 20.5}
    assert client.put("/api/households/me/location/", spot, format="json").status_code == 400
    assert client.put("/api/households/me/location/", {**spot, "consent": False}, format="json").status_code == 400
    assert client.get("/api/households/me/location/").data is None
    assert client.put("/api/households/me/location/", {**spot, "consent": True}, format="json").status_code == 200
    rows = admin.get("/api/admin/checkins/").data
    rows = rows["results"] if isinstance(rows, dict) else rows
    assert rows[0]["device_id"] == token and rows[0]["phone"] == "555-1234"
    assert rows[0]["location"]["latitude"] == 53.85 and rows[0]["location"]["captured_at"]
    assert client.put("/api/households/me/location/", {**spot, "latitude": 200, "consent": True}, format="json").status_code == 400
    assert client.delete("/api/households/me/location/").status_code == 204
    assert client.get("/api/households/me/location/").data is None


def test_using_evacuation_route_is_stored_and_old_rows_stay_unanswered(admin):
    token = create_household({})["access_token"]
    client = resident_client(token)
    assert client.put("/api/households/me/checkin/", FORM, format="json").data["using_evacuation_route"] is None
    assert client.put("/api/households/me/checkin/", {**FORM, "using_evacuation_route": True}, format="json").data["using_evacuation_route"] is True
    rows = admin.get("/api/admin/checkins/").data
    rows = rows["results"] if isinstance(rows, dict) else rows
    assert rows[0]["using_evacuation_route"] is True


def test_family_accounted_summary_and_missing_names_for_admins(admin):
    client = resident_client(create_household({"contact_name": "Dana"})["access_token"])
    old = client.put("/api/households/me/checkin/", FORM, format="json").data
    assert old["family_roster"] == [] and old["accounted_summary"] == ""
    body = {**FORM, "family_roster": ["Dana", "Rose", "Biscuit (dog)"], "family_accounted": ["Dana", "Biscuit (dog)"]}
    saved = client.put("/api/households/me/checkin/", body, format="json").data
    assert saved["family_accounted"] == ["Dana", "Biscuit (dog)"]
    rows = admin.get("/api/admin/checkins/").data
    rows = rows["results"] if isinstance(rows, dict) else rows
    assert rows[0]["accounted_summary"] == "2 of 3 accounted" and rows[0]["not_accounted"] == ["Rose"]


UI_CHECKIN = {
    "needs_emergency_services": False, "has_food": False, "has_water": True,
    "needs_medical": False, "has_transportation": True, "mock_911_requested": False,
}


def test_check_in_accepts_exact_ui_payload_and_its_own_echo():
    """Submit sends this payload (no needs_medical question, eat/drink fields); re-submitting the echoed row must also work."""
    client = resident_client(create_household({})["access_token"])
    first = client.put("/api/households/me/checkin/", UI_CHECKIN, format="json")
    assert first.status_code == 200
    echoed = client.put("/api/households/me/checkin/", {**first.data, **UI_CHECKIN}, format="json")
    assert echoed.status_code == 200 and echoed.data["has_water"] is True


def test_check_in_without_a_known_household_is_404_so_the_client_can_recreate_it():
    assert APIClient().put("/api/households/me/checkin/", UI_CHECKIN, format="json").status_code == 404
