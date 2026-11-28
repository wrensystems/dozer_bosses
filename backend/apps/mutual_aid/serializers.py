from collections.abc import Mapping

from rest_framework import serializers

from .models import AidOffer, AidRequest, Priority, SocialMediaRecord


class HistoricalSourceSerializer(serializers.ModelSerializer):
    class Meta:
        model = SocialMediaRecord
        fields = ("event_id", "date_week", "direction", "primary_aid_type", "aid_types", "urgency")
        read_only_fields = fields


class PublicAidEntrySerializer(serializers.ModelSerializer):
    aid_types = serializers.SerializerMethodField()
    created_at = serializers.SerializerMethodField()
    location = serializers.ReadOnlyField(source="public_location")
    source = HistoricalSourceSerializer(source="source_record", read_only=True)
    status = serializers.SerializerMethodField()

    class Meta:
        fields = (
            "id",
            "primary_aid_type",
            "aid_types",
            "description",
            "priority",
            "is_demonstration",
            "status",
            "location",
            "source",
            "created_at",
        )
        read_only_fields = fields

    def get_created_at(self, entry):
        if entry.is_demonstration:
            return None
        return serializers.DateTimeField().to_representation(entry.created_at)

    def get_status(self, entry):
        return "historical_demonstration" if entry.is_demonstration else "submitted"


class AidRequestSerializer(PublicAidEntrySerializer):
    class Meta(PublicAidEntrySerializer.Meta):
        model = AidRequest

    def get_aid_types(self, entry):
        return entry.aid_types or [entry.primary_aid_type]


class AidOfferSerializer(PublicAidEntrySerializer):
    aid_request = serializers.PrimaryKeyRelatedField(read_only=True)

    class Meta(PublicAidEntrySerializer.Meta):
        model = AidOffer
        fields = (*PublicAidEntrySerializer.Meta.fields, "aid_request")

    def get_aid_types(self, entry):
        source_types = entry.source_record.aid_types if entry.source_record_id else ()
        if not isinstance(source_types, list):
            return [entry.primary_aid_type]
        historical_types = (
            aid_type for aid_type in source_types
            if isinstance(aid_type, str) and aid_type.strip() and len(aid_type) <= 32
        )
        return list(dict.fromkeys((entry.primary_aid_type, *historical_types)))


class AidListFilterSerializer(serializers.Serializer):
    is_demonstration = serializers.ChoiceField(choices=("false", "true"), default="false")
    priority = serializers.ChoiceField(choices=Priority.choices, required=False)
    category = serializers.CharField(max_length=32, required=False)


class PriorityOverrideSerializer(serializers.Serializer):
    priority = serializers.ChoiceField(choices=Priority.choices)

    def to_internal_value(self, data):
        if isinstance(data, Mapping):
            unknown_fields = data.keys() - self.fields.keys()
            if unknown_fields:
                raise serializers.ValidationError({
                    field: "This field is not accepted." for field in sorted(unknown_fields)
                })
        return super().to_internal_value(data)
