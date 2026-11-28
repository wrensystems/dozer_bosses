from config.scenario_db import atomic_for_resident_data
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsIncidentCommander

from .geo import clean_polygon, point_in_polygon
from . import sms as sms_provider
from .models import EvacuationNotice, Household, SmsMessage, SmsRecipient


def household_label(h):
    return h.contact_name or f"Household #{h.pk}"


def household_point(h):
    return {
        "id": h.id,
        "name": household_label(h),
        "address": ", ".join(p for p in (h.street_address, h.city, h.state) if p),
        "latitude": h.latitude,
        "longitude": h.longitude,
        "phone": h.phone or h.alternate_phone,
    }


def geocoded_households():
    return Household.objects.exclude(latitude=None).exclude(longitude=None).order_by("id")


class IncidentMapHouseholdsView(APIView):
    """Home addresses with coordinates, for the incident commander's map."""

    permission_classes = [IsIncidentCommander]

    def get(self, request):
        return Response([household_point(h) for h in geocoded_households()])


class AreaSendSerializer(serializers.Serializer):
    polygon = serializers.JSONField()
    action = serializers.ChoiceField(choices=["notice", "sms"])
    title = serializers.CharField(max_length=160, required=False, allow_blank=True)
    reason = serializers.CharField(required=False, allow_blank=True)
    message = serializers.CharField(max_length=480, required=False, allow_blank=True)

    def validate_polygon(self, value):
        try:
            return clean_polygon(value)
        except ValueError as e:
            raise serializers.ValidationError(str(e))

    def validate(self, attrs):
        if attrs["action"] == "notice" and not attrs.get("reason", "").strip():
            raise serializers.ValidationError({"reason": "Give the reason residents are being evacuated."})
        if attrs["action"] == "sms" and not attrs.get("message", "").strip():
            raise serializers.ValidationError({"message": "Write the SMS message to send."})
        return attrs


class SendToAreaView(APIView):
    """Evacuation notice or MOCK SMS to every household whose home is inside the drawn polygon."""

    permission_classes = [IsIncidentCommander]

    @atomic_for_resident_data
    def post(self, request):
        serializer = AreaSendSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        polygon = data["polygon"]
        inside = [h for h in geocoded_households() if point_in_polygon(h.latitude, h.longitude, polygon)]
        if not inside:
            return Response({"detail": "No registered homes are inside that area."}, status=status.HTTP_400_BAD_REQUEST)

        result = {"mock": True, "action": data["action"], "recipient_count": len(inside), "households": [household_point(h) for h in inside]}
        if data["action"] == "notice":
            EvacuationNotice.objects.filter(is_active=True).update(is_active=False, ended_at=timezone.now())
            notice = EvacuationNotice.objects.create(
                title=data.get("title") or "Evacuation order",
                reason=data["reason"], message=data.get("message", ""),
                is_active=True, created_by=request.user, area_polygon=polygon,
            )
            notice.households.set(inside)
            result["notice_id"] = notice.id
            return Response(result, status=status.HTTP_201_CREATED)

        sms = SmsMessage.objects.create(body=data["message"], sender=request.user, area_polygon=polygon)
        recipients = [
            SmsRecipient(message=sms, household=h, name=household_label(h), phone=h.phone or h.alternate_phone)
            for h in inside if h.phone or h.alternate_phone
        ]
        SmsRecipient.objects.bulk_create(recipients)
        sms.skipped_no_phone = len(inside) - len(recipients)
        sms.save(update_fields=["skipped_no_phone"])
        if sms_provider.real_enabled():
            sms.delivery_status, sms.delivery_detail = sms_provider.send_real_test_sms(
                f"[IAPGo demo] {data['message']} (would reach {len(recipients)} residents)"
            )
            sms.save(update_fields=["delivery_status", "delivery_detail"])
        result.update(sms_id=sms.id, sms_sent=len(recipients), skipped_no_phone=sms.skipped_no_phone,
                      delivery_status=sms.delivery_status, delivery_detail=sms.delivery_detail)
        result["mock"] = sms.delivery_status == "mock"
        return Response(result, status=status.HTTP_201_CREATED)


class SmsLogView(APIView):
    """The mock SMS log (most recent first)."""

    permission_classes = [IsIncidentCommander]

    def get(self, request):
        rows = SmsMessage.objects.prefetch_related("recipients")[:25]
        return Response([
            {
                "id": m.id, "body": m.body, "created_at": m.created_at, "mock": m.delivery_status == "mock",
                "delivery_status": m.delivery_status, "delivery_detail": m.delivery_detail,
                "recipient_count": len(m.recipients.all()), "skipped_no_phone": m.skipped_no_phone,
                "recipients": [{"name": r.name, "phone": r.phone} for r in m.recipients.all()],
            }
            for m in rows
        ])


class SmsConfigView(APIView):
    """Whether SMS goes to a real demo phone (never reveals credentials or the full number)."""

    permission_classes = [IsIncidentCommander]

    def get(self, request):
        cfg = sms_provider.real_config()
        return Response({"real": cfg is not None, "demo_phone": sms_provider.mask(cfg["to"]) if cfg else ""})
