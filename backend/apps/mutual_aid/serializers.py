import re
from collections.abc import Mapping

from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from .models import AidOffer, AidRequest, Priority, SocialMediaRecord, validate_finite_coordinate

_AID_TYPE_CODE = r"\A(?![0-9a-f]{32}\Z)[a-z][a-z0-9_]*\Z"
_PRIVATE_TEXT = re.compile(
    r"\b(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\b"
    r"|[\w.+-]+@[\w.-]+\.[a-z]{2,}"
    r"|(?<!\d)(?:\+?1[-. ]*)?(?:\(\d{3}\)|\d{3})[-. ]*\d{3}[-. ]*\d{4}(?!\d)"
    r"|\b[a-z]\d[a-z][ -]?\d[a-z]\d\b"
    r"|(?<![\w.])[+-]?\d{1,3}\.\d{2,}(?:\s*[,;/]\s*|\s+)[+-]?\d{1,3}\.\d{2,}\b",
    re.IGNORECASE,
)
_DECIMAL_NUMBER = re.compile(r"(?<![\w.])[+-]?\d{1,3}\.\d{2,}\b")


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


class _StrictInput:
    def to_internal_value(self, data):
        if isinstance(data, Mapping):
            unknown_fields = data.keys() - self.fields.keys()
            if unknown_fields:
                raise serializers.ValidationError({
                    field: "This field is not accepted." for field in sorted(unknown_fields)
                })
        return super().to_internal_value(data)


class _CoordinateField(serializers.FloatField):
    def to_internal_value(self, data):
        if isinstance(data, bool):
            self.fail("invalid")
        return super().to_internal_value(data)


def _has_private_details(description, household, community, coordinates):
    lower_description = description.lower()
    token = household.access_token
    if str(token) in lower_description or token.hex in lower_description:
        return True
    if _PRIVATE_TEXT.search(description):
        return True
    if any(float(number) in coordinates for number in _DECIMAL_NUMBER.findall(description)):
        return True

    text = " ".join(description.split())
    private_values = (
        community, household.contact_name, household.street_address,
        household.email, household.phone, household.alternate_phone, household.postal_code,
    )
    for private_value in private_values:
        value = " ".join(private_value.split())
        if value and re.search(rf"(?<!\w){re.escape(value)}(?!\w)", text, re.IGNORECASE):
            return True
    return False


class _AidSubmissionSerializer(_StrictInput, serializers.ModelSerializer):
    primary_aid_type = serializers.RegexField(_AID_TYPE_CODE, max_length=32)
    description = serializers.CharField(required=False, allow_blank=True, max_length=2000)
    latitude = _CoordinateField(
        required=False, allow_null=True,
        min_value=-90, max_value=90, validators=[validate_finite_coordinate],
    )
    longitude = _CoordinateField(
        required=False, allow_null=True,
        min_value=-180, max_value=180, validators=[validate_finite_coordinate],
    )

    class Meta:
        fields = ("primary_aid_type", "description", "community", "latitude", "longitude")

    def validate(self, attrs):
        if self.instance is not None and not attrs:
            raise serializers.ValidationError("Provide at least one field to update.")

        latitude = attrs.get("latitude", getattr(self.instance, "latitude", None))
        longitude = attrs.get("longitude", getattr(self.instance, "longitude", None))
        if ("latitude" in attrs) != ("longitude" in attrs) or (latitude is None) != (longitude is None):
            raise serializers.ValidationError("Supply latitude and longitude together, or set both to null.")

        description = attrs.get("description", getattr(self.instance, "description", ""))
        community = attrs.get("community", getattr(self.instance, "community", ""))
        if description and _has_private_details(
            description, self.context["household"], community, (latitude, longitude)
        ):
            raise serializers.ValidationError({
                "description": "Keep private household details and exact coordinates out of the public description."
            })
        return attrs


class AidRequestSubmissionSerializer(_AidSubmissionSerializer):
    aid_types = serializers.ListField(
        child=serializers.RegexField(_AID_TYPE_CODE, max_length=32), required=False,
    )

    class Meta(_AidSubmissionSerializer.Meta):
        model = AidRequest
        fields = (*_AidSubmissionSerializer.Meta.fields, "aid_types")

    def validate(self, attrs):
        attrs = super().validate(attrs)
        candidate = AidRequest(
            primary_aid_type=attrs.get("primary_aid_type", getattr(self.instance, "primary_aid_type", "")),
            aid_types=attrs.get("aid_types", getattr(self.instance, "aid_types", [])),
        )
        try:
            candidate.clean()
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.message_dict) from error
        return attrs

    def update(self, instance, validated_data):
        for field, value in validated_data.items():
            setattr(instance, field, value)
        instance.save(update_fields=[*validated_data, "updated_at"])
        return instance


class _SubmittedRequestField(serializers.PrimaryKeyRelatedField):
    def run_validation(self, data=serializers.empty):
        if data is not serializers.empty and data is not None and (type(data) is not int or data < 1):
            raise serializers.ValidationError("Use a positive integer request ID or null.")
        return super().run_validation(data)


class AidOfferSubmissionSerializer(_AidSubmissionSerializer):
    aid_request = _SubmittedRequestField(
        queryset=AidRequest.objects.filter(is_demonstration=False),
        required=False,
        allow_null=True,
    )

    class Meta(_AidSubmissionSerializer.Meta):
        model = AidOffer
        fields = (*_AidSubmissionSerializer.Meta.fields, "aid_request")


class PriorityOverrideSerializer(_StrictInput, serializers.Serializer):
    priority = serializers.ChoiceField(choices=Priority.choices)
