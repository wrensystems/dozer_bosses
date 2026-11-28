from collections.abc import Mapping

from django.db.models import BooleanField, F, Func, Q, Value
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from django.views.decorators.vary import vary_on_headers
from rest_framework import generics, status
from rest_framework.authentication import TokenAuthentication
from rest_framework.exceptions import AuthenticationFailed, NotFound, PermissionDenied, ValidationError
from rest_framework.parsers import JSONParser
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.evacuation.views import TOKEN_HEADER, household_from_request
from config.scenario_db import atomic_for_resident_data

from .classification import classify_request
from .matching import match_offer_to_request, remaining_categories
from .models import AidOffer, AidRequest
from .serializers import (
    AidListFilterSerializer,
    AidOfferAvailabilitySerializer,
    AidOfferSerializer,
    AidOfferSubmissionSerializer,
    AidRequestSerializer,
    AidRequestSubmissionSerializer,
    PriorityOverrideSerializer,
)


class _HasAidType(Func):
    """Match an exact array member using SQLite's JSON support."""

    arity = 2
    output_field = BooleanField()

    def as_sqlite(self, compiler, connection, **extra_context):
        column, column_params = compiler.compile(self.source_expressions[0])
        aid_type, aid_type_params = compiler.compile(self.source_expressions[1])
        return (
            f"EXISTS (SELECT 1 FROM json_each({column}) AS aid_category "
            f"WHERE json_type({column}) = 'array' AND aid_category.type = 'text' "
            f"AND aid_category.value = {aid_type})",
            (*column_params, *column_params, *aid_type_params),
        )


class _AidListView(generics.ListAPIView):
    authentication_classes = []
    parser_classes = [JSONParser]
    permission_classes = [AllowAny]
    category_field = None
    submission_serializer_class = None

    def get_queryset(self):
        filters = AidListFilterSerializer(data=self.request.query_params.dict())
        filters.is_valid(raise_exception=True)
        values = filters.validated_data
        historical = values["is_demonstration"] == "true"
        queryset = super().get_queryset().filter(is_demonstration=historical).order_by("-created_at", "-pk")
        if queryset.model is AidRequest and not historical:
            queryset = queryset.filter(resolved_at__isnull=True)
        if "priority" in values:
            queryset = queryset.filter(priority=values["priority"])
        if "category" in values:
            category = values["category"]
            if not historical and queryset.model is AidRequest:
                return [
                    entry for entry in queryset
                    if (category in remaining_categories(entry) if entry.fulfillments.all() else
                        category == entry.primary_aid_type or category in entry.aid_types
                        or category in classify_request(
                        entry.description, entry.aid_types or [entry.primary_aid_type]
                    )["inferred_aid_types"])
                ]
            field = "source_record__aid_types" if historical and queryset.model is AidOffer else self.category_field
            queryset = queryset.filter(
                Q(primary_aid_type=category) | Q(_HasAidType(F(field), Value(category)))
            )
        return queryset

    def post(self, request):
        household = household_from_request(request)
        serializer = self.submission_serializer_class(
            data=request.data, context={**self.get_serializer_context(), "household": household}
        )
        serializer.is_valid(raise_exception=True)
        entry = serializer.save(household=household)
        return Response(
            self.get_serializer(entry).data,
            status=status.HTTP_201_CREATED,
        )


class AidRequestListView(_AidListView):
    queryset = AidRequest.objects.select_related("source_record").prefetch_related("fulfillments")
    serializer_class = AidRequestSerializer
    submission_serializer_class = AidRequestSubmissionSerializer
    category_field = "aid_types"


class AidOfferListView(_AidListView):
    queryset = AidOffer.objects.select_related("source_record")
    serializer_class = AidOfferSerializer
    submission_serializer_class = AidOfferSubmissionSerializer
    category_field = "aid_types"


