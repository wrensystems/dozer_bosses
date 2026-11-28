"""Jasper research aggregates and fictional exercises for the isolated scenario."""

from datetime import datetime, timezone

from apps.evacuation.models import Household

from .classification import classify_request
from .models import AidOffer, AidRequest


_SEED_TIME = datetime(2024, 7, 24, 18, tzinfo=timezone.utc)
_COMMUNITIES = {
    "Jasper": (52.9, -118.1),
    "Hinton": (53.4, -117.6),
    "Valemount": (52.8, -119.3),
}


def jasper_source_metadata():
    """Return event totals and independent category totals from the source sample."""
    # Wildfire Mutual Aid Dataset — Data Sources, pages 1 and 7. The supplied
    # CSV and original local import agree on the five Jasper direction totals.
    return {
        "event_id": "ab_2024_jasper",
        "source": "Wildfire Collective Hackathon mutual-aid dataset",
        "source_date": "2026-11-24",
        "study_window": "July–October 2024",
        "sampled_records": 125,
        "aid_bearing_records": 122,
        "directions": {
            "request": 21,
            "offer": 18,
            "coordination": 12,
            "reports_on_aid": 71,
            "both": 3,
        },
        "aid_types": {
            "information_navigation": 59,
            "accommodation": 44,
            "financial_donation": 28,
            "supplies_goods": 27,
            "food_water": 18,
            "emotional_social_support": 17,
            "transportation": 16,
            "volunteer_labour": 15,
            "medical_health": 15,
            "in_kind_donation": 13,
            "chronic_care_medication": 9,
            "animal_care": 9,
            "other": 8,
            "equipment_tools": 6,
            "employment": 6,
            "childcare": 1,
            "accessible_transport": 1,
        },
        "note": (
            "Counts describe sampled public posts and reports. The category totals include the 122 "
            "records coded as requests, offers, coordination or reports of aid. A record can cover "
            "several categories. The interactive requests and offers are fictional exercises."
        ),
    }


def _location(community):
    latitude, longitude = _COMMUNITIES[community]
    return {"community": community, "latitude": latitude, "longitude": longitude}


def _simulated_household(community):
    state = "British Columbia" if community == "Valemount" else "Alberta"
    household = Household.objects.create(city=community, state=state)
    Household.objects.filter(pk=household.pk).update(created_at=_SEED_TIME, updated_at=_SEED_TIME)
    return household


def seed_jasper_mutual_aid(household):
    """Populate the Jasper scenario baseline while its database is active."""
    from config.scenario_db import JASPER_DB, in_jasper

    if not in_jasper() or household._state.db != JASPER_DB:
        raise RuntimeError("Jasper mutual aid seed requires a Jasper scenario household.")

    request_specs = (
        (
            household,
            "Jasper",
            ["transportation", "accommodation"],
            "Simulation. We need a ride right now and somewhere to sleep tonight. We also need pet care for our dog.",
        ),
        (
            None,
            "Hinton",
            ["food", "water", "supplies_goods"],
            "Simulation. We need meals, drinking water and basic toiletries today while we wait for lodging.",
        ),
        (
            None,
            "Valemount",
            ["internet_access"],
            "Simulation. Next week we need Wi-Fi and a washroom where we can make a stop on our way to temporary lodging.",
        ),
    )
    requests = []
    for resident, community, categories, description in request_specs:
        classification = classify_request(description, categories)
        requests.append(AidRequest.objects.create(
            household=resident or _simulated_household(community),
            primary_aid_type=categories[0],
            aid_types=categories,
            description=description,
            priority=classification["suggested_priority"],
            priority_source=AidRequest.PrioritySource.AUTOMATIC,
            **_location(community),
        ))

    offer_specs = (
        (
            "Hinton", AidOffer.ProviderType.INDIVIDUAL, "",
            ["transportation", "animal_care"], AidOffer.Availability.AVAILABLE_NOW, 1,
            "Simulation. A volunteer driver can take one household and a pet carrier to a reception point.",
            "One trip. Space for up to three passengers and one secured pet carrier.",
        ),
        (
            "Jasper", AidOffer.ProviderType.BUSINESS, "Practice Lodge",
            ["accommodation", "bathroom_access", "internet_access"], AidOffer.Availability.BY_ARRANGEMENT, 2,
            "Simulation. A fictional lodge can arrange temporary rooms with washrooms and Wi-Fi.",
            "Two guest rooms. Confirm accessibility and check-in times with the practice provider.",
        ),
        (
            "Valemount", AidOffer.ProviderType.ORGANIZATION, "Practice Reception Team",
            ["food", "water", "supplies_goods", "internet_access", "bathroom_access"], AidOffer.Availability.AVAILABLE_NOW, 12,
            "Simulation. A fictional reception team offers meals, drinking water, hygiene kits and access to Wi-Fi and washrooms.",
            "One supply kit per household while the practice allocation lasts.",
        ),
    )
    offers = []
    for community, provider_type, name, categories, availability, capacity, description, limitations in offer_specs:
        offers.append(AidOffer.objects.create(
            household=_simulated_household(community),
            primary_aid_type=categories[0],
            aid_types=categories,
            description=description,
            provider_type=provider_type,
            provider_name=name,
            availability=availability,
            capacity=capacity,
            limitations=limitations,
            **_location(community),
        ))

    for model, entries in ((AidRequest, requests), (AidOffer, offers)):
        model.objects.filter(pk__in=[entry.pk for entry in entries]).update(
            created_at=_SEED_TIME, updated_at=_SEED_TIME,
        )
    return {"requests": len(requests), "offers": len(offers)}
