"""Eligibility and ordering for submitted requests and offers."""

from dataclasses import dataclass
from math import asin, cos, inf, radians, sin, sqrt

from django.db.models import Q

from config.scenario_db import in_jasper

from .classification import CATEGORY_GROUPS, classify_request
from .models import AidOffer, AidRequest, Priority


_PRIORITY_ORDER = {Priority.HIGH: 0, Priority.MEDIUM: 1, Priority.LOW: 2}


@dataclass
class Match:
    order: tuple
    reasons: list[str]


def _specific_categories(categories):
    return {
        member
        for category in categories if category and category != "other"
        for member in CATEGORY_GROUPS.get(category, (category,))
    }


def _request_needs(request):
    selected = [request.primary_aid_type, *request.aid_types]
    inferred = classify_request(request.description, selected)["inferred_aid_types"]
    return _specific_categories(selected), _specific_categories(inferred)


def _distance_km(first, second):
    """Great-circle distance between public, rounded map points."""
    if first is None or second is None:
        return inf
    lat1, lat2 = radians(first["latitude"]), radians(second["latitude"])
    delta_lon = radians(second["longitude"] - first["longitude"])
    haversine = sin((lat2 - lat1) / 2) ** 2 + cos(lat1) * cos(lat2) * sin(delta_lon / 2) ** 2
    return 2 * 6371 * asin(min(1, sqrt(haversine)))


def _available(offer):
    return (
        not offer.is_demonstration
        and offer.availability in (AidOffer.Availability.AVAILABLE_NOW, AidOffer.Availability.BY_ARRANGEMENT)
        and (offer.capacity is None or offer.capacity > 0)
    )


def _names(categories):
    return ", ".join(sorted(category.replace("_", " ") for category in categories))


def match_offer_to_request(offer, request, *, needs=None):
    """Return the pair's ordering and display reasons, or None if ineligible."""
    if request.is_demonstration or not _available(offer):
        return None
    if offer.aid_request_id is not None and offer.aid_request_id != request.pk:
        return None
    if offer.household_id is not None and offer.household_id == request.household_id:
        return None

    selected, inferred = needs if needs is not None else _request_needs(request)
    offered = _specific_categories([offer.primary_aid_type, *offer.aid_types])
    explicit_matches = offered & selected
    inferred_matches = (offered & inferred) - explicit_matches
    if not explicit_matches and not inferred_matches:
        return None

    reasons = []
    if explicit_matches:
        reasons.append(f"Matches selected aid ({_names(explicit_matches)}).")
    if inferred_matches:
        reasons.append(f"May meet needs mentioned in the description ({_names(inferred_matches)}).")
    if offer.aid_request_id is not None:
        reasons.append("Offered directly to this request.")
    if request.priority in _PRIORITY_ORDER:
        if request.priority_source == AidRequest.PrioritySource.AUTOMATIC:
            reasons.append(f"The request has provisional {request.priority} priority.")
        elif request.priority_source == AidRequest.PrioritySource.STAFF:
            reviewer = "An exercise participant" if in_jasper() else "Staff"
            reasons.append(f"{reviewer} assigned {request.priority} priority.")
        else:
            reasons.append(f"The request has {request.priority} priority.")

    available_now = offer.availability == AidOffer.Availability.AVAILABLE_NOW
    reasons.append("Available now." if available_now else "Available by arrangement.")
    distance = _distance_km(offer.public_location, request.public_location)
    if distance == 0:
        reasons.append("Both entries share the same approximate map area.")
    elif distance < inf:
        reasons.append(f"The approximate map locations are about {max(1, round(distance))} km apart.")

    order = (
        -len(explicit_matches), -len(inferred_matches),
        offer.aid_request_id is None,
        _PRIORITY_ORDER.get(request.priority, 3), _PRIORITY_ORDER.get(offer.priority, 3),
        not available_now, distance,
    )
    return Match(order, reasons)


def _ranked(pairs):
    eligible = [(entry, match) for entry, match in pairs if match is not None]
    return sorted(eligible, key=lambda pair: (pair[1].order, pair[0].pk))


def offers_for_request(request):
    if request.is_demonstration:
        return []
    needs = _request_needs(request)
    offers = AidOffer.objects.filter(is_demonstration=False).filter(
        Q(aid_request__isnull=True) | Q(aid_request=request)
    )
    return _ranked((offer, match_offer_to_request(offer, request, needs=needs)) for offer in offers)


def requests_for_offer(offer):
    if not _available(offer):
        return []
    requests = AidRequest.objects.filter(is_demonstration=False)
    if offer.aid_request_id is not None:
        requests = requests.filter(pk=offer.aid_request_id)
    return _ranked((request, match_offer_to_request(offer, request)) for request in requests)


def potential_coverage(request, matches):
    selected, inferred = _request_needs(request)
    needs = selected | inferred
    if "other" in request.aid_types or (not needs and request.primary_aid_type == "other"):
        needs.add("other")
    covered = set()
    for offer, _ in matches:
        covered.update(needs & _specific_categories([offer.primary_aid_type, *offer.aid_types]))
    return {"covered": sorted(covered), "unmatched": sorted(needs - covered)}
