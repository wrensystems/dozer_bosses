from django.db.models import BooleanField, F, Func, Q, Value
from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.response import Response

from .models import AidOffer, AidRequest
from .serializers import (
    AidListFilterSerializer,
    AidOfferSerializer,
    AidRequestSerializer,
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
    permission_classes = [AllowAny]
    category_field = None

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
        return Response(
            {
                "code": "household_token_unavailable",
                "detail": "Household-token verification is unavailable.",
            },
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )


class AidRequestListView(_AidListView):
    queryset = AidRequest.objects.select_related("source_record")
    serializer_class = AidRequestSerializer
    category_field = "aid_types"


class AidOfferListView(_AidListView):
    queryset = AidOffer.objects.select_related("source_record")
    serializer_class = AidOfferSerializer
    category_field = "source_record__aid_types"


class AidRequestDetailView(generics.RetrieveAPIView):
    permission_classes = [AllowAny]
    queryset = AidRequest.objects.select_related("source_record")
    serializer_class = AidRequestSerializer

    def get_authenticators(self):
        if self.request.method == "PATCH":
            return super().get_authenticators()
        return []

    def get_permissions(self):
        if self.request.method == "PATCH":
            return [IsAdminUser()]
        return super().get_permissions()

    def patch(self, request, *args, **kwargs):
        aid_request = self.get_object()
        if aid_request.is_demonstration:
            raise PermissionDenied("Historical demonstration requests are read-only.")

        serializer = PriorityOverrideSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        aid_request.priority = serializer.validated_data["priority"]
        aid_request.save(update_fields=["priority", "updated_at"])
        return Response(self.get_serializer(aid_request).data)
