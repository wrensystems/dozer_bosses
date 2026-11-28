from rest_framework import generics, viewsets
from rest_framework.permissions import IsAdminUser

from .models import Household
from .serializers import AdminHouseholdSummarySerializer, HouseholdSerializer


class MyHouseholdView(generics.RetrieveUpdateAPIView):
    """The evacuee's own survey; created on first access."""

    serializer_class = HouseholdSerializer

    def get_object(self):
        household, _ = Household.objects.get_or_create(owner=self.request.user)
        return household


class AdminHouseholdViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [IsAdminUser]
    queryset = (
        Household.objects.select_related("owner", "safety_plan")
        .prefetch_related("members", "dependents", "vehicles")
        .order_by("-updated_at")
    )

    def get_serializer_class(self):
        return AdminHouseholdSummarySerializer if self.action == "list" else HouseholdSerializer
