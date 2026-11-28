from datetime import date

import pytest
from django.contrib.auth import get_user_model
from django.utils.dateparse import parse_datetime
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from apps.evacuation.models import Household
from apps.mutual_aid.models import AidOffer, AidRequest, SocialMediaRecord

pytestmark = pytest.mark.django_db


@pytest.fixture
def household():
    user = get_user_model().objects.create_user("mutual-aid-owner")
    return Household.objects.create(owner=user)


@pytest.fixture
def submitted_request(household):
    return AidRequest.objects.create(
        primary_aid_type="food_water",
        aid_types=["food_water", "transportation"],
        description="Drinking water requested at a reception centre.",
        priority="low",
        household=household,
        community="Private street address",
        latitude=53.546128392,
        longitude=-113.493822642,
    )


@pytest.fixture
def submitted_offer(household, submitted_request):
    return AidOffer.objects.create(
        primary_aid_type="food_water",
        description="Drinking water available at a reception centre.",
        priority="low",
        household=household,
        community="Private pickup address",
        aid_request=submitted_request,
    )


@pytest.fixture
def historical_source():
    def create(direction):
        return SocialMediaRecord.objects.create(
            record_id={"request": "r_0000000000000001", "offer": "r_0000000000000002"}[direction],
            event_id="test_wildfire",
            platform="test-platform",
            source_name="https://example.test/private-source",
            date=date(2023, 8, 16),
            date_week="2023-W33",
            origin_region="Private origin region",
            destination_region="Private destination region",
            direction=direction,
            primary_aid_type="accommodation",
            aid_types=["accommodation", "transportation"],
            urgency="immediate",
            paraphrase="Temporary accommodation during an evacuation.",
            paraphrase_withheld=False,
            is_organised_effort=False,
            mentions_animals=False,
        )

    return create


@pytest.fixture
def historical_request(historical_source):
    source = historical_source("request")
    return AidRequest.objects.create(
        source_record=source,
        is_demonstration=True,
        primary_aid_type="accommodation",
        aid_types=["accommodation", "transportation"],
        description=source.paraphrase,
        priority="high",
    )


@pytest.fixture
def historical_offer(historical_source):
    source = historical_source("offer")
    return AidOffer.objects.create(
        source_record=source,
        is_demonstration=True,
        primary_aid_type="accommodation",
        description=source.paraphrase,
        priority="high",
    )


@pytest.fixture
def staff_client():
    staff = get_user_model().objects.create_user("mutual-aid-staff", is_staff=True)
    token = Token.objects.create(user=staff)
    return APIClient(HTTP_AUTHORIZATION=f"Token {token.key}")


@pytest.mark.parametrize(
    ("route", "submitted_fixture", "historical_fixture"),
    [
        ("/api/requests/", "submitted_request", "historical_request"),
        ("/api/offers/", "submitted_offer", "historical_offer"),
    ],
)
def test_public_lists_separate_submitted_and_historical_entries(
    route, submitted_fixture, historical_fixture, request
):
    submitted = request.getfixturevalue(submitted_fixture)
    historical = request.getfixturevalue(historical_fixture)
    client = APIClient()

    for filters, expected, status in (
        ({}, submitted, "submitted"),
        ({"is_demonstration": "false"}, submitted, "submitted"),
        ({"is_demonstration": "true"}, historical, "historical_demonstration"),
    ):
        response = client.get(route, filters)

        assert response.status_code == 200
        results = response.json()
        assert isinstance(results, list)
        assert [entry["id"] for entry in results] == [expected.pk]
        assert results[0]["status"] == status
        assert results[0]["is_demonstration"] is expected.is_demonstration