class AidRequestDetailView(generics.RetrieveAPIView):
    parser_classes = [JSONParser]
    permission_classes = [AllowAny]
    queryset = AidRequest.objects.select_related("source_record").prefetch_related("fulfillments")
    serializer_class = AidRequestSerializer

    def get_authenticators(self):
        if self.request.method == "PATCH":
            return super().get_authenticators()
        return []

    def _edit_permissions(self, request, entry):
        permissions = {"can_edit": False, "can_set_priority": False}
        if entry.is_demonstration:
            return permissions
        try:
            staff_credentials = TokenAuthentication().authenticate(request)
        except AuthenticationFailed:
            # A stale staff token blocks PATCH, but this GET is still public.
            return permissions
        if staff_credentials:
            permissions["can_set_priority"] = staff_credentials[0].is_staff
        if request.headers.get(TOKEN_HEADER):
            try:
                household = household_from_request(request)
            except NotFound:
                return permissions
            permissions["can_edit"] = household.pk == entry.household_id
        return permissions

    @method_decorator(never_cache)
    @method_decorator(vary_on_headers(TOKEN_HEADER, "Authorization"))
    def retrieve(self, request, *args, **kwargs):
        entry = self.get_object()
        data = self.get_serializer(entry).data
        if request.headers.get(TOKEN_HEADER) or request.headers.get("Authorization"):
            data.update(self._edit_permissions(request, entry))
            if data["can_edit"]:
                data.setdefault("confirmed_categories", [])
                data["asked_offer_ids"] = list(AidOffer.objects.filter(interested_requests=entry).values_list("pk", flat=True))
        return Response(data)

    def may_override_priority(self, request):
        return IsAdminUser().has_permission(request, self) and (
            not request.headers.get(TOKEN_HEADER)
            or (isinstance(request.data, Mapping) and "priority" in request.data)
        )

    @atomic_for_resident_data
    def patch(self, request, *args, **kwargs):
        staff_override = self.may_override_priority(request)
        household = None if staff_override else household_from_request(request)
        aid_request = self.get_object()
        if aid_request.resolved_at:
            raise ValidationError("This request is resolved.")
        if aid_request.is_demonstration:
            raise PermissionDenied("Historical demonstration requests are read-only.")

        if staff_override:
            serializer = PriorityOverrideSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            aid_request.priority = serializer.validated_data["priority"]
            aid_request.priority_source = AidRequest.PrioritySource.STAFF
            aid_request.save(update_fields=["priority", "priority_source", "updated_at"])
        else:
            if aid_request.household_id != household.pk:
                raise PermissionDenied("Only the request's household can edit it.")
            if isinstance(request.data, Mapping) and "priority" in request.data:
                raise PermissionDenied("Only staff can change request priority.")
            serializer = AidRequestSubmissionSerializer(
                aid_request,
                data=request.data,
                partial=True,
                context={**self.get_serializer_context(), "household": household},
            )
            serializer.is_valid(raise_exception=True)
            serializer.save()
        return Response(self.get_serializer(aid_request).data)


class AidOfferDetailView(generics.RetrieveAPIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    parser_classes = [JSONParser]
    queryset = AidOffer.objects.select_related("source_record")
    serializer_class = AidOfferSerializer

    @method_decorator(never_cache)
    @method_decorator(vary_on_headers(TOKEN_HEADER))
    def retrieve(self, request, *args, **kwargs):
        offer = self.get_object()
        data = self.get_serializer(offer).data
        if request.headers.get(TOKEN_HEADER) and not offer.is_demonstration:
            try:
                owner = household_from_request(request).pk == offer.household_id
            except NotFound:
                owner = False
            data["can_edit"] = owner
            if owner:
                data["interested_request_ids"] = list(offer.interested_requests.values_list("pk", flat=True))
        return Response(data)

    @atomic_for_resident_data
    def patch(self, request, *args, **kwargs):
        AidOffer.objects.filter(pk=-1).update(capacity=F("capacity"))
        household = household_from_request(request)
        offer = self.get_object()
        if offer.is_demonstration or household.pk != offer.household_id:
            raise PermissionDenied("Only the provider household can update a current offer.")
        serializer = AidOfferAvailabilitySerializer(offer, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(self.get_serializer(offer).data)


class OfferInterestView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    parser_classes = [JSONParser]

    @atomic_for_resident_data
    def post(self, request, pk, offer_id):
        household = household_from_request(request)
        entry = get_object_or_404(AidRequest, pk=pk, is_demonstration=False)
        if entry.household_id != household.pk:
            raise PermissionDenied("Only the requesting household can ask about an offer.")
        if request.data != {}:
            raise ValidationError("Send an empty object to ask about an offer.")
        offer = get_object_or_404(AidOffer, pk=offer_id, is_demonstration=False)
        if offer.aid_request_id is not None or not match_offer_to_request(offer, entry):
            raise ValidationError("This general offer is no longer an available match.")
        offer.interested_requests.add(entry)
        return Response({"request_id": entry.pk, "offer_id": offer.pk})
