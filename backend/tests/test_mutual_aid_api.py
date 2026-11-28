from datetime import date

import pytest
from django.contrib.auth import get_user_model
from django.utils.dateparse import parse_datetime
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from apps.evacuation.models import Household
from apps.mutual_aid.models import AidOffer, AidRequest, SocialMediaRecord
from apps.mutual_aid.serializers import AidRequestSubmissionSerializer

pytestmark = pytest.mark.django_db

NO_TIMING_SIGNAL = {
    "inferred_aid_types": [], "suggested_priority": "unclassified",
    "priority_explanation": "The description gives no clear timeframe for assistance.",
    "emergency_guidance": False,
}
DEFAULT_PROVIDER = {
    "provider_type": "individual", "provider_name": "", "availability": "by_arrangement",
    "capacity": None, "limitations": "",
}


@pytest.fixture
def household():
    user = get_user_model().objects.create_user("mutual-aid-owner")
    return Household.objects.create(owner=user)


@pytest.fixture
def resident_client(household):
    return APIClient(HTTP_X_HOUSEHOLD_TOKEN=str(household.access_token))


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


def test_map_projects_only_public_fields_with_rounded_geojson_points(household):
    entry = AidRequest.objects.create(
        primary_aid_type="water", aid_types=["water", "food"],
        description="Need water and a ride right now. Contact resident@example.test.",
        priority="low", priority_source="staff", household=household,
        community="Private community", latitude=53.546128392, longitude=-113.493822642,
    )
    offer = AidOffer.objects.create(
        primary_aid_type="water", provider_type="organization", provider_name="Community Pantry",
        availability="available_now", capacity=5, description="Private pickup notes",
        limitations="Private provider notes", household=household,
        latitude=53.6471238, longitude=-113.528126,
    )

    response = APIClient().get("/api/mutual-aid/map/", HTTP_ACCEPT="application/geo+json")

    assert response.status_code == 200
    assert response["Content-Type"] == "application/geo+json"
    assert "no-store" in response["Cache-Control"]
    assert response.json() == {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature", "id": f"request-{entry.pk}",
                "geometry": {"type": "Point", "coordinates": [-113.5, 53.5]},
                "properties": {
                    "kind": "request", "id": entry.pk, "provider_type": "individual", "provider_name": "",
                    "aid_types": ["water", "food", "transportation"], "priority": "low",
                    "priority_source": "staff", "availability": None,
                },
            },
            {
                "type": "Feature", "id": f"offer-{offer.pk}",
                "geometry": {"type": "Point", "coordinates": [-113.5, 53.6]},
                "properties": {
                    "kind": "offer", "id": offer.pk, "provider_type": "organization",
                    "provider_name": "Community Pantry", "aid_types": ["water"], "priority": "unclassified",
                    "priority_source": None, "availability": "available_now",
                },
            },
        ],
    }


def test_map_includes_only_located_current_requests_and_available_general_offers(
    historical_request, historical_offer,
):
    location = {"latitude": 0, "longitude": 0}
    for historical in (historical_request, historical_offer):
        historical.latitude = historical.longitude = 0
        historical.save(update_fields=["latitude", "longitude"])
    current = AidRequest.objects.create(primary_aid_type="water", **location)
    available = AidOffer.objects.create(primary_aid_type="water", **location)
    AidRequest.objects.create(primary_aid_type="water")
    AidOffer.objects.create(primary_aid_type="water")
    AidOffer.objects.create(primary_aid_type="water", aid_request=current, **location)
    AidOffer.objects.create(primary_aid_type="water", availability="unavailable", **location)
    AidOffer.objects.create(primary_aid_type="water", capacity=0, **location)

    response = APIClient().get("/api/mutual-aid/map/", {"is_demonstration": "true"})

    assert response.status_code == 200
    assert {feature["id"] for feature in response.json()["features"]} == {
        f"request-{current.pk}", f"offer-{available.pk}",
    }


