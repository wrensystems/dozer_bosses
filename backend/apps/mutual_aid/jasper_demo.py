"""Jasper research aggregates and fictional exercises for the isolated scenario."""

from datetime import datetime, timezone

from apps.evacuation.models import Household

from .classification import classify_request
from .communities import COMMUNITY_CELLS
from .models import AidOffer, AidRequest


_SEED_TIME = datetime(2024, 7, 24, 18, tzinfo=timezone.utc)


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


# Independently written exercises. Counts use the published Jasper direction totals;
# topics use the event-wide categories. Their combinations, timing, provider details
# and staging communities are fictional. The first three of each are the prior baseline.
REQUESTS = (
    ("Jasper", ("transportation", "accommodation"), "We need a ride right now and somewhere to sleep tonight. We also need pet care for our dog."),
    ("Hinton", ("food", "water", "supplies_goods"), "We need meals, drinking water and basic toiletries today while we wait for lodging."),
    ("Valemount", ("internet_access",), "Next week we need Wi-Fi and a washroom where we can make a stop on our way to temporary lodging."),
    ("Edson", ("accommodation",), "Two adults need a place to stay tonight with step-free entry."),
    ("Hinton", ("supplies_goods",), "We need children's clothing and blankets today."),
    ("Jasper", ("animal_care", "transportation"), "Looking for pet carriers and a ride for two cats today."),
    ("McBride", ("food", "water"), "Our household could use hot meals and drinking water tonight."),
    ("Grande Cache", ("transportation",), "We need an accessible ride to temporary lodging right now."),
    ("Valemount", ("accommodation", "animal_care"), "Can anyone arrange a room where a small dog can stay this evening?"),
    (None, ("information_navigation",), "Seeking help understanding the paperwork for temporary lodging."),
    ("Edson", ("supplies_goods", "water"), "Need diapers, wipes and drinking water today."),
    ("Hinton", ("medication", "transportation"), "I need transportation today to discuss a prescription refill with a pharmacist."),
    ("Jasper", ("volunteer_labour", "equipment_tools"), "Could a volunteer help move packed boxes this afternoon?"),
    (None, ("financial_donation",), "We could use help finding a grocery voucher for next week."),
    ("Grande Cache", ("accommodation", "internet_access"), "Looking for a short stay with internet access for schoolwork."),
    ("McBride", ("supplies_goods",), "We need bedding and warm clothes for tonight."),
    ("Valemount", ("transportation", "food"), "Could someone help us reach a meal pickup today?"),
    ("Edson", ("childcare",), "Seeking information about supervised children's activities while we arrange housing."),
    (None, ("emotional_social_support",), "Looking for a friendly check-in while we are staying away from home."),
    ("Hinton", ("accommodation",), "Our temporary room ends today. We need another place to sleep tonight."),
    ("Jasper", ("supplies_goods", "volunteer_labour"), "Looking for a hand carrying groceries and household supplies this week."),
)

