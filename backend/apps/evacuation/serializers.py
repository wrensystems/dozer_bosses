from django.db import transaction
from rest_framework import serializers

from .models import Dependent, Household, HouseholdMember, SafetyPlan, Vehicle


class MemberSerializer(serializers.ModelSerializer):
    class Meta:
        model = HouseholdMember
        fields = ["id", "name", "age", "relationship", "phone", "email"]


class DependentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Dependent
        fields = ["id", "name", "age", "category", "location", "needs"]


class VehicleSerializer(serializers.ModelSerializer):
    class Meta:
        model = Vehicle
        fields = ["id", "description", "license_plate", "capacity", "status"]


class SafetyPlanSerializer(serializers.ModelSerializer):
    class Meta:
        model = SafetyPlan
        fields = ["muster_point", "evacuation_routes", "notes"]


class HouseholdSerializer(serializers.ModelSerializer):
    """Whole survey in one payload; nested lists are replaced on write."""

    members = MemberSerializer(many=True, required=False)
    dependents = DependentSerializer(many=True, required=False)
    vehicles = VehicleSerializer(many=True, required=False)
    safety_plan = SafetyPlanSerializer(required=False, allow_null=True)

    class Meta:
        model = Household
        fields = [
            "id", "access_token", "contact_name", "phone", "alternate_phone", "email",
            "street_address", "city", "state", "postal_code", "survey_completed",
            "members", "dependents", "vehicles", "safety_plan", "updated_at",
        ]
        read_only_fields = ["id", "access_token", "updated_at"]

    @transaction.atomic
    def create(self, validated_data):
        return self.update(Household.objects.create(), validated_data)

    @transaction.atomic
    def update(self, instance, validated_data):
        members = validated_data.pop("members", None)
        dependents = validated_data.pop("dependents", None)
        vehicles = validated_data.pop("vehicles", None)
        plan = validated_data.pop("safety_plan", None)

        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()

        for related, rows, model in (
            ("members", members, HouseholdMember),
            ("dependents", dependents, Dependent),
            ("vehicles", vehicles, Vehicle),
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