@pytest.mark.parametrize("provider_type,provider_name", [
    ("individual", "Resident Name"),
    ("business", "resident@example.test"),
    ("organization", "Private community"),
    ("business", "Formerly Public Pantry"),
])
def test_map_blanks_unsafe_stored_provider_names(provider_type, provider_name, household):
    household.contact_name = "Formerly Public Pantry"
    household.save(update_fields=["contact_name"])
    offer = AidOffer.objects.create(
        primary_aid_type="water", provider_type=provider_type, provider_name=provider_name,
        household=household, community="Private community", latitude=53.5, longitude=-113.5,
    )

    response = APIClient().get("/api/mutual-aid/map/")

    assert response.status_code == 200
    [feature] = response.json()["features"]
    assert feature["id"] == f"offer-{offer.pk}"
    assert feature["properties"]["provider_name"] == ""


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
        "classification": NO_TIMING_SIGNAL,
        "priority": "low",
        "priority_source": "legacy",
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
        **DEFAULT_PROVIDER,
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


def test_detail_edit_permissions_match_credentials_and_are_private(
    household, submitted_request, historical_request, staff_client
):
    route = f"/api/requests/{submitted_request.pk}/"
    owner_header = {"HTTP_X_HOUSEHOLD_TOKEN": str(household.access_token)}
    other_header = {"HTTP_X_HOUSEHOLD_TOKEN": str(Household.objects.create().access_token)}
    public = APIClient().get(route).json()

    for client, headers, can_edit, can_set_priority in (
        (APIClient(), owner_header, True, False),
        (APIClient(), other_header, False, False),
        (APIClient(), {"HTTP_X_HOUSEHOLD_TOKEN": "expired"}, False, False),
        (APIClient(), {**owner_header, "HTTP_AUTHORIZATION": "Token stale"}, False, False),
        (staff_client, {}, False, True),
        (staff_client, other_header, False, True),
        (staff_client, owner_header, True, True),
    ):
        response = client.get(route, **headers)
        assert response.status_code == 200
        expected = {**public, "can_edit": can_edit, "can_set_priority": can_set_priority}
        if can_edit:
            expected["asked_offer_ids"] = []
            expected["confirmed_categories"] = []
        assert response.json() == expected

    archive = staff_client.get(f"/api/requests/{historical_request.pk}/", **owner_header).json()
    assert archive["can_edit"] is False
    assert archive["can_set_priority"] is False

    for headers in ({}, owner_header):
        response = APIClient().get(route, **headers)
        assert {"authorization", "x-household-token"} <= set(response.headers["Vary"].lower().split(", "))
        assert {"private", "no-store"} <= set(response.headers["Cache-Control"].split(", "))


def test_resident_creates_unclassified_request_with_public_response(resident_client, household):
    payload = {
        "primary_aid_type": "food_water",
        "aid_types": ["food_water", "transportation"],
        "description": "Drinking water requested at a reception centre.",
        "community": "Private street address",
        "latitude": 53.546128392,
        "longitude": -113.493822642,
    }

    response = resident_client.post("/api/requests/", payload, format="json")

    assert response.status_code == 201
    data = response.json()
    entry = AidRequest.objects.get(pk=data["id"])
    assert entry.household == household
    assert (entry.community, entry.latitude, entry.longitude) == (
        payload["community"], payload["latitude"], payload["longitude"]
    )
    assert parse_datetime(data["created_at"]) == entry.created_at
    assert data == {
        "id": entry.pk,
        "primary_aid_type": "food_water",
        "aid_types": ["food_water", "transportation"],
        "description": "Drinking water requested at a reception centre.",
        "classification": NO_TIMING_SIGNAL,
        "priority": "unclassified",
        "priority_source": "automatic",
        "is_demonstration": False,
        "status": "submitted",
        "location": {"latitude": 53.5, "longitude": -113.5},
        "source": None,
        "created_at": data["created_at"],
    }
    assert APIClient().get(f"/api/requests/{entry.pk}/").json() == data


