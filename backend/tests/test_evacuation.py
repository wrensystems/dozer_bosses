import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from apps.evacuation.models import EvacuationNotice
from tests.test_households import auth_client, create_household, resident_client

pytestmark = pytest.mark.django_db
FORM = {"is_safe": True, "has_food": True, "has_water": False, "needs_medical": False, "has_transportation": True}


@pytest.fixture
def admin():
    return auth_client(get_user_model().objects.create_user("boss", password="x", is_staff=True))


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
    resident.put("/api/notices/active/response/", {**FORM, "is_safe": False}, format="json")
    assert resident.get("/api/notices/active/response/").data["is_safe"] is False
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
    bad.put("/api/notices/active/response/", {**FORM, "is_safe": False, "has_transportation": False}, format="json")
    rows = admin.get(f"/api/admin/notices/{notice['id']}/responses/").data
    assert {r["needs_attention"] for r in rows} == {True, False}
    assert rows[0]["needs_attention"] is True  # most recent first, here the unsafe one


def test_extended_safety_plan_round_trips():
    plan = {"safe_exits": "Back door", "child_pickup_name": "Sam", "gas_valve_location": "Garage",
            "pet_plan": "Aunt's house", "insurance_info": "Policy 123", "go_bag_ready": True}
    token = create_household({"safety_plan": plan})["access_token"]
    got = resident_client(token).get("/api/households/me/").data["safety_plan"]
    assert all(got[k] == v for k, v in plan.items())