def test_request_filters_match_multiple_categories_primary_fallback_and_exact_priority(
    submitted_request, historical_request
):
    fallback = AidRequest.objects.create(primary_aid_type="transportation", priority="low")
    AidRequest.objects.create(
        primary_aid_type="transportation_extra", aid_types=["transportation_extra"], priority="low"
    )
    medium = AidRequest.objects.create(primary_aid_type="transportation", priority="medium")
    client = APIClient()

    for filters, expected_ids in (
        ({"category": "transportation", "priority": "low"}, {submitted_request.pk, fallback.pk}),
        ({"category": "transportation", "priority": "medium"}, {medium.pk}),
        (
            {"is_demonstration": "true", "category": "transportation", "priority": "high"},
            {historical_request.pk},
        ),
    ):
        response = client.get("/api/requests/", filters)

        assert response.status_code == 200
        assert {entry["id"] for entry in response.json()} == expected_ids


def test_offer_filters_match_primary_category_or_historical_category_exactly(
    submitted_offer, historical_offer
):
    AidOffer.objects.create(primary_aid_type="food_water_extra", priority="low")
    medium = AidOffer.objects.create(primary_aid_type="food_water", priority="medium")
    client = APIClient()

    for filters, expected_ids in (
        ({"category": "food_water", "priority": "low"}, [submitted_offer.pk]),
        ({"category": "food_water", "priority": "medium"}, [medium.pk]),
        (
            {"is_demonstration": "true", "category": "transportation", "priority": "high"},
            [historical_offer.pk],
        ),
    ):
        response = client.get("/api/offers/", filters)

        assert response.status_code == 200
        assert [entry["id"] for entry in response.json()] == expected_ids


@pytest.mark.parametrize("route", ["/api/requests/", "/api/offers/"])
@pytest.mark.parametrize(
    "filters",
    [
        {"is_demonstration": "maybe"},
        {"priority": "urgent"},
        {"category": ""},
        {"category": "a" * 33},
    ],
)
def test_public_lists_reject_invalid_known_filters(route, filters):
    assert APIClient().get(route, filters).status_code == 400


def test_submitted_request_dto_exposes_only_rounded_location(submitted_request):
    client = APIClient()
    response = client.get(f"/api/requests/{submitted_request.pk}/")

    assert response.status_code == 200
    data = response.json()
    assert parse_datetime(data["created_at"]) == submitted_request.created_at
    assert data == {
        "id": submitted_request.pk,
        "primary_aid_type": "food_water",
        "aid_types": ["food_water", "transportation"],
        "description": "Drinking water requested at a reception centre.",
        "priority": "low",
        "is_demonstration": False,
        "status": "submitted",
        "location": {"latitude": 53.5, "longitude": -113.5},
        "source": None,
        "created_at": data["created_at"],
    }
    assert client.get("/api/requests/").json() == [data]


def test_historical_request_detail_exposes_only_public_source_fields(historical_request):
    client = APIClient()
    response = client.get(f"/api/requests/{historical_request.pk}/")

    assert response.status_code == 200
    data = response.json()
    assert data == {
        "id": historical_request.pk,
        "primary_aid_type": "accommodation",
        "aid_types": ["accommodation", "transportation"],
        "description": "Temporary accommodation during an evacuation.",
        "priority": "high",
        "is_demonstration": True,
        "status": "historical_demonstration",
        "location": None,
        "source": {
            "event_id": "test_wildfire",
            "date_week": "2023-W33",
            "direction": "request",
            "primary_aid_type": "accommodation",
            "aid_types": ["accommodation", "transportation"],
            "urgency": "immediate",
        },
        "created_at": None,
    }
    assert client.get("/api/requests/", {"is_demonstration": "true"}).json() == [data]


def test_submitted_offer_dto_exposes_linked_request_id(submitted_offer, submitted_request):
    response = APIClient().get("/api/offers/")

    assert response.status_code == 200
    [data] = response.json()
    assert parse_datetime(data["created_at"]) == submitted_offer.created_at
    assert data == {
        "id": submitted_offer.pk,
        "primary_aid_type": "food_water",
        "aid_types": ["food_water"],
        "description": "Drinking water available at a reception centre.",
        "priority": "low",
        "is_demonstration": False,
        "status": "submitted",
        "location": None,
        "source": None,
        "created_at": data["created_at"],
        "aid_request": submitted_request.pk,
    }