@pytest.mark.parametrize("route", ["/api/requests/", "/api/offers/"])
def test_submission_requires_household_token_resolution(route, staff_client):
    for client, headers in (
        (APIClient(), {}),
        (APIClient(), {"HTTP_X_HOUSEHOLD_TOKEN": "malformed-token"}),
        (APIClient(), {"HTTP_X_HOUSEHOLD_TOKEN": "de524e42-a621-43e1-b26b-84cf77805c40"}),
        (staff_client, {}),
    ):
        response = client.post(route, {"primary_aid_type": "food_water"}, format="json", **headers)

        assert response.status_code == 404
        assert response.json() == {"detail": "Household not found."}

    assert not AidRequest.objects.exists()
    assert not AidOffer.objects.exists()


@pytest.mark.parametrize("route", ["/api/requests/", "/api/offers/"])
def test_submission_rejects_client_owned_and_unrecognized_fields(route, household, resident_client):
    other_household = Household.objects.create()

    for field, value in (
        ("household", other_household.pk),
        ("household_id", other_household.pk),
        ("access_token", str(household.access_token)),
        ("priority", "high"),
        ("priority_source", "staff"),
        ("classification", {"suggested_priority": "high"}),
        ("emergency_guidance", True),
        ("source_record", 1),
        ("is_demonstration", True),
        ("unrelated", "value"),
    ):
        response = resident_client.post(
            route, {"primary_aid_type": "food_water", field: value}, format="json"
        )
        assert response.status_code == 400, field

    assert not AidRequest.objects.exists()
    assert not AidOffer.objects.exists()


@pytest.mark.parametrize("link", ["omitted", "null", "submitted"])
def test_resident_creates_general_or_direct_offer(household, resident_client, submitted_request, link):
    other_household = Household.objects.create()
    submitted_request.household = other_household
    submitted_request.save(update_fields=["household"])
    payload = {
        "primary_aid_type": "food_water",
        "description": "Water available immediately at a reception centre.",
        "community": "Private pickup location",
        "latitude": 53.546128392,
        "longitude": -113.493822642,
    }
    linked_request_id = submitted_request.pk if link == "submitted" else None
    if link != "omitted":
        payload["aid_request"] = linked_request_id

    response = resident_client.post("/api/offers/", payload, format="json")

    assert response.status_code == 201
    data = response.json()
    offer = AidOffer.objects.get(pk=data["id"])
    assert offer.household == household
    assert offer.aid_request_id == linked_request_id
    assert (offer.community, offer.latitude, offer.longitude) == (
        payload["community"], payload["latitude"], payload["longitude"]
    )
    assert parse_datetime(data["created_at"]) == offer.created_at
    assert data == {
        **DEFAULT_PROVIDER,
        "id": offer.pk,
        "aid_request": linked_request_id,
        "primary_aid_type": "food_water",
        "aid_types": ["food_water"],
        "description": "Water available immediately at a reception centre.",
        "priority": "unclassified",
        "is_demonstration": False,
        "status": "submitted",
        "location": {"latitude": 53.5, "longitude": -113.5},
        "source": None,
        "created_at": data["created_at"],
    }
    assert APIClient().get("/api/offers/").json() == [data]


def test_offer_rejects_invalid_request_links(resident_client, historical_request, submitted_request):
    for aid_request in (
        "", str(submitted_request.pk), float(submitted_request.pk), True,
        historical_request.pk, max(submitted_request.pk, historical_request.pk) + 1,
    ):
        response = resident_client.post(
            "/api/offers/", {"primary_aid_type": "food_water", "aid_request": aid_request}, format="json"
        )
        assert response.status_code == 400

    assert not AidOffer.objects.exists()


def test_authenticated_submissions_require_json(resident_client):
    response = resident_client.post(
        "/api/requests/", {"primary_aid_type": "food_water"}, format="multipart"
    )

    assert response.status_code == 415
    assert not AidRequest.objects.exists()


