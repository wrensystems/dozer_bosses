import pytest
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError, connection, transaction
from django.db.migrations.executor import MigrationExecutor

from apps.evacuation.models import Household
from apps.mutual_aid.models import AidOffer, AidRequest

pytestmark = pytest.mark.django_db


def test_aid_request_stores_multiple_categories_and_primary():
    request = AidRequest(
        primary_aid_type="food_water",
        aid_types=["food_water", "transportation"],
    )
    request.full_clean()
    request.save()
    request.refresh_from_db()

    assert request.primary_aid_type == "food_water"
    assert request.aid_types == ["food_water", "transportation"]


@pytest.mark.parametrize(
    "aid_types",
    [{"food_water": True}, ["food_water", 42], ["transportation"], ["food_water", "food_water"]],
)
def test_request_requires_distinct_category_strings_including_primary(aid_types):
    request = AidRequest(primary_aid_type="food_water", aid_types=aid_types)

    with pytest.raises(ValidationError) as error:
        request.full_clean()

    assert "aid_types" in error.value.message_dict


@pytest.mark.parametrize("model", [AidRequest, AidOffer])
def test_public_location_uses_a_coarse_grid_for_browser_coordinates(model):
    entry = model(
        primary_aid_type="food_water",
        community="Edmonton",
        latitude=53.546128392,
        longitude=-113.493822642,
    )
    entry.full_clean()
    entry.save()
    entry.refresh_from_db()

    assert (entry.latitude, entry.longitude) == (53.546128392, -113.493822642)
    assert entry.community == "Edmonton"
    assert entry.public_location == {"latitude": 53.5, "longitude": -113.5}


def test_public_location_omits_unverified_community_text():
    offer = AidOffer(
        primary_aid_type="food_water", community="123 Main Street, Unit 12",
        latitude=53.546128392, longitude=-113.493822642,
    )

    assert offer.public_location == {"latitude": 53.5, "longitude": -113.5}


def test_locations_allow_community_only_and_optional_ownership():
    user = get_user_model().objects.create_user("household-owner")
    household = Household.objects.create(owner=user)
    request = AidRequest.objects.create(
        primary_aid_type="accommodation", community="Jasper", household=household
    )
    offer = AidOffer.objects.create(
        primary_aid_type="accommodation", aid_request=request, household=household
    )

    assert request.community == "Jasper"
    assert request.public_location is None
    assert offer.public_location is None
    assert AidRequest.objects.get(household=household) == request
    assert AidOffer.objects.get(household=household) == offer

    household.delete()
    request.refresh_from_db()
    offer.refresh_from_db()
    assert request.household_id is None
    assert offer.household_id is None
    assert offer.aid_request_id == request.pk


@pytest.mark.parametrize(
    ("latitude", "longitude"),
    [(53.5, None), (None, -113.5), (90.1, -113.5), (53.5, -180.1)],
)
def test_coordinates_must_be_paired_and_valid_even_on_direct_insert(latitude, longitude):
    values = {"primary_aid_type": "food_water", "latitude": latitude, "longitude": longitude}

    with pytest.raises(ValidationError):
        AidRequest(**values).full_clean()
    with pytest.raises(IntegrityError), transaction.atomic():
        AidRequest.objects.create(**values)


def test_geolocation_validation_rejects_non_finite_numbers():
    request = AidRequest(primary_aid_type="food_water", latitude=float("nan"), longitude=0)

    with pytest.raises(ValidationError) as error:
        request.full_clean()

    assert "latitude" in error.value.message_dict


@pytest.mark.django_db(transaction=True)
def test_migration_backfills_request_categories_without_replacing_phase03_rows():
    executor = MigrationExecutor(connection)
    latest = executor.loader.graph.leaf_nodes()
    phase03 = [("mutual_aid", "0001_initial")]
    try:
        executor.migrate(phase03)
        old_apps = executor.loader.project_state(phase03).apps
        old_source = old_apps.get_model("mutual_aid", "SocialMediaRecord")
        old_request = old_apps.get_model("mutual_aid", "AidRequest")
        old_offer = old_apps.get_model("mutual_aid", "AidOffer")
        source = old_source.objects.create(
            record_id="r_0000000000000001",
            direction="request",
            urgency="immediate",
            primary_aid_type="accommodation",
            aid_types=["accommodation", {"unexpected": True}, "", "transportation"],
            paraphrase_withheld=False,
            is_organised_effort=False,
            mentions_animals=False,
        )
        historical = old_request.objects.create(
            source_record=source,
            is_demonstration=True,
            primary_aid_type="accommodation",
            priority="high",
        )
        application = old_request.objects.create(primary_aid_type="transportation", priority="medium")
        direct = old_offer.objects.create(primary_aid_type="accommodation", aid_request=historical)

        MigrationExecutor(connection).migrate(latest)

        upgraded = AidRequest.objects.get(pk=historical.pk)
        assert upgraded.source_record_id == source.pk
        assert upgraded.primary_aid_type == "accommodation"
        assert upgraded.aid_types == ["accommodation", "transportation"]
        assert upgraded.priority == "high"
        assert upgraded.is_demonstration
        assert upgraded.public_location is None
        upgraded_live = AidRequest.objects.get(pk=application.pk)
        assert upgraded_live.aid_types == ["transportation"]
        assert (upgraded_live.priority, upgraded_live.priority_source) == ("medium", "legacy")
        assert AidOffer.objects.get(pk=direct.pk).aid_request_id == historical.pk
    finally:
        MigrationExecutor(connection).migrate(latest)
