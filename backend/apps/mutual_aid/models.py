from math import isfinite

from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator, RegexValidator
from django.db import models

from .communities import AREA_BY_CELL


class SocialMediaRecord(models.Model):
    """A de-identified row from the historical wildfire mutual aid dataset."""

    class Direction(models.TextChoices):
        REQUEST = "request", "Request"
        OFFER = "offer", "Offer"
        COORDINATION = "coordination", "Coordination"
        REPORTS_ON_AID = "reports_on_aid", "Reports on aid"
        BOTH = "both", "Both"
        ACKNOWLEDGEMENT = "acknowledgement", "Acknowledgement"
        INFORMATION_ONLY = "information_only", "Information only"
        NOT_MUTUAL_AID = "not_mutual_aid", "Not mutual aid"

    class Urgency(models.TextChoices):
        IMMEDIATE = "immediate", "Immediate"
        SHORT_TERM = "short_term", "Short term"
        ONGOING_RECOVERY = "ongoing_recovery", "Ongoing recovery"
        NOT_APPLICABLE = "not_applicable", "Not applicable"

    record_id = models.CharField(
        max_length=18, unique=True, validators=[RegexValidator(r"\Ar_[0-9a-f]{16}\Z")]
    )
    is_demonstration = models.BooleanField(default=True)
    coding_tier = models.CharField(max_length=32)
    event_id = models.CharField(max_length=64, db_index=True)
    event_basis = models.CharField(max_length=32)
    province = models.CharField(max_length=2)
    platform = models.CharField(max_length=16)
    source_type = models.CharField(max_length=32)
    source_name = models.CharField(max_length=128)
    date = models.DateField(null=True, blank=True)
    date_week = models.CharField(
        max_length=8,
        blank=True,
        validators=[RegexValidator(r"\A[0-9]{4}-W(?:0[1-9]|[1-4][0-9]|5[0-3])\Z")],
    )
    origin_region = models.CharField(max_length=64)
    destination_region = models.CharField(max_length=64)
    region_evidence = models.JSONField(default=dict, blank=True)
    keyword_groups = models.JSONField(default=list, blank=True)
    engagement_bucket = models.CharField(max_length=16)
    engagement_replies_bucket = models.CharField(max_length=16)
    text_length_bucket = models.CharField(max_length=16)
    generalisation = models.CharField(max_length=32)
    paraphrase_withheld = models.BooleanField()
    direction = models.CharField(max_length=16, choices=Direction.choices, db_index=True)
    primary_aid_type = models.CharField(max_length=32)
    aid_types = models.JSONField(default=list, blank=True)
    actor_type = models.CharField(max_length=32)
    beneficiary = models.CharField(max_length=32)
    is_organised_effort = models.BooleanField()
    mentions_animals = models.BooleanField()
    urgency = models.CharField(max_length=16, choices=Urgency.choices)
    confidence = models.CharField(max_length=16)
    paraphrase = models.CharField(max_length=300, blank=True)

    def __str__(self):
        return self.record_id


class Priority(models.TextChoices):
    HIGH = "high", "High"
    MEDIUM = "medium", "Medium"
    LOW = "low", "Low"
    UNCLASSIFIED = "unclassified", "Unclassified"


def validate_finite_coordinate(value):
    if not isfinite(value):
        raise ValidationError("Enter a finite coordinate.")


