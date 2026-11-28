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
    "members": [{"name": "Ada", "age": 40}],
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
