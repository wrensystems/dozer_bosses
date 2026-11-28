import pytest
from rest_framework.test import APIClient

from apps.evacuation.models import Household
from apps.mutual_aid.models import AidFulfillment, AidOffer, AidRequest


pytestmark = pytest.mark.django_db


def client_for(household):
    return APIClient(HTTP_X_HOUSEHOLD_TOKEN=str(household.access_token))


def test_owner_receipts_remaining_matches_and_resolution():
    owner, helper = Household.objects.create(), Household.objects.create()
    req = AidRequest.objects.create(household=owner, primary_aid_type="food_water", latitude=53, longitude=-112)
    base = f"/api/requests/{req.pk}/"
    food = AidOffer.objects.create(primary_aid_type="food", capacity=1)
    water = AidOffer.objects.create(primary_aid_type="water", capacity=2)
    claim = {"offer_id": food.pk, "categories": ["food"]}
    client = client_for(owner)
    assert client_for(helper).post(base+"fulfill/", claim, format="json").status_code == 403
    assert client_for(helper).post(base+"resolve/", {}, format="json").status_code == 403
    assert client.post(base+"fulfill/", {**claim, "categories": ["food", "medication"]}, format="json").status_code == 400
    for _ in range(2):
        result = client.post(base+"fulfill/", claim, format="json")
        assert result.status_code == 200, result.content
        assert result.json()["remaining_categories"] == ["water"]
    assert AidFulfillment.objects.count() == 1
    food.refresh_from_db()
    assert food.capacity == 0
    matches = client.get(base+"matches/?coverage=1").json()
    assert matches["coverage"] == {"covered": ["water"], "unmatched": []}
    assert matches["matches"][0]["compatible_categories"] == ["water"]
    assert client.get("/api/mutual-aid/map/").json()["features"][0]["properties"]["aid_types"] == ["water"]
    assert client.post(base+"fulfill/", {"offer_id":water.pk,"categories":["water"]}, format="json").json()["remaining_categories"] == []
    for _ in range(2):
        assert client.post(base+"resolve/", {}, format="json").json()["status"] == "resolved"
    assert client.get("/api/requests/").json() == []
    assert client.get(f"/api/offers/{water.pk}/matches/").json() == []
    assert not client.get("/api/mutual-aid/map/").json()["features"]
    assert client.patch(base, {"description": "new need"}, format="json").status_code == 400


def test_last_household_slot_is_shared_between_direct_and_general_offers():
    owner, provider, other = [Household.objects.create() for _ in range(3)]
    general = AidOffer.objects.create(primary_aid_type="food_water", capacity=1, household=provider)
    req = AidRequest.objects.create(household=owner, primary_aid_type="food_water")
    other_req = AidRequest.objects.create(household=other, primary_aid_type="water")
    direct_data = {"aid_request":req.pk, "source_offer":general.pk, "primary_aid_type":"food_water", "capacity":1}
    assert client_for(other).post("/api/offers/", direct_data, format="json").status_code == 400
    direct = client_for(provider).post("/api/offers/", direct_data, format="json")
    assert direct.status_code == 201, direct.content
    endpoint = f"/api/requests/{req.pk}/fulfill/"
    for offer_id, category in [(direct.json()["id"], "food"), (general.pk, "water")]:
        result = client_for(owner).post(endpoint, {"offer_id":offer_id,"categories":[category]}, format="json")
        assert result.status_code == 200, result.content
    general.refresh_from_db()
    assert general.capacity == 0
    payload = {"offer_id":general.pk, "categories":["water"]}
    assert client_for(other).post(f"/api/requests/{other_req.pk}/fulfill/", payload, format="json").status_code == 400
    assert client_for(provider).patch(f"/api/offers/{general.pk}/", {"expected_capacity":1,"capacity":5}, format="json").status_code == 400
    assert AidFulfillment.objects.count() == 2
