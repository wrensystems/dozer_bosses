import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

pytestmark = pytest.mark.django_db
User = get_user_model()

SURVEY = {
    "contact_name": "Ada Lee",
    "phone": "555-0100",
    "street_address": "1 Main St",
    "survey_completed": True,
    "members": [{"name": "Ada", "age": 40, "phone": "555-0101", "email": "ada@example.com"}],
    "dependents": [{"name": "Grandma", "age": 82, "category": "elderly"}],
    "vehicles": [{"description": "Blue truck", "capacity": 4, "status": "will_take"}],
    "safety_plan": {"muster_point": "High school", "evacuation_routes": "Route 9 north"},
}


def auth_client(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


def resident_client(token):
    client = APIClient()
    client.credentials(HTTP_X_HOUSEHOLD_TOKEN=str(token))
    return client


def create_household(data=SURVEY):
    res = APIClient().post("/api/households/", data, format="json")
    assert res.status_code == 201
    return res.data


def test_staff_login():
    User.objects.create_user("boss", password="s3cure-Pass!9", is_staff=True)
    res = APIClient().post("/api/auth/login/", {"username": "boss", "password": "s3cure-Pass!9"})
    assert res.status_code == 200 and res.data["user"]["is_staff"]


def test_anonymous_survey_persists_to_database():
    from apps.evacuation.models import Household

    created = create_household()
    h = Household.objects.get(access_token=created["access_token"])
    assert h.owner is None and h.survey_completed
    assert h.street_address == "1 Main St"
    assert h.members.get().phone == "555-0101"
    assert h.dependents.get().category == "elderly"
    assert h.vehicles.get().status == "will_take"
    assert h.safety_plan.muster_point == "High school"


def test_resume_and_edit_with_token_replaces_lists():
    from apps.evacuation.models import Household

    created = create_household()
    client = resident_client(created["access_token"])
    assert client.get("/api/households/me/").data["members"][0]["name"] == "Ada"
    res = client.put("/api/households/me/", {**SURVEY, "members": []}, format="json")
    assert res.status_code == 200
    h = Household.objects.get(pk=created["id"])
    assert h.members.count() == 0 and h.vehicles.count() == 1
    assert Household.objects.count() == 1


def test_missing_or_wrong_token_is_rejected():
    create_household()
    assert APIClient().get("/api/households/me/").status_code == 404
    other = resident_client("00000000-0000-0000-0000-000000000000")
    assert other.get("/api/households/me/").status_code == 404
    assert resident_client("not-a-uuid").put("/api/households/me/", {}, format="json").status_code == 404


def test_admin_list_requires_staff_and_hides_token():
    created = create_household()
    assert APIClient().get("/api/admin/households/").status_code in (401, 403)
    user = User.objects.create_user("ada", password="x")
    assert auth_client(user).get("/api/admin/households/").status_code == 403
    staff = User.objects.create_user("boss", password="x", is_staff=True)
    client = auth_client(staff)
    assert len(client.get("/api/admin/households/").data) == 1
    detail = client.get(f"/api/admin/households/{created['id']}/").data
    assert detail["street_address"] == "1 Main St" and "access_token" not in detail


def test_each_step_saved_incrementally_is_returned_on_resume():
    """Mimics the questionnaire: create on step 1, then PUT the full payload after each step."""
    created = create_household({"contact_name": "David T", "phone": "7802849864"})
    client = resident_client(created["access_token"])
    state = client.get("/api/households/me/").data
    steps = [
        {"members": SURVEY["members"]},
        {"street_address": "1 Main St", "city": "Edmonton"},
        {"dependents": SURVEY["dependents"]},
        {"vehicles": SURVEY["vehicles"]},
        {"safety_plan": SURVEY["safety_plan"]},
    ]
    for changes in steps:
        state = {**state, **changes}
        state = client.put("/api/households/me/", state, format="json").data
        assert client.get("/api/households/me/").data == state

    final = client.get("/api/households/me/").data
    assert final["contact_name"] == "David T" and final["city"] == "Edmonton"
    assert final["members"][0]["name"] == "Ada" and final["dependents"][0]["name"] == "Grandma"
    assert final["vehicles"][0]["description"] == "Blue truck"
    assert final["safety_plan"]["evacuation_routes"] == "Route 9 north"


def test_pets_round_trip_and_are_replaced_on_save():
    pets = [{"name": "Rex", "species": "dog", "count": 1, "needs_carrier": False, "vet_name": "Dr Vet", "vet_phone": "555-0199"},
            {"name": "Tweety", "species": "bird", "needs_carrier": True, "special_needs": "Medication daily"}]
    token = create_household({**SURVEY, "pets": pets})["access_token"]
    client = resident_client(token)
    got = client.get("/api/households/me/").data
    assert [p["name"] for p in got["pets"]] == ["Rex", "Tweety"]
    assert got["pets"][1]["needs_carrier"] is True and got["pets"][0]["vet_phone"] == "555-0199"
    got["pets"] = got["pets"][:1]
    assert len(client.put("/api/households/me/", got, format="json").data["pets"]) == 1
    staff = auth_client(User.objects.create_user("s", password="x", is_staff=True))
    assert staff.get(f"/api/admin/households/{got['id']}/").data["pets"][0]["name"] == "Rex"


def test_seed_demo_is_idempotent_and_complete():
    from django.core.management import call_command
    from apps.evacuation.management.commands.seed_demo import DEMO_TOKEN
    call_command("seed_demo")
    call_command("seed_demo")
    client = APIClient()
    client.credentials(HTTP_X_HOUSEHOLD_TOKEN=str(DEMO_TOKEN))
    r = client.get("/api/households/me/")
    assert r.status_code == 200
    d = r.data
    assert len(d["members"]) == 3 and len(d["pets"]) == 1 and len(d["vehicles"]) == 2
    assert d["safety_plan"]["muster_point"] and d["safety_plan"]["gas_valve_location"]