def test_historical_offer_dto_exposes_public_source_fields_and_nullable_request(historical_offer):
    response = APIClient().get("/api/offers/", {"is_demonstration": "true"})

    assert response.status_code == 200
    assert response.json() == [
        {
            "id": historical_offer.pk,
            "primary_aid_type": "accommodation",
            "aid_types": ["accommodation", "transportation"],
            "description": "Temporary accommodation during an evacuation.",
            "priority": "high",
            "is_demonstration": True,
            "status": "historical_demonstration",
            "location": None,
            "source": {
                "event_id": "test_wildfire",
                "date_week": "2023-W33",
                "direction": "offer",
                "primary_aid_type": "accommodation",
                "aid_types": ["accommodation", "transportation"],
                "urgency": "immediate",
            },
            "created_at": None,
            "aid_request": None,
        }
    ]


def test_missing_request_detail_returns_404(submitted_request):
    assert APIClient().get(f"/api/requests/{submitted_request.pk + 1}/").status_code == 404


def test_public_reads_ignore_stale_staff_credentials(submitted_request):
    client = APIClient(HTTP_AUTHORIZATION="Token stale-token")

    assert client.get("/api/requests/").status_code == 200
    assert client.get(f"/api/requests/{submitted_request.pk}/").status_code == 200
    assert client.get("/api/offers/").status_code == 200


@pytest.mark.parametrize("route", ["/api/requests/", "/api/offers/"])
def test_submission_requires_household_token_resolution(route, household, staff_client):
    payload = {"primary_aid_type": "food_water", "description": "Water available."}
    spoofed_payload = {**payload, "household": household.pk, "household_id": household.pk}

    for client, body, headers in (
        (APIClient(), payload, {}),
        (APIClient(), spoofed_payload, {"HTTP_X_HOUSEHOLD_TOKEN": "fake-household-token"}),
        (APIClient(HTTP_AUTHORIZATION="Token stale-token"), payload, {}),
        (staff_client, spoofed_payload, {}),
    ):
        response = client.post(route, body, format="json", **headers)

        assert response.status_code == 503
        assert response.json()["code"] == "household_token_unavailable"
        assert not AidRequest.objects.exists()
        assert not AidOffer.objects.exists()


def test_request_priority_rejects_anonymous_clients_and_nonstaff_tokens(household, submitted_request):
    route = f"/api/requests/{submitted_request.pk}/"
    token = Token.objects.create(user=household.owner)

    assert APIClient().patch(route, {"priority": "high"}, format="json").status_code == 401
    client = APIClient(HTTP_AUTHORIZATION=f"Token {token.key}")
    assert client.patch(route, {"priority": "high"}, format="json").status_code == 403
    submitted_request.refresh_from_db()
    assert submitted_request.priority == "low"


def test_staff_can_update_only_submitted_request_priority(staff_client, submitted_request):
    route = f"/api/requests/{submitted_request.pk}/"
    before = AidRequest.objects.values().get(pk=submitted_request.pk)

    response = staff_client.patch(route, {"priority": "unclassified"}, format="json")

    assert response.status_code == 200
    assert response.json()["priority"] == "unclassified"
    after = AidRequest.objects.values().get(pk=submitted_request.pk)
    assert after.pop("updated_at") >= before.pop("updated_at")
    assert after == {**before, "priority": "unclassified"}


@pytest.mark.parametrize(
    "payload", [{}, {"priority": "urgent"}, {"priority": "high", "description": "Modified"}]
)
def test_staff_priority_update_rejects_invalid_or_additional_fields(
    staff_client, submitted_request, payload
):
    route = f"/api/requests/{submitted_request.pk}/"
    before = AidRequest.objects.values().get(pk=submitted_request.pk)

    assert staff_client.patch(route, payload, format="json").status_code == 400

    assert AidRequest.objects.values().get(pk=submitted_request.pk) == before


def test_staff_cannot_change_historical_request_priority(staff_client, historical_request):
    route = f"/api/requests/{historical_request.pk}/"

    assert staff_client.patch(route, {"priority": "low"}, format="json").status_code == 403

    historical_request.refresh_from_db()
    assert historical_request.priority == "high"