@pytest.mark.parametrize("route", ["/api/requests/", "/api/offers/"])
def test_submission_rejects_invalid_resident_fields(route, resident_client):
    for data in (
        {"primary_aid_type": "Food Water"},
        {"primary_aid_type": "a" * 33},
        {"description": "a" * 2001},
        {"latitude": 45},
        {"latitude": 45, "longitude": None},
        {"latitude": 91, "longitude": 120},
        {"latitude": 45, "longitude": -181},
        {"latitude": "NaN", "longitude": 120},
    ):
        response = resident_client.post(route, {"primary_aid_type": "food_water", **data}, format="json")
        assert response.status_code == 400, tuple(data)

    assert resident_client.post(route, {}, format="json").status_code == 400
    assert not AidRequest.objects.exists()
    assert not AidOffer.objects.exists()


@pytest.mark.parametrize("route", ["/api/requests/", "/api/offers/"])
def test_submission_validates_category_lists(resident_client, route):
    for aid_types in (["transportation"], ["food_water", "food_water"], ["food_water", "Animal Care"]):
        response = resident_client.post(
            route, {"primary_aid_type": "food_water", "aid_types": aid_types}, format="json"
        )
        assert response.status_code == 400

    assert not AidRequest.objects.exists()
    assert not AidOffer.objects.exists()


@pytest.mark.parametrize("route", ["/api/requests/", "/api/offers/"])
def test_submission_rejects_private_details_in_public_description(route, household, resident_client):
    household.contact_name = "Jamie Doe"
    household.street_address = "Sample House Lot Eleven"
    household.save(update_fields=["contact_name", "street_address"])
    community = "Unit 3, 12 Sample Street"
    for private_detail in (
        "resident@example.test", "(780) 555-0134", str(household.access_token),
        f"token_{household.access_token.hex}", "53.546128, -113.493823", "53.546128 -113.493823",
        household.contact_name, household.street_address, community,
    ):
        response = resident_client.post(
            route,
            {
                "primary_aid_type": "food_water",
                "description": f"Pickup details: {private_detail}.",
                "community": community,
            },
            format="json",
        )
        assert response.status_code == 400
        assert private_detail not in response.content.decode()

    assert not AidRequest.objects.exists()
    assert not AidOffer.objects.exists()


def test_request_owner_updates_resident_fields_with_public_response(resident_client, submitted_request):
    route = f"/api/requests/{submitted_request.pk}/"
    payload = {
        "primary_aid_type": "transportation",
        "aid_types": ["transportation"],
        "description": "Need a ride to the reception centre.",
        "community": "Private community",
        "latitude": 51.048615,
        "longitude": -114.070846,
    }

    response = resident_client.patch(route, payload, format="json")

    assert response.status_code == 200
    submitted_request.refresh_from_db()
    assert (submitted_request.community, submitted_request.latitude, submitted_request.longitude) == (
        payload["community"], payload["latitude"], payload["longitude"]
    )
    data = response.json()
    assert data == {
        "id": submitted_request.pk,
        "primary_aid_type": "transportation",
        "aid_types": ["transportation"],
        "description": "Need a ride to the reception centre.",
        "classification": NO_TIMING_SIGNAL,
        "priority": "low",
        "priority_source": "legacy",
        "is_demonstration": False,
        "status": "submitted",
        "location": {"latitude": 51.0, "longitude": -114.1},
        "source": None,
        "created_at": data["created_at"],
    }
    assert APIClient().get(route).json() == data


def test_owner_patch_preserves_coordinates_unless_a_pair_is_supplied(resident_client, submitted_request):
    route = f"/api/requests/{submitted_request.pk}/"
    original_coordinates = (submitted_request.latitude, submitted_request.longitude)

    assert resident_client.patch(route, {"latitude": 35}, format="json").status_code == 400
    response = resident_client.patch(route, {"description": "Need water."}, format="json")
    assert response.status_code == 200
    submitted_request.refresh_from_db()
    assert (submitted_request.latitude, submitted_request.longitude) == original_coordinates

    response = resident_client.patch(route, {"latitude": None, "longitude": None}, format="json")
    assert response.status_code == 200
    assert response.json()["location"] is None
    submitted_request.refresh_from_db()
    assert (submitted_request.latitude, submitted_request.longitude) == (None, None)


