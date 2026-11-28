import pytest
from rest_framework.test import APIClient

from apps.evacuation.models import Household
from apps.mutual_aid.models import AidOffer, AidRequest


pytestmark = pytest.mark.django_db


def resident():
    household = Household.objects.create()
    return APIClient(HTTP_X_HOUSEHOLD_TOKEN=str(household.access_token))


def test_households_review_a_match_and_explicitly_exchange_interest():
    requester, provider, outsider = resident(), resident(), resident()
    public = APIClient()
    request = requester.post("/api/requests/", {
        "description": "We need water tonight."
    }, format="json").json()
    assert request["primary_aid_type"] == "other"
    assert request["classification"]["inferred_aid_types"] == ["water"]
    assert request["classification"]["suggested_priority"] == "medium"
    assert request["priority"] == "medium"
    assert request["priority_source"] == "automatic"
    offer = provider.post("/api/offers/", {
        "primary_aid_type": "food", "aid_types": ["food", "water"], "availability": "available_now",
        "provider_type": "business", "provider_name": "Valley Market", "limitations": "Pickup only", "capacity": 3,
    }, format="json").json()
    req_path, offer_path = f'/api/requests/{request["id"]}/', f'/api/offers/{offer["id"]}/'
    assert public.get("/api/requests/", {"category": "water"}).json() == [request]
    assert public.get("/api/offers/", {"category": "water"}).json() == [offer]
    assert public.get(req_path + "matches/").json()[0]["entry"] == offer
    assert public.get(offer_path + "matches/").json()[0]["entry"] == request

    ask = req_path + f'offers/{offer["id"]}/interest/'
    for client, expected in ((public, 404), (outsider, 403), (provider, 403)):
        assert client.post(ask, {}, format="json").status_code == expected
    for _ in range(2):
        assert requester.post(ask, {}, format="json").json() == {"request_id": request["id"], "offer_id": offer["id"]}
    assert not AidOffer.objects.filter(aid_request_id=request["id"]).exists()
    assert requester.get(req_path).json()["asked_offer_ids"] == [offer["id"]]
    private_detail = provider.get(offer_path)
    assert private_detail.json()["interested_request_ids"] == [request["id"]]
    assert "no-store" in private_detail["Cache-Control"]
    for viewer in (public, requester, outsider):
        assert "interested_request_ids" not in viewer.get(offer_path).json()
    for viewer in (public, provider, outsider):
        assert "asked_offer_ids" not in viewer.get(req_path).json()
    assert public.get(offer_path + "matches/").json()[0]["entry"] == request

    for client, expected in ((public, 404), (outsider, 403)):
        assert client.patch(offer_path, {"capacity": 0}, format="json").status_code == expected
    assert provider.patch(offer_path, {"aid_request": request["id"]}, format="json").status_code == 400
    assert provider.patch(offer_path, {"capacity": 0}, format="json").json()["capacity"] == 0
    assert requester.post(ask, {}, format="json").status_code == 400
    assert public.get(req_path + "matches/").json() == []
    assert provider.patch(offer_path, {"capacity": 2}, format="json").status_code == 200

    direct = provider.post("/api/offers/", {
        "aid_request": request["id"], "primary_aid_type": "water", "description": "Two cases available."
    }, format="json")
    assert direct.status_code == 201 and direct.json()["aid_request"] == request["id"]
    assert requester.post(req_path + f'offers/{direct.json()["id"]}/interest/', {}, format="json").status_code == 400
    assert AidRequest.objects.get().priority == "medium"
    assert AidOffer.objects.get(pk=offer["id"]).capacity == 2


def test_description_changes_update_inference_and_automatic_priority():
    client = resident()
    request = client.post("/api/requests/", {
        "primary_aid_type": "food", "description": "Need food and a ride immediately."
    }, format="json").json()
    assert request["classification"]["suggested_priority"] == "high"
    assert request["classification"]["inferred_aid_types"] == ["transportation"]
    assert request["priority"] == "high"
    path = f'/api/requests/{request["id"]}/'
    updated = client.patch(path, {"description": "Need food."}, format="json").json()
    assert updated["priority"] == "unclassified"
    assert updated["priority_source"] == "automatic"
    assert AidRequest.objects.get(pk=request["id"]).priority == "unclassified"
    assert updated["classification"]["suggested_priority"] == "unclassified"
    assert updated["classification"]["inferred_aid_types"] == []
    assert updated["aid_types"] == ["food"]
    for field in ("classification", "inferred_aid_types", "suggested_priority"):
        assert client.patch(path, {field: "high"}, format="json").status_code == 400
