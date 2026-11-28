import re
from collections.abc import Mapping
from copy import copy

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Case, F, Value, When
from rest_framework import serializers

from .matching import remaining_categories
from .classification import classify_request
from .models import AidOffer, AidRequest, Priority, SocialMediaRecord, validate_finite_coordinate

_AID_TYPE_CODE = r"\A(?![0-9a-f]{32}\Z)[a-z][a-z0-9_]*\Z"
_PRIVATE_TEXT = re.compile(
    r"\b(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\b"
    r"|[\w.+-]+@[\w.-]+\.[a-z]{2,}"
    r"|(?<!\d)(?:\+?1[-. ]*)?(?:\(\d{3}\)|\d{3})[-. ]*\d{3}[-. ]*\d{4}(?!\d)"
    r"|\b[a-z]\d[a-z][ -]?\d[a-z]\d\b"
    r"|(?:^|\b(?:at|from|near|address|pickup)[: ]+)"
    r"\d{1,6}[a-z]?\s+(?:[\w'-]+\s+){1,4}(?:street|avenue|road|drive|lane|boulevard|crescent|court|st|ave|rd|dr|blvd|cres|ct)\b"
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

    def to_representation(self, entry):
        data = super().to_representation(entry)
        if entry.replay_number is not None and entry._state.db == "jasper":
            data["replay_source"] = {
                "event_id": "ab_2024_jasper",
                "basis": "Aggregate aid patterns",
                "number": entry.replay_number,
            }
        return data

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

    def to_representation(self, entry):
        data = super().to_representation(entry)
        if not entry.is_demonstration:
            data["priority_source"] = entry.priority_source
            if entry.resolved_at:
                data["status"] = "resolved"
            confirmed = sorted(receipt.category for receipt in entry.fulfillments.all())
            if confirmed:
                data["confirmed_categories"] = confirmed
                data["remaining_categories"] = sorted(remaining_categories(entry))
            data["classification"] = classify_request(entry.description, data["aid_types"])
        return data


class AidOfferSerializer(PublicAidEntrySerializer):
    aid_request = serializers.PrimaryKeyRelatedField(read_only=True)

    class Meta(PublicAidEntrySerializer.Meta):
        model = AidOffer
        provider_fields = ("provider_type", "provider_name", "availability", "capacity", "limitations")
        fields = (*PublicAidEntrySerializer.Meta.fields, "aid_request", *provider_fields)
        read_only_fields = fields

    def to_representation(self, entry):
        data = super().to_representation(entry)
        if entry.is_demonstration:
            for field in self.Meta.provider_fields:
                del data[field]
        elif entry.provider_type not in (AidOffer.ProviderType.BUSINESS, AidOffer.ProviderType.ORGANIZATION):
            data["provider_name"] = ""
        return data

    def get_aid_types(self, entry):
        if not entry.is_demonstration:
            return entry.aid_types or [entry.primary_aid_type]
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
    if _PRIVATE_TEXT.search(description):
        return True
    if any(float(number) in coordinates for number in _DECIMAL_NUMBER.findall(description)):
        return True

    text = " ".join(description.split())
    private_values = (community,)
    if household is not None:
        token = household.access_token
        lower_description = description.lower()
        if str(token) in lower_description or token.hex in lower_description:
            return True
        private_values += (
            household.contact_name, household.street_address, household.email, household.phone,
            household.alternate_phone, household.postal_code,
        )
    for private_value in private_values:
        value = " ".join(private_value.split())
        if value and re.search(rf"(?<!\w){re.escape(value)}(?!\w)", text, re.IGNORECASE):
            return True
    return False


def public_map_provider_name(offer):
    if offer.provider_type not in (AidOffer.ProviderType.BUSINESS, AidOffer.ProviderType.ORGANIZATION):
        return ""
    name = offer.provider_name.strip()
    if _has_private_details(name, offer.household, offer.community, (offer.latitude, offer.longitude)):
        return ""
    return name


class _AidSubmissionSerializer(_StrictInput, serializers.ModelSerializer):
    public_text_fields = ("description",)
    primary_aid_type = serializers.RegexField(_AID_TYPE_CODE, max_length=32)
    aid_types = serializers.ListField(
        child=serializers.RegexField(_AID_TYPE_CODE, max_length=32), required=False,
    )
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
        fields = ("primary_aid_type", "aid_types", "description", "community", "latitude", "longitude")

    def validate(self, attrs):
        if self.instance is not None and not attrs:
            raise serializers.ValidationError("Provide at least one field to update.")

        candidate = copy(self.instance) if self.instance is not None else self.Meta.model()
        for field, value in attrs.items():
            setattr(candidate, field, value)
        if (
            ("latitude" in attrs) != ("longitude" in attrs)
            or (candidate.latitude is None) != (candidate.longitude is None)
        ):
            raise serializers.ValidationError("Supply latitude and longitude together, or set both to null.")

        try:
            candidate.clean()
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.message_dict) from error
        for field in self.public_text_fields:
            value = getattr(candidate, field)
            if value and _has_private_details(
                value, self.context["household"], candidate.community, (candidate.latitude, candidate.longitude)
            ):
                raise serializers.ValidationError({
                    field: "Keep private household details and exact coordinates out of public text."
                })
        return attrs

    def update(self, instance, validated_data):
        for field, value in validated_data.items():
            setattr(instance, field, value)
        instance.save(update_fields=[*validated_data, "updated_at"])
        return instance


