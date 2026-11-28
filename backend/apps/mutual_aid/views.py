from collections.abc import Mapping

from django.db import transaction
from django.db.models import BooleanField, F, Func, Q, Value
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from django.views.decorators.vary import vary_on_headers
from rest_framework import generics, status
from rest_framework.authentication import TokenAuthentication
from rest_framework.exceptions import AuthenticationFailed, NotFound, PermissionDenied
from rest_framework.parsers import JSONParser
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.response import Response

from apps.evacuation.views import TOKEN_HEADER, household_from_request

from .models import AidOffer, AidRequest
from .serializers import (
    AidListFilterSerializer,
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
        queryset = super().get_queryset().filter(is_demonstration=values["is_demonstration"] == "true")
        if "priority" in values:
            queryset = queryset.filter(priority=values["priority"])
        if "category" in values:
            category = values["category"]
            queryset = queryset.filter(
                Q(primary_aid_type=category) | Q(_HasAidType(F(self.category_field), Value(category)))
            )
        return queryset.order_by("-created_at", "-pk")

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
    queryset = AidRequest.objects.select_related("source_record")
    serializer_class = AidRequestSerializer
    submission_serializer_class = AidRequestSubmissionSerializer
    category_field = "aid_types"


class AidOfferListView(_AidListView):
    queryset = AidOffer.objects.select_related("source_record")
    serializer_class = AidOfferSerializer
    submission_serializer_class = AidOfferSubmissionSerializer
    category_field = "source_record__aid_types"


class AidRequestDetailView(generics.RetrieveAPIView):
    parser_classes = [JSONParser]
    permission_classes = [AllowAny]
    queryset = AidRequest.objects.select_related("source_record")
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
        return Response(data)

    @transaction.atomic
    def patch(self, request, *args, **kwargs):
        staff_override = IsAdminUser().has_permission(request, self) and (
            not request.headers.get(TOKEN_HEADER)
            or (isinstance(request.data, Mapping) and "priority" in request.data)
        )
        household = None if staff_override else household_from_request(request)
        aid_request = self.get_object()
        if aid_request.is_demonstration:
            raise PermissionDenied("Historical demonstration requests are read-only.")

        if staff_override:
            serializer = PriorityOverrideSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            aid_request.priority = serializer.validated_data["priority"]
            aid_request.save(update_fields=["priority", "updated_at"])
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
