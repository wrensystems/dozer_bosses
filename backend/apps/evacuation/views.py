import uuid

from rest_framework import generics, viewsets
from rest_framework.exceptions import NotFound
from rest_framework.permissions import AllowAny, IsAdminUser

from .models import Household
from .serializers import (
    AdminHouseholdDetailSerializer,
    AdminHouseholdSummarySerializer,
    HouseholdSerializer,
)

TOKEN_HEADER = "X-Household-Token"


class HouseholdCreateView(generics.CreateAPIView):
    """Anonymous residents create their household; the response includes access_token."""

    serializer_class = HouseholdSerializer
    permission_classes = [AllowAny]
    authentication_classes = []


class MyHouseholdView(generics.RetrieveUpdateAPIView):
    """The resident's own survey, identified by the X-Household-Token header."""

    serializer_class = HouseholdSerializer
    permission_classes = [AllowAny]
    authentication_classes = []

    def get_object(self):
        try:
            token = uuid.UUID(self.request.headers.get(TOKEN_HEADER, ""))
        except ValueError:
            raise NotFound("Household not found.")
        try:
            return Household.objects.get(access_token=token)
        except Household.DoesNotExist:
            raise NotFound("Household not found.")


class AdminHouseholdViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [IsAdminUser]
    queryset = (
        Household.objects.select_related("safety_plan")
        .prefetch_related("members", "dependents", "vehicles")
        .order_by("-updated_at")
    )

    def get_serializer_class(self):
        if self.action == "list":
            return AdminHouseholdSummarySerializer
        return AdminHouseholdDetailSerializer
