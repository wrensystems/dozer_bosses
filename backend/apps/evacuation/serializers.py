from django.utils import timezone
from rest_framework import serializers

from config.scenario_db import atomic_for_resident_data

from .models import (
    Dependent,
    DeviceCheckIn,
    EvacuationNotice,
    EvacuationResponse,
    Household,
    HouseholdMember,
    Pet,
    SharedLocation,
    SafetyPlan,
    Vehicle,
)


class MemberSerializer(serializers.ModelSerializer):
    class Meta:
        model = HouseholdMember
        fields = ["id", "name", "age", "relationship", "phone", "email"]


class DependentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Dependent
        fields = ["id", "name", "age", "category", "location", "needs"]


class PetSerializer(serializers.ModelSerializer):
    class Meta:
        model = Pet
        fields = ["id", "name", "species", "breed", "count", "special_needs", "needs_carrier", "vet_name", "vet_phone"]


class VehicleSerializer(serializers.ModelSerializer):
    class Meta:
        model = Vehicle
        fields = ["id", "description", "license_plate", "capacity", "status"]


SAFETY_PLAN_FIELDS = [
    "plan_title", "safe_exits", "evacuation_routes", "alternate_routes", "muster_point",
    "alternate_muster_point", "child_pickup_name", "child_pickup_phone", "child_pickup2_name",
    "child_pickup2_phone", "school_pickup_instructions", "health_info", "medications",
    "emergency_kit_location", "insurance_info", "family_doctor", "pet_plan", "regional_risks",
    "local_emergency_numbers", "nearby_contact_name", "nearby_contact_phone",
    "out_of_town_contact_name", "out_of_town_contact_phone", "fire_extinguisher_location",
    "water_valve_location", "water_shutoff_instructions", "electrical_panel_location",
    "gas_valve_location", "gas_shutoff_instructions", "utility_equipment",
    "utility_phone_numbers", "floor_drain_location", "go_bag_ready", "notes",
]


class SafetyPlanSerializer(serializers.ModelSerializer):
    class Meta:
        model = SafetyPlan
        fields = SAFETY_PLAN_FIELDS


class HouseholdSerializer(serializers.ModelSerializer):
    """Whole survey in one payload; nested lists are replaced on write."""

    members = MemberSerializer(many=True, required=False)
    dependents = DependentSerializer(many=True, required=False)
    vehicles = VehicleSerializer(many=True, required=False)
    pets = PetSerializer(many=True, required=False)
    safety_plan = SafetyPlanSerializer(required=False, allow_null=True)

    class Meta:
        model = Household
        fields = [
            "id", "access_token", "contact_name", "phone", "alternate_phone", "email",
            "street_address", "city", "state", "postal_code", "survey_completed",
            "members", "dependents", "vehicles", "pets", "safety_plan", "updated_at",
        ]
        read_only_fields = ["id", "access_token", "updated_at"]

    @atomic_for_resident_data
    def create(self, validated_data):
        home = Household.objects.create()
        # A synthetic townsite point (demo placeholder); no submitted address or device position is geocoded,
        # but it lets survey households appear on the IC map.
        home.latitude = 52.87 + (home.pk % 9) * 0.0005
        home.longitude = -118.086 + (home.pk % 13) * 0.0005
        return self.update(home, validated_data)

    @atomic_for_resident_data
    def update(self, instance, validated_data):
        members = validated_data.pop("members", None)
        dependents = validated_data.pop("dependents", None)
        vehicles = validated_data.pop("vehicles", None)
        pets = validated_data.pop("pets", None)
        plan = validated_data.pop("safety_plan", None)

        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

        for related, rows, model in (
            ("members", members, HouseholdMember),
            ("dependents", dependents, Dependent),
            ("vehicles", vehicles, Vehicle),
            ("pets", pets, Pet),
        ):
            if rows is not None:
                getattr(instance, related).all().delete()
                model.objects.bulk_create([model(household=instance, **row) for row in rows])
        if plan is not None:
            SafetyPlan.objects.update_or_create(household=instance, defaults=plan)
        return instance


class AdminHouseholdDetailSerializer(HouseholdSerializer):
    """Admins can review households but never see the resident's access token."""

    class Meta(HouseholdSerializer.Meta):
        fields = [f for f in HouseholdSerializer.Meta.fields if f != "access_token"]


class AdminHouseholdSummarySerializer(serializers.ModelSerializer):
    member_count = serializers.IntegerField(source="members.count")
    dependent_count = serializers.IntegerField(source="dependents.count")

    class Meta:
        model = Household
        fields = [
            "id", "contact_name", "phone", "street_address", "city",
            "survey_completed", "member_count", "dependent_count", "updated_at",
        ]


