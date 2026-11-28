from django.db.models import F
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import JSONParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.evacuation.views import household_from_request
from config.scenario_db import atomic_for_resident_data
from .matching import already_serves, match_offer_to_request, offer_categories, remaining_categories
from .models import AidFulfillment, AidOffer, AidRequest
from .serializers import AidRequestSerializer


class OwnerAction(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    parser_classes = [JSONParser]

    @atomic_for_resident_data
    def post(self, request, pk):
        # Reserve the SQLite write transaction before authorization/eligibility reads.
        AidRequest.objects.filter(pk=-1).update(priority=F("priority"))
        household = household_from_request(request)
        entry = get_object_or_404(AidRequest, pk=pk, is_demonstration=False)
        if entry.household_id != household.pk:
            raise PermissionDenied("Only the requesting household can confirm receipt or resolve this request.")
        self.apply(entry, request.data)
        return Response(AidRequestSerializer(entry).data)


class FulfillRequestView(OwnerAction):
    def apply(self, entry, data):
        if not isinstance(data, dict) or set(data) != {"offer_id", "categories"} or type(data["offer_id"]) is not int:
            raise ValidationError("Select an offer and the categories actually received.")
        categories = data["categories"]
        if not isinstance(categories, list) or not categories or not all(isinstance(c, str) for c in categories):
            raise ValidationError("Choose at least one category.")
        offer = get_object_or_404(AidOffer, pk=data["offer_id"], is_demonstration=False)
        previously = set(entry.fulfillments.filter(offer=offer).values_list("category", flat=True))
        additions = set(categories) - previously
        if not additions:
            return
        if (not match_offer_to_request(offer, entry)
                or not additions <= remaining_categories(entry) & offer_categories(offer)):
            raise ValidationError("This offer or requested category is no longer eligible. Refresh the matches.")
        pools = [offer] if not offer.source_offer_id else [offer, offer.source_offer]
        for pool in pools:
            if pool.capacity is not None and not already_serves(pool, entry.household_id):
                if not AidOffer.objects.filter(pk=pool.pk, capacity__gt=0).update(capacity=F("capacity") - 1):
                    raise ValidationError("This offer has no remaining household capacity.")
        AidFulfillment.objects.bulk_create(
            [AidFulfillment(request=entry, offer=offer, category=c) for c in sorted(additions)]
        )


class ResolveRequestView(OwnerAction):
    def apply(self, entry, data):
        if data != {}:
            raise ValidationError("Confirm resolution with an empty object.")
        if entry.resolved_at is None:
            entry.resolved_at = timezone.now()
            entry.save(update_fields=("resolved_at", "updated_at"))