class AidRequestSubmissionSerializer(_AidSubmissionSerializer):
    primary_aid_type = serializers.RegexField(_AID_TYPE_CODE, max_length=32, required=False)

    class Meta(_AidSubmissionSerializer.Meta):
        model = AidRequest

    def validate(self, attrs):
        if self.instance is None and "primary_aid_type" not in attrs:
            if attrs.get("aid_types"):
                attrs["primary_aid_type"] = attrs["aid_types"][0]
            elif attrs.get("description"):
                attrs["primary_aid_type"] = "other"
            else:
                raise serializers.ValidationError({"primary_aid_type": "Choose a category or describe the help needed."})
        return super().validate(attrs)

    def create(self, validated_data):
        classification = classify_request(validated_data.get("description", ""), validated_data.get("aid_types", []))
        return super().create({
            **validated_data,
            "priority": classification["suggested_priority"],
            "priority_source": AidRequest.PrioritySource.AUTOMATIC,
        })

    def update(self, instance, validated_data):
        if "description" in validated_data:
            classification = classify_request(validated_data["description"], validated_data.get("aid_types", instance.aid_types))
            # Check provenance at write time so an earlier read cannot overwrite a staff decision.
            validated_data["priority"] = Case(
                When(priority_source=AidRequest.PrioritySource.AUTOMATIC, then=Value(classification["suggested_priority"])),
                default=F("priority"),
            )
        super().update(instance, validated_data)
        instance.refresh_from_db(fields=["priority", "priority_source"])
        return instance


class _SubmittedRequestField(serializers.PrimaryKeyRelatedField):
    def run_validation(self, data=serializers.empty):
        if data is not serializers.empty and data is not None and (type(data) is not int or data < 1):
            raise serializers.ValidationError("Use a positive integer request ID or null.")
        return super().run_validation(data)


class AidOfferSubmissionSerializer(_AidSubmissionSerializer):
    source_offer = _SubmittedRequestField(queryset=AidOffer.objects.filter(
        aid_request__isnull=True, is_demonstration=False), required=False, write_only=True)

    def validate(self, attrs):
        attrs = super().validate(attrs)
        source = attrs.get("source_offer")
        if source and (not attrs.get("aid_request") or source.household_id != self.context["household"].pk):
            raise serializers.ValidationError("Only the provider may link its general offer to a request.")
        return attrs

    public_text_fields = ("description", "provider_name", "limitations")
    capacity = serializers.IntegerField(required=False, allow_null=True, min_value=0, max_value=2147483647)
    aid_request = _SubmittedRequestField(
        queryset=AidRequest.objects.filter(is_demonstration=False, resolved_at__isnull=True),
        required=False,
        allow_null=True,
    )

    class Meta(_AidSubmissionSerializer.Meta):
        model = AidOffer
        fields = (*_AidSubmissionSerializer.Meta.fields, "aid_request", "source_offer", *AidOfferSerializer.Meta.provider_fields)


class AidOfferAvailabilitySerializer(AidOfferSubmissionSerializer):
    expected_capacity = serializers.IntegerField(min_value=0, allow_null=True, required=False, write_only=True)

    class Meta(AidOfferSubmissionSerializer.Meta):
        fields = ("availability", "capacity", "expected_capacity")

    def validate(self, attrs):
        if "expected_capacity" in attrs and attrs.pop("expected_capacity") != self.instance.capacity:
            raise serializers.ValidationError("Available capacity has changed. Review the remaining capacity before updating.")
        # Changing availability must remain possible even if the household profile has changed.
        if not attrs:
            raise serializers.ValidationError("Supply availability or capacity to update this offer.")
        return attrs


class PriorityOverrideSerializer(_StrictInput, serializers.Serializer):
    priority = serializers.ChoiceField(choices=Priority.choices)