def test_request_patch_requires_a_real_household_token_for_nonstaff(household, submitted_request):
    route = f"/api/requests/{submitted_request.pk}/"
    token = Token.objects.create(user=household.owner)
    for client in (
        APIClient(),
        APIClient(HTTP_X_HOUSEHOLD_TOKEN="malformed-token"),
        APIClient(HTTP_X_HOUSEHOLD_TOKEN="de524e42-a621-43e1-b26b-84cf77805c40"),
        APIClient(HTTP_AUTHORIZATION=f"Token {token.key}"),
    ):
        response = client.patch(route, {"description": "Changed description."}, format="json")
        assert response.status_code == 404
        assert response.json() == {"detail": "Household not found."}

    submitted_request.refresh_from_db()
    assert submitted_request.description == "Drinking water requested at a reception centre."


@pytest.mark.parametrize("route", ["/api/requests/", "/api/offers/"])
def test_resident_submission_ignores_stale_drf_authorization(route, resident_client):
    response = resident_client.post(
        route, {"primary_aid_type": "food_water"}, format="json", HTTP_AUTHORIZATION="Token stale-token"
    )
    assert response.status_code == 201


def test_request_patch_rejects_invalid_drf_authorization(resident_client, submitted_request):
    response = resident_client.patch(
        f"/api/requests/{submitted_request.pk}/",
        {"description": "Changed."},
        format="json",
        HTTP_AUTHORIZATION="Token stale-token",
    )
    assert response.status_code == 401


def test_resident_cannot_update_another_households_request_or_historical_request(
    resident_client, historical_request, submitted_request
):
    other_household = Household.objects.create()
    other_client = APIClient(HTTP_X_HOUSEHOLD_TOKEN=str(other_household.access_token))

    for client, entry in ((other_client, submitted_request), (resident_client, historical_request)):
        before = AidRequest.objects.values().get(pk=entry.pk)
        response = client.patch(
            f"/api/requests/{entry.pk}/", {"description": "Changed description."}, format="json"
        )
        assert response.status_code == 403
        assert AidRequest.objects.values().get(pk=entry.pk) == before


def test_request_owner_cannot_update_priority_or_unrecognized_fields(resident_client, submitted_request):
    route = f"/api/requests/{submitted_request.pk}/"
    before = AidRequest.objects.values().get(pk=submitted_request.pk)

    for payload, expected in (
        ({"priority": "high", "description": "Changed description."}, 403),
        ({}, 400),
        ({"household_id": submitted_request.household_id}, 400),
        ({"priority_source": "automatic"}, 400),
        ({"classification": {"emergency_guidance": False}}, 400),
        ({"primary_aid_type": "accommodation"}, 400),
        ({"description": "Email me at resident@example.test."}, 400),
    ):
        response = resident_client.patch(route, payload, format="json")
        assert response.status_code == expected, payload

    assert AidRequest.objects.values().get(pk=submitted_request.pk) == before


def test_staff_can_update_only_submitted_request_priority(staff_client, submitted_request):
    route = f"/api/requests/{submitted_request.pk}/"
    before = AidRequest.objects.values().get(pk=submitted_request.pk)

    response = staff_client.patch(route, {"priority": "unclassified"}, format="json")

    assert response.status_code == 200
    assert response.json()["priority"] == "unclassified"
    after = AidRequest.objects.values().get(pk=submitted_request.pk)
    assert after.pop("updated_at") >= before.pop("updated_at")
    assert after == {**before, "priority": "unclassified", "priority_source": "staff"}


