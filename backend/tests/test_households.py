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


def test_register_and_login():
    client = APIClient()
    res = client.post("/api/auth/register/", {"username": "ada", "password": "s3cure-Pass!9"})
    assert res.status_code == 201 and res.data["token"]
    res = client.post("/api/auth/login/", {"username": "ada", "password": "s3cure-Pass!9"})
    assert res.status_code == 200


def test_survey_roundtrip():
    client = auth_client(User.objects.create_user("ada", password="x"))
    assert client.put("/api/households/me/", SURVEY, format="json").status_code == 200
    data = client.get("/api/households/me/").data
    assert data["members"][0]["name"] == "Ada"
    assert data["safety_plan"]["muster_point"] == "High school"


def test_admin_list_requires_staff():
    user = User.objects.create_user("ada", password="x")
    assert auth_client(user).get("/api/admin/households/").status_code == 403
    staff = User.objects.create_user("boss", password="x", is_staff=True)
    assert auth_client(staff).get("/api/admin/households/").status_code == 200


def test_survey_persists_to_database_and_replaces_lists():
    from apps.evacuation.models import Household

    user = User.objects.create_user("ada", password="x")
    client = auth_client(user)
    client.put("/api/households/me/", SURVEY, format="json")
    h = Household.objects.get(owner=user)
    assert h.street_address == "1 Main St" and h.survey_completed
    assert h.members.get().phone == "555-0101"
    assert h.dependents.get().category == "elderly"
    assert h.vehicles.get().status == "will_take"
    assert h.safety_plan.muster_point == "High school"

    # editing later replaces the lists rather than duplicating them
    client.put("/api/households/me/", {**SURVEY, "members": []}, format="json")
    assert h.members.count() == 0
    assert h.vehicles.count() == 1


def test_users_only_see_their_own_household():
    a = auth_client(User.objects.create_user("a", password="x"))
    b = auth_client(User.objects.create_user("b", password="x"))
    a.put("/api/households/me/", SURVEY, format="json")
    assert b.get("/api/households/me/").data["street_address"] == ""