class AidEntry(models.Model):
    """Shared fields for an assistance request or offer."""

    source_record = models.OneToOneField(
        SocialMediaRecord, null=True, blank=True, on_delete=models.PROTECT
    )
    is_demonstration = models.BooleanField(default=False)
    # Sequence within a fictional Jasper replay, never a research record identifier.
    replay_number = models.PositiveSmallIntegerField(null=True, blank=True, unique=True, editable=False)
    primary_aid_type = models.CharField(max_length=32)
    aid_types = models.JSONField(default=list, blank=True)
    description = models.TextField(blank=True)
    priority = models.CharField(
        max_length=12, choices=Priority.choices, default=Priority.UNCLASSIFIED
    )
    household = models.ForeignKey(
        "evacuation.Household", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    community = models.CharField(
        max_length=120, blank=True, help_text="Community or municipality, without a street address."
    )
    latitude = models.FloatField(
        null=True,
        blank=True,
        validators=[validate_finite_coordinate, MinValueValidator(-90), MaxValueValidator(90)],
        help_text="Private WGS84 latitude in decimal degrees.",
    )
    longitude = models.FloatField(
        null=True,
        blank=True,
        validators=[validate_finite_coordinate, MinValueValidator(-180), MaxValueValidator(180)],
        help_text="Private WGS84 longitude in decimal degrees.",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True
        constraints = [
            # Django 5.0 requires the check keyword.
            models.CheckConstraint(
                check=(
                    models.Q(is_demonstration=True, source_record__isnull=False)
                    | models.Q(is_demonstration=False, source_record__isnull=True)
                ),
                name="%(app_label)s_%(class)s_demo_has_source",
            ),
            models.CheckConstraint(
                check=(
                    models.Q(latitude__isnull=True, longitude__isnull=True)
                    | models.Q(
                        latitude__isnull=False,
                        longitude__isnull=False,
                        latitude__range=(-90, 90),
                        longitude__range=(-180, 180),
                    )
                ),
                name="%(app_label)s_%(class)s_valid_coordinates",
            ),
        ]

    @property
    def public_location(self):
        """Return only a coarse point for public display."""
        if self.latitude is None or self.longitude is None:
            return None
        lat, lon = round(self.latitude, 1), round(self.longitude, 1)
        point = {"latitude": lat, "longitude": lon}
        # Derive the name from the already public grid cell; never return free-text community.
        if label := AREA_BY_CELL.get((lat, lon)):
            point["community"] = label
        return point

    def clean(self):
        super().clean()
        if not isinstance(self.aid_types, list) or any(
            not isinstance(aid_type, str) or not aid_type.strip() or len(aid_type) > 32
            for aid_type in self.aid_types
        ):
            raise ValidationError({"aid_types": "Enter a list of aid types, up to 32 characters each."})
        if len(set(self.aid_types)) != len(self.aid_types):
            raise ValidationError({"aid_types": "Each aid type may appear only once."})
        if self.aid_types and self.primary_aid_type not in self.aid_types:
            raise ValidationError({"aid_types": "Include the primary aid type in the list."})


class AidRequest(AidEntry):
    """A request for assistance."""

    class PrioritySource(models.TextChoices):
        LEGACY = "legacy", "Prior assessment source unknown"
        AUTOMATIC = "automatic", "Provisional automatic assignment"
        STAFF = "staff", "Staff reviewed"

    resolved_at = models.DateTimeField(null=True, blank=True, db_index=True)
    priority_source = models.CharField(max_length=12, choices=PrioritySource.choices, default=PrioritySource.LEGACY)


class AidOffer(AidEntry):
    """A general offer or a direct offer associated with an aid request."""

    class ProviderType(models.TextChoices):
        INDIVIDUAL = "individual", "Individual"
        BUSINESS = "business", "Business"
        ORGANIZATION = "organization", "Organization"

    class Availability(models.TextChoices):
        AVAILABLE_NOW = "available_now", "Available now"
        BY_ARRANGEMENT = "by_arrangement", "By arrangement"
        UNAVAILABLE = "unavailable", "Unavailable"

    provider_type = models.CharField(
        max_length=16, choices=ProviderType.choices, default=ProviderType.INDIVIDUAL
    )
    provider_name = models.CharField(max_length=120, blank=True)
    availability = models.CharField(
        max_length=16, choices=Availability.choices, default=Availability.BY_ARRANGEMENT
    )
    capacity = models.PositiveIntegerField(
        null=True, blank=True, validators=[MaxValueValidator(2147483647)],
        help_text="Number of households this offer can support.",
    )
    limitations = models.CharField(max_length=500, blank=True)
    aid_request = models.ForeignKey(
        AidRequest, null=True, blank=True, on_delete=models.SET_NULL, related_name="offers"
    )
    source_offer = models.ForeignKey("self", null=True, blank=True, on_delete=models.CASCADE, related_name="direct_offers")
    interested_requests = models.ManyToManyField(AidRequest, blank=True, related_name="+")

    def clean(self):
        super().clean()
        if len(self.aid_types) > 32:
            raise ValidationError({"aid_types": "Select up to 32 aid types."})
        if self.provider_type == self.ProviderType.INDIVIDUAL and self.provider_name:
            raise ValidationError({"provider_name": "Individual offers do not accept a public name."})
        is_named_provider = self.provider_type in (self.ProviderType.BUSINESS, self.ProviderType.ORGANIZATION)
        if is_named_provider and not (self.provider_name or "").strip():
            raise ValidationError({"provider_name": "Enter the public name of the business or organization."})


class AidFulfillment(models.Model):
    request = models.ForeignKey(AidRequest, on_delete=models.CASCADE, related_name="fulfillments")
    offer = models.ForeignKey(AidOffer, on_delete=models.CASCADE, related_name="fulfillments")
    category = models.CharField(max_length=32)
    confirmed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("request", "category"), name="unique_received_request_category"),
        ]