def test_both_credentials_keep_owner_and_staff_permissions_separate(
    staff_client, household, submitted_request
):
    route = f"/api/requests/{submitted_request.pk}/"
    other_household = Household.objects.create()
    owner_header = {"HTTP_X_HOUSEHOLD_TOKEN": str(household.access_token)}
    other_header = {"HTTP_X_HOUSEHOLD_TOKEN": str(other_household.access_token)}

    response = staff_client.patch(route, {"description": "Need a ride."}, format="json", **owner_header)
    assert response.status_code == 200
    assert staff_client.patch(
        route, {"description": "Wrong owner."}, format="json", **other_header
    ).status_code == 403
    assert staff_client.patch(
        route, {"description": "Mixed update.", "priority": "high"}, format="json", **owner_header
    ).status_code == 400
    assert staff_client.patch(
        route, {"priority": "high"}, format="json", **other_header
    ).status_code == 200
    submitted_request.refresh_from_db()
    assert submitted_request.description == "Need a ride."
    assert submitted_request.priority == "high"


@pytest.mark.parametrize(
    "payload",
    [
        {}, {"priority": "urgent"}, {"priority": "low", "priority_source": "automatic"},
        {"priority": "high", "description": "Modified"},
    ],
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


@pytest.mark.parametrize("override", ["high", "unclassified"])
def test_staff_override_survives_owner_edits_even_when_confirming_automatic_priority(
    override, resident_client, staff_client
):
    creation = resident_client.post("/api/requests/", {
        "primary_aid_type": "water", "description": "Need water immediately."
    }, format="json")
    assert creation.status_code == 201
    created = creation.json()
    assert (created["priority"], created["priority_source"]) == ("high", "automatic")
    path = f'/api/requests/{created["id"]}/'

    override_response = staff_client.patch(path, {"priority": override}, format="json")
    assert override_response.status_code == 200
    assert override_response.json()["priority_source"] == "staff"

    updated = resident_client.patch(path, {"description": "Need water next week."}, format="json")
    assert updated.status_code == 200
    data = updated.json()
    assert data["classification"]["suggested_priority"] == "low"
    assert (data["priority"], data["priority_source"]) == (override, "staff")
    assert APIClient().get("/api/requests/", {"priority": override}).json() == [data]
    assert APIClient().get("/api/requests/", {"priority": "low"}).json() == []


def test_emergency_guidance_tracks_description_after_staff_downgrade(resident_client, staff_client):
    created = resident_client.post("/api/requests/", {
        "description": "We are in immediate danger."
    }, format="json")
    assert created.status_code == 201
    data = created.json()
    assert data["classification"]["emergency_guidance"] is True
    path = f'/api/requests/{data["id"]}/'
    reviewed = staff_client.patch(path, {"priority": "low"}, format="json")
    assert reviewed.status_code == 200
    assert reviewed.json()["classification"]["emergency_guidance"] is True

    updated = resident_client.patch(path, {"description": "Need water immediately."}, format="json")
    assert updated.status_code == 200
    assert updated.json()["classification"]["emergency_guidance"] is False
    assert updated.json()["priority"] == "low"


def test_staff_decision_survives_an_owner_edit_already_in_progress(
    household, resident_client, staff_client
):
    created = resident_client.post("/api/requests/", {"description": "Need water now."}, format="json")
    assert created.status_code == 201
    entry = AidRequest.objects.get(pk=created.json()["id"])
    owner_edit = AidRequestSubmissionSerializer(
        entry, data={"description": "Need water next week."},
        partial=True, context={"household": household},
    )
    assert owner_edit.is_valid(), owner_edit.errors
    path = f"/api/requests/{entry.pk}/"
    assert staff_client.patch(path, {"priority": "high"}, format="json").status_code == 200

    owner_edit.save()
    result = APIClient().get(path).json()
    assert result["description"] == "Need water next week."
    assert result["classification"]["suggested_priority"] == "low"
    assert (result["priority"], result["priority_source"]) == ("high", "staff")
