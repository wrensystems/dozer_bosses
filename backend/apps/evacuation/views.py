import uuid

from config.scenario_db import atomic_for_resident_data
from django.utils import timezone

from rest_framework import generics, mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.exceptions import NotFound
from rest_framework.permissions import AllowAny, IsAdminUser

from apps.accounts.permissions import IsIncidentCommander

from .models import DeviceCheckIn, EvacuationNotice, EvacuationResponse, Household, SharedLocation
from .serializers import (
    AdminDeviceCheckInSerializer,
    AdminHouseholdDetailSerializer,
    DeviceCheckInSerializer,
    AdminEvacuationResponseSerializer,
    AdminHouseholdSummarySerializer,
    EvacuationNoticeSerializer,
    EvacuationResponseSerializer,
    PublicNoticeSerializer,
    SharedLocationSerializer,
    HouseholdSerializer,
)

TOKEN_HEADER = "X-Household-Token"


class HouseholdCreateView(generics.CreateAPIView):
    """Anonymous residents create their household; the response includes access_token."""

    serializer_class = HouseholdSerializer
    permission_classes = [AllowAny]
    authentication_classes = []


def household_from_request(request):
    try:
        token = uuid.UUID(request.headers.get(TOKEN_HEADER, ""))
    except ValueError:
        raise NotFound("Household not found.")
    try:
        return Household.objects.get(access_token=token)
    except Household.DoesNotExist:
        raise NotFound("Household not found.")


class MyHouseholdView(generics.RetrieveUpdateAPIView):
    """The resident's own survey, identified by the X-Household-Token header."""

    serializer_class = HouseholdSerializer
    permission_classes = [AllowAny]
    authentication_classes = []

    def get_object(self):
        return household_from_request(self.request)


def active_notice(request=None):
    """The active notice visible to this caller: area-targeted notices only reach the households inside the area."""
    notice = EvacuationNotice.objects.filter(is_active=True).first()
    if notice and (notice.area_polygon or notice.households.exists()):
        try:
            token = uuid.UUID(request.headers.get(TOKEN_HEADER, "")) if request else None
        except ValueError:
            token = None
        if not token or not notice.households.filter(access_token=token).exists():
            return None
    return notice


class ActiveNoticeView(APIView):
    """Polled by the resident app: the active notice, or null when all is clear."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        notice = active_notice(request)
        return Response(PublicNoticeSerializer(notice).data if notice else None)


class PublishedNoticeView(APIView):
    """The incident shown on the public map, independent of household targeting."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        notice = EvacuationNotice.objects.filter(is_active=True).first()
        return Response(PublicNoticeSerializer(notice).data if notice else None,
                        headers={"Cache-Control": "no-store"})


class MyEvacuationResponseView(APIView):
    """The resident's status form for the active notice (one per household per notice)."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def _notice(self):
        notice = active_notice(self.request)
        if not notice:
            raise NotFound("No active evacuation notice.")
        return notice

    def get(self, request):
        household, notice = household_from_request(request), self._notice()
        response = EvacuationResponse.objects.filter(notice=notice, household=household).first()
        return Response(EvacuationResponseSerializer(response).data if response else None)

    def put(self, request):
        household, notice = household_from_request(request), self._notice()
        existing = EvacuationResponse.objects.filter(notice=notice, household=household).first()
        serializer = EvacuationResponseSerializer(existing, data=request.data)
        serializer.is_valid(raise_exception=True)
        if "notice" in request.data and str(request.data["notice"]) != str(notice.pk):
            return Response(
                {"detail": "The active notice changed. Review the new notice and check in again."},
                status=status.HTTP_409_CONFLICT,
            )
        serializer.save(notice=notice, household=household)
        return Response(serializer.data)


class MyCheckInView(APIView):
    """The device's latest check-in answers; works with or without an active notice."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        row = DeviceCheckIn.objects.filter(household=household_from_request(request)).first()
        return Response(DeviceCheckInSerializer(row).data if row else None)

    def put(self, request):
        household = household_from_request(request)
        serializer = DeviceCheckInSerializer(DeviceCheckIn.objects.filter(household=household).first(), data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(household=household)
        return Response(serializer.data)


class MyLocationView(APIView):
    """The location this device explicitly chose to share. Nothing is stored until consent=true is sent."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        row = SharedLocation.objects.filter(household=household_from_request(request)).first()
        return Response(SharedLocationSerializer(row).data if row else None)

    def put(self, request):
        household = household_from_request(request)
        serializer = SharedLocationSerializer(SharedLocation.objects.filter(household=household).first(), data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(household=household, captured_at=timezone.now())
        return Response(serializer.data)

    def delete(self, request):
        SharedLocation.objects.filter(household=household_from_request(request)).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminCheckInViewSet(viewsets.ReadOnlyModelViewSet):
    """Admin read access to device-linked check-in answers (device_id is the household access token)."""

    permission_classes = [IsAdminUser]
    queryset = DeviceCheckIn.objects.filter(household__retired_fixture=False).select_related("household", "household__shared_location").order_by("-updated_at")
    serializer_class = AdminDeviceCheckInSerializer


class AdminNoticeViewSet(
    mixins.CreateModelMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet
):
    """Admins issue (create = activate) and end evacuation notices and review responses."""

    permission_classes = [IsAdminUser]
    queryset = EvacuationNotice.objects.all()
    serializer_class = EvacuationNoticeSerializer

    def get_permissions(self):
        # Reading is for any staff; issuing or ending a notice needs an Incident Commander.
        if self.action in ("create", "deactivate"):
            return [IsIncidentCommander()]
        return super().get_permissions()

    @atomic_for_resident_data
    def perform_create(self, serializer):
        EvacuationNotice.objects.filter(is_active=True).update(is_active=False, ended_at=timezone.now())
        serializer.save(is_active=True, created_by=self.request.user)

    @action(detail=True, methods=["post"])
    def deactivate(self, request, pk=None):
        notice = self.get_object()
        if notice.is_active:
            notice.is_active, notice.ended_at = False, timezone.now()
            notice.save()
        return Response(self.get_serializer(notice).data)

    @action(detail=True, methods=["get"])
    def responses(self, request, pk=None):
        rows = self.get_object().responses.filter(household__retired_fixture=False).select_related("household", "household__shared_location").order_by("-updated_at")
        return Response(AdminEvacuationResponseSerializer(rows, many=True).data)


class AdminHouseholdViewSet(viewsets.ReadOnlyModelViewSet):
    permission_classes = [IsAdminUser]
    queryset = (
        Household.objects.select_related("safety_plan")
        .prefetch_related("members", "dependents", "vehicles", "pets")
        .order_by("-updated_at")
    )

    def get_serializer_class(self):
        if self.action == "list":
            return AdminHouseholdSummarySerializer
        return AdminHouseholdDetailSerializer