class EvacuationNoticeSerializer(serializers.ModelSerializer):
    response_count = serializers.IntegerField(source="responses.count", read_only=True)
    target_count = serializers.IntegerField(source="households.count", read_only=True)

    class Meta:
        model = EvacuationNotice
        fields = ["id", "title", "reason", "message", "is_active", "created_at", "ended_at", "response_count", "target_count"]
        read_only_fields = ["id", "is_active", "created_at", "ended_at", "response_count", "target_count"]
        extra_kwargs = {"reason": {"required": True, "allow_blank": False}}


class SharedLocationSerializer(serializers.ModelSerializer):
    class Meta:
        model = SharedLocation
        fields = ["latitude", "longitude", "accuracy_m", "consent", "captured_at"]
        read_only_fields = ["captured_at"]

    def validate_consent(self, value):
        if value is not True:
            raise serializers.ValidationError("Location is only saved after you explicitly agree to share it.")
        return value

    def validate(self, attrs):
        if "consent" not in attrs:
            raise serializers.ValidationError({"consent": "Consent is required."})
        return attrs


def _location_for(obj):
    loc = getattr(obj.household, "shared_location", None)
    return SharedLocationSerializer(loc).data if loc else None


class PublicNoticeSerializer(serializers.ModelSerializer):
    class Meta:
        model = EvacuationNotice
        fields = ["id", "title", "reason", "message", "created_at", "area_polygon"]


class AccountedForMixin(serializers.ModelSerializer):
    family_roster = serializers.ListField(child=serializers.CharField(max_length=200), required=False, max_length=100)
    family_accounted = serializers.ListField(child=serializers.CharField(max_length=200), required=False, max_length=100)
    accounted_summary = serializers.CharField(read_only=True)
    not_accounted = serializers.ListField(child=serializers.CharField(), read_only=True)


class MockCallMixin(AccountedForMixin):
    """`mock_911_requested` records that the demo (simulated) 911 call ran; nothing is ever dialed."""

    mock_911_requested = serializers.BooleanField(write_only=True, required=False, default=False)

    def _stamp(self, validated, instance=None):
        requested = validated.pop("mock_911_requested", False)
        if requested and validated.get("needs_emergency_services") and not (instance and instance.mock_911_at):
            validated["mock_911_at"] = timezone.now()
        elif validated.get("needs_emergency_services") is False:
            validated["mock_911_at"] = None
        return validated

    def create(self, validated_data):
        return super().create(self._stamp(validated_data))

    def update(self, instance, validated_data):
        return super().update(instance, self._stamp(validated_data, instance))


class EvacuationResponseSerializer(MockCallMixin):
    class Meta:
        model = EvacuationResponse
        fields = [
            "id", "notice", "needs_emergency_services", "mock_911_requested", "mock_911_at", "has_food",
            "has_water", "needs_medical", "has_transportation", "using_evacuation_route", "family_roster", "family_accounted",
            "accounted_summary", "not_accounted", "updated_at",
        ]
        read_only_fields = ["id", "notice", "mock_911_at", "updated_at"]


class AdminEvacuationResponseSerializer(EvacuationResponseSerializer):
    needs_attention = serializers.BooleanField(read_only=True)
    household_id = serializers.IntegerField(source="household.id", read_only=True)
    contact_name = serializers.CharField(source="household.contact_name", read_only=True)
    phone = serializers.CharField(source="household.phone", read_only=True)
    street_address = serializers.CharField(source="household.street_address", read_only=True)
    location = serializers.SerializerMethodField()

    def get_location(self, obj):
        return _location_for(obj)

    class Meta(EvacuationResponseSerializer.Meta):
        fields = EvacuationResponseSerializer.Meta.fields + [
            "needs_attention", "household_id", "contact_name", "phone", "street_address", "location",
        ]


class DeviceCheckInSerializer(MockCallMixin):
    class Meta:
        model = DeviceCheckIn
        fields = [
            "id", "needs_emergency_services", "mock_911_requested", "mock_911_at", "has_food", "has_water",
            "needs_medical", "has_transportation", "using_evacuation_route", "family_roster", "family_accounted",
            "accounted_summary", "not_accounted", "updated_at",
        ]
        read_only_fields = ["id", "mock_911_at", "updated_at"]


class AdminDeviceCheckInSerializer(DeviceCheckInSerializer):
    needs_attention = serializers.BooleanField(read_only=True)
    household_id = serializers.IntegerField(source="household.id", read_only=True)
    device_id = serializers.UUIDField(source="household.access_token", read_only=True)
    contact_name = serializers.CharField(source="household.contact_name", read_only=True)
    phone = serializers.CharField(source="household.phone", read_only=True)
    street_address = serializers.CharField(source="household.street_address", read_only=True)
    location = serializers.SerializerMethodField()

    def get_location(self, obj):
        return _location_for(obj)

    class Meta(DeviceCheckInSerializer.Meta):
        fields = DeviceCheckInSerializer.Meta.fields + [
            "needs_attention", "household_id", "device_id", "contact_name", "phone", "street_address", "location",
        ]