# provider name, type, exercise staging point, categories, availability, household capacity, terms.
OFFERS = (
    ("", "individual", "Hinton", ("transportation", "animal_care"), "available_now", 1, "A volunteer driver can take one household and a pet carrier to a reception point.", "One secured pet carrier and up to three passengers."),
    ("Practice Lodge", "business", "Jasper", ("accommodation", "bathroom_access", "internet_access"), "by_arrangement", 2, "Temporary rooms with washrooms and Wi-Fi.", "Confirm accessibility and check-in times."),
    ("Practice Reception Team", "organization", "Valemount", ("food", "water", "supplies_goods", "internet_access", "bathroom_access"), "available_now", 12, "Meals, drinking water, hygiene kits and Wi-Fi at the exercise reception point.", "One supply kit per household."),
    ("Exercise Pantry", "organization", "Edson", ("food", "water"), "available_now", 8, "Packed lunches and refillable water bottles for pickup.", "Ask about dietary needs."),
    ("", "individual", "McBride", ("accommodation",), "by_arrangement", 1, "A spare room is available for a short stay.", "Confirm stairs and arrival time."),
    ("Exercise Outfitters", "business", "Hinton", ("supplies_goods",), "available_now", 6, "Blankets, socks and basic toiletries are ready for pickup.", "Sizes and quantities vary."),
    ("Exercise Ride Group", "organization", "Grande Cache", ("transportation",), "by_arrangement", 3, "Volunteer rides between exercise pickup points.", "Book a time and confirm accessibility."),
    ("", "individual", "Valemount", ("animal_care",), "by_arrangement", 1, "Short-term pet care and a spare carrier for a cat.", "Confirm pet needs first."),
    ("Exercise Guesthouse", "business", "Edson", ("accommodation", "internet_access"), "by_arrangement", 2, "Guest rooms with Wi-Fi for short stays.", "Arrival by arrangement."),
    ("", "individual", "Jasper", ("volunteer_labour", "equipment_tools"), "available_now", 2, "A hand cart and help moving packed supplies.", "Small loads only."),
    ("Exercise Neighbour Desk", "organization", None, ("information_navigation",), "available_now", 5, "Remote help understanding reception and housing paperwork.", "Daytime appointments."),
    ("Exercise Coffee Room", "business", "McBride", ("internet_access", "bathroom_access"), "available_now", 4, "A quiet table, Wi-Fi and accessible washroom.", "During the exercise opening hours."),
    ("", "individual", "Hinton", ("supplies_goods",), "by_arrangement", 2, "Children's jackets and bedding available for collection.", "Confirm sizes before pickup."),
    ("Exercise Community Fund", "organization", None, ("financial_donation",), "by_arrangement", 3, "Simulated grocery vouchers for displaced households.", "Confirm exercise eligibility."),
    ("Exercise Kitchen", "business", "Grande Cache", ("food",), "available_now", 5, "Hot meals packed for collection this afternoon.", "Ask about allergens."),
    ("", "individual", "Edson", ("transportation", "supplies_goods"), "by_arrangement", 1, "A lift to collect groceries and bulky supplies.", "One household per trip."),
    ("Exercise Listening Team", "organization", None, ("emotional_social_support",), "by_arrangement", 4, "Friendly remote check-ins for people staying away from home.", "Peer support by appointment."),
    ("Exercise Supply Circle", "organization", "Valemount", ("in_kind_donation", "supplies_goods"), "available_now", 6, "Donated hygiene kits and household essentials for pickup.", "One kit per household."),
)


def _staging(community):
    if community is None:
        return {}
    latitude, longitude = COMMUNITY_CELLS[community]
    return {"community": community, "latitude": latitude, "longitude": longitude}


def _household(community):
    province = "British Columbia" if community in ("McBride", "Valemount") else "Alberta"
    return Household.objects.create(city=community or "", state=province if community else "")


def seed_jasper_mutual_aid(*, upgrade=False):
    """Install the replay inside the caller's Jasper transaction, retaining legacy IDs and edits."""
    from config.scenario_db import in_jasper

    if not in_jasper():
        raise RuntimeError("Jasper mutual aid seed requires the isolated scenario database.")

    for model, specs in ((AidRequest, REQUESTS), (AidOffer, OFFERS)):
        legacy = []
        if upgrade:
            # All six original fixtures had this pinned creation time. Participant
            # submissions use a server-generated timestamp; clients cannot set it.
            legacy = list(model.objects.filter(created_at=_SEED_TIME).order_by("pk")[:3])
        new_ids = []
        for number, spec in enumerate(specs, 1):
            if number <= len(legacy):
                model.objects.filter(pk=legacy[number - 1].pk).update(replay_number=number)
                continue
            if model is AidRequest:
                community, categories, description = spec
                fields = {
                    "priority": classify_request(description, categories)["suggested_priority"],
                    "priority_source": AidRequest.PrioritySource.AUTOMATIC,
                }
            else:
                name, kind, community, categories, availability, capacity, description, limits = spec
                fields = dict(provider_name=name, provider_type=kind, availability=availability,
                              capacity=capacity, limitations=limits)
            row = model.objects.create(
                replay_number=number, household=_household(community), primary_aid_type=categories[0],
                aid_types=list(categories), description=description, **_staging(community), **fields,
            )
            new_ids.append(row.pk)
        model.objects.filter(pk__in=new_ids).update(created_at=_SEED_TIME, updated_at=_SEED_TIME)
