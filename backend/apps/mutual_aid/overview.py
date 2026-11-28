from collections import Counter

from django.db.models import Q
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsIncidentCommander
from .matching import offer_categories, remaining_categories
from .models import AidOffer, AidRequest, Priority


def public_area(entry):
    return (entry.public_location or {}).get("community", "Other or unlocated")


@method_decorator(never_cache, name="dispatch")
class MutualAidOverviewView(APIView):
    permission_classes = [IsIncidentCommander]

    def get(self, request):
        area = request.query_params.get("community")
        category = request.query_params.get("category")
        areas, categories = set(), set()
        priorities = dict.fromkeys(Priority.values, 0)
        outstanding = []
        confirmations = partial = resolved = awaiting_resolution = 0
        rows = AidRequest.objects.filter(is_demonstration=False).prefetch_related("fulfillments").order_by("id")
        for row in rows:
            place = public_area(row)
            remaining = remaining_categories(row)
            confirmed = {receipt.category for receipt in row.fulfillments.all()}
            topics = remaining | confirmed
            areas.add(place)
            categories.update(topics)
            if (area and area != place) or (category and category not in topics):
                continue
            confirmations += len(confirmed if not category else confirmed & {category})
            if row.resolved_at:
                resolved += 1
                continue
            if not remaining:
                awaiting_resolution += 1
                continue
            if category and category not in remaining:
                continue
            priorities[row.priority] += 1
            partial += int(bool(confirmed))
            outstanding.append({"id": row.pk, "priority": row.priority, "community": place,
                                "remaining_categories": sorted(remaining)})

        offers = AidOffer.objects.filter(
            Q(capacity__gt=0) | Q(capacity__isnull=True),
            is_demonstration=False, aid_request__isnull=True,
            availability__in=(AidOffer.Availability.AVAILABLE_NOW, AidOffer.Availability.BY_ARRANGEMENT),
        )
        providers = set()
        by_type = Counter()
        capacity = unspecified = 0
        for offer in offers:
            place = public_area(offer)
            topics = offer_categories(offer) or {"other"}
            areas.add(place)
            categories.update(topics)
            if (area and area != place) or (category and category not in topics):
                continue
            providers.add(("household", offer.household_id) if offer.household_id else ("offer", offer.pk))
            by_type[offer.provider_type] += 1
            if offer.capacity is None:
                unspecified += 1
            else:
                capacity += offer.capacity
        return Response({
            "outstanding_requests": outstanding, "priority_distribution": priorities,
            "available_providers": len(providers), "available_offers_by_type": by_type,
            "remaining_capacity": capacity, "offers_without_capacity": unspecified,
            "confirmed_categories": confirmations, "partially_fulfilled_requests": partial,
            "awaiting_resolution": awaiting_resolution, "resolved_requests": resolved,
            "communities": sorted(areas), "categories": sorted(categories),
        })
