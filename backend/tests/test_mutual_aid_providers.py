import pytest
from rest_framework.test import APIClient

from apps.evacuation.models import Household
from apps.mutual_aid.models import AidOffer, AidRequest
from apps.mutual_aid.serializers import AidOfferSerializer, AidOfferSubmissionSerializer

pytestmark = pytest.mark.django_db


@pytest.fixture
def household():
    return Household.objects.create(contact_name="Avery Lane", street_address="128 Spruce Drive")


@pytest.fixture
def client(household):
    return APIClient(HTTP_X_HOUSEHOLD_TOKEN=str(household.access_token))


@pytest.mark.parametrize("provider_type", ["organization", "business"])
@pytest.mark.parametrize("direct", [False, True])
def test_provider_offer_round_trips_public_fields_and_additional_categories(client, household, provider_type, direct):
    target = AidRequest.objects.create(primary_aid_type="water") if direct else None
    public_fields = {
        "primary_aid_type": "food",
        "aid_types": ["food", "water"],
        "description": "Boxed meals and water for pickup.",
        "provider_type": provider_type,
        "provider_name": "Neighbourhood Pantry",
        "availability": "available_now",
        "capacity": 0,
        "limitations": "Bring a container.",
        "aid_request": target.pk if direct else None,
    }
    response = client.post("/api/offers/", {**public_fields, "community": "Sample region"}, format="json")
    assert response.status_code == 201
    offer = AidOffer.objects.get(pk=response.data["id"])
    assert offer.household_id == household.pk
    if direct:
        offer.interested_requests.add(target)

    [public_offer] = APIClient().get("/api/offers/", {"category": "water"}).json()
    assert public_offer == response.json()
    for field, value in public_fields.items():
        assert public_offer[field] == value
    assert {"interested_requests", "interested_request_ids", "household", "community"}.isdisjoint(public_offer)


@pytest.mark.parametrize("fields,error_field", [
    ({"provider_type": "organization"}, "provider_name"),
    ({"provider_type": "business", "provider_name": " "}, "provider_name"),
    ({"provider_name": "Personal Name"}, "provider_name"),
    ({"provider_type": "unknown"}, "provider_type"),
    ({"provider_type": "business", "provider_name": "a" * 121}, "provider_name"),
    ({"capacity": -1}, "capacity"),
    ({"capacity": True}, "capacity"),
    ({"capacity": 1.5}, "capacity"),
    ({"capacity": 2147483648}, "capacity"),
    ({"availability": "sometimes"}, "availability"),
    ({"limitations": "x" * 501}, "limitations"),
    ({"aid_types": ["food", "food"]}, "aid_types"),
    ({"aid_types": ["water"]}, "aid_types"),
    ({"aid_types": ["food", "Exact Location"]}, "aid_types"),
    ({"aid_types": ["food", *[f"category_{i}" for i in range(32)]]}, "aid_types"),
    ({"interested_requests": [1]}, "interested_requests"),
])
def test_provider_rejects_invalid_fields(client, fields, error_field):
    response = client.post("/api/offers/", {"primary_aid_type": "food", **fields}, format="json")
    assert response.status_code == 400
    assert error_field in response.json()
    assert not AidOffer.objects.exists()


@pytest.mark.parametrize("field", ["provider_name", "limitations"])
def test_provider_text_rejects_contact_details_and_precise_locations(client, household, field):
    for private in (
        household.contact_name, household.street_address, str(household.access_token),
        "Pickup at 123 Example Street", "Private community", "(780) 555-0134", "resident@example.test", "53.712348",
    ):
        body = {
            "primary_aid_type": "water", "provider_type": "business", "provider_name": "Water Cooperative",
            "community": "Private community", "latitude": 53.712348, "longitude": -113.625,
            field: private,
        }
        response = client.post("/api/offers/", body, format="json")
        assert response.status_code == 400
        assert field in response.json()
        assert private not in response.content.decode()


def test_partial_provider_validation_uses_final_fields(household):
    offer = AidOffer.objects.create(
        primary_aid_type="water", aid_types=["water"], provider_type="organization",
        provider_name="Pantry", limitations="Pickup at reception", household=household,
    )
    for updates, field in (
        ({"primary_aid_type": "food"}, "aid_types"),
        ({"provider_type": "individual"}, "provider_name"),
        ({"community": "reception"}, "limitations"),
    ):
        serializer = AidOfferSubmissionSerializer(offer, data=updates, partial=True, context={"household": household})
        assert not serializer.is_valid()
        assert field in serializer.errors
    serializer = AidOfferSubmissionSerializer(
        offer, data={"capacity": 0, "availability": "unavailable"}, partial=True, context={"household": household}
    )
    assert serializer.is_valid(), serializer.errors
    serializer.save()
    offer.refresh_from_db()
    assert (offer.capacity, offer.availability, offer.provider_name) == (0, "unavailable", "Pantry")


def test_individual_offers_never_serialize_an_individual_name(household):
    offer = AidOffer.objects.create(primary_aid_type="gas", household=household, provider_name=household.contact_name)
    assert AidOfferSerializer(offer).data["provider_name"] == ""


def test_provider_can_withdraw_after_household_contact_changes(client, household):
    created = client.post("/api/offers/", {
        "primary_aid_type": "food", "provider_type": "business", "provider_name": "Valley Market",
        "availability": "available_now", "capacity": 1,
    }, format="json")
    assert created.status_code == 201
    household.contact_name = "Valley"
    household.save(update_fields=["contact_name"])

    url = f"/api/offers/{created.data['id']}/"
    response = client.patch(url, {"availability": "unavailable", "capacity": 0}, format="json")
    assert response.status_code == 200
    assert response.data["availability"] == "unavailable"
    assert response.data["capacity"] == 0
    assert client.patch(url, {}, format="json").status_code == 400
    assert client.patch(url, {"capacity": -1}, format="json").status_code == 400
