import uuid

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone


class CurrentHouseholdManager(models.Manager):
    def get_queryset(self):
        return super().get_queryset().filter(retired_fixture=False)


class Household(models.Model):
    # Preserve old demo installation rows and their history outside operational queries.
    retired_fixture = models.BooleanField(default=False, editable=False)
    objects = CurrentHouseholdManager()

    # Residents are anonymous for now: they are identified by access_token, which the
    # client stores. owner stays optional for a future account system.
    owner = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="household",
        null=True,
        blank=True,
    )
    access_token = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    contact_name = models.CharField(max_length=120, blank=True)
    phone = models.CharField(max_length=32, blank=True)
    alternate_phone = models.CharField(max_length=32, blank=True)
    email = models.EmailField(blank=True)
    street_address = models.CharField(max_length=255, blank=True)
    city = models.CharField(max_length=120, blank=True)
    state = models.CharField(max_length=64, blank=True)
    postal_code = models.CharField(max_length=20, blank=True)
    # Geocoded home position (set by admins/seed data, never by residents); used for the incident map.
    latitude = models.FloatField(null=True, blank=True, validators=[MinValueValidator(-90), MaxValueValidator(90)])
    longitude = models.FloatField(null=True, blank=True, validators=[MinValueValidator(-180), MaxValueValidator(180)])
    survey_completed = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Household #{self.pk}"


class HouseholdMember(models.Model):
    household = models.ForeignKey(Household, on_delete=models.CASCADE, related_name="members")
    name = models.CharField(max_length=120)
    age = models.PositiveSmallIntegerField()
    relationship = models.CharField(max_length=64, blank=True)
    phone = models.CharField(max_length=32, blank=True)
    email = models.EmailField(blank=True)


class Dependent(models.Model):
    """Other family the evacuee wants registered (elderly, children, etc.)."""

    class Category(models.TextChoices):
        CHILD = "child", "Child"
        ELDERLY = "elderly", "Elderly"
        OTHER = "other", "Other"

    household = models.ForeignKey(Household, on_delete=models.CASCADE, related_name="dependents")
    name = models.CharField(max_length=120)
    age = models.PositiveSmallIntegerField(null=True, blank=True)
    category = models.CharField(max_length=16, choices=Category.choices, default=Category.OTHER)
    location = models.CharField(max_length=255, blank=True, help_text="Where they live/stay")
    needs = models.TextField(blank=True, help_text="Mobility, medical or other needs")


class Pet(models.Model):
    household = models.ForeignKey(Household, on_delete=models.CASCADE, related_name="pets")
    name = models.CharField(max_length=120)
    species = models.CharField(max_length=64, blank=True, help_text="e.g. dog, cat, bird")
    breed = models.CharField(max_length=64, blank=True)
    count = models.PositiveSmallIntegerField(default=1, help_text="Number of animals this entry covers")
    special_needs = models.TextField(blank=True, help_text="Medication, diet, behaviour")
    needs_carrier = models.BooleanField(default=False, help_text="Needs a carrier/crate to travel")
    vet_name = models.CharField(max_length=120, blank=True)
    vet_phone = models.CharField(max_length=32, blank=True)


class SafetyPlan(models.Model):
    household = models.OneToOneField(Household, on_delete=models.CASCADE, related_name="safety_plan")
    # Field groups follow the Government of Canada "Make an emergency plan" form (steps 1-8)
    plan_title = models.CharField(max_length=120, blank=True)
    # 1. Escape routes
    safe_exits = models.TextField(blank=True)
    evacuation_routes = models.TextField(blank=True)
    alternate_routes = models.TextField(blank=True)
    # 2. Meeting places
    muster_point = models.CharField(max_length=255, blank=True)
    alternate_muster_point = models.CharField(max_length=255, blank=True)
    # 3. Children
    child_pickup_name = models.CharField(max_length=120, blank=True)
    child_pickup_phone = models.CharField(max_length=32, blank=True)
    child_pickup2_name = models.CharField(max_length=120, blank=True)
    child_pickup2_phone = models.CharField(max_length=32, blank=True)
    school_pickup_instructions = models.TextField(blank=True)
    # 4. Health
    health_info = models.TextField(blank=True)
    medications = models.TextField(blank=True)
    emergency_kit_location = models.CharField(max_length=255, blank=True)
    insurance_info = models.TextField(blank=True)
    family_doctor = models.CharField(max_length=120, blank=True)
    # 5. Pets
    pet_plan = models.TextField(blank=True)
    # 6. Regional risks
    regional_risks = models.TextField(blank=True)
    # 7. Contacts
    local_emergency_numbers = models.TextField(blank=True)
    nearby_contact_name = models.CharField(max_length=120, blank=True)
    nearby_contact_phone = models.CharField(max_length=32, blank=True)
    out_of_town_contact_name = models.CharField(max_length=120, blank=True)
    out_of_town_contact_phone = models.CharField(max_length=32, blank=True)
    # 8. Safe home
    fire_extinguisher_location = models.CharField(max_length=255, blank=True)
    water_valve_location = models.CharField(max_length=255, blank=True)
    water_shutoff_instructions = models.TextField(blank=True)
    electrical_panel_location = models.CharField(max_length=255, blank=True)
    gas_valve_location = models.CharField(max_length=255, blank=True)
    gas_shutoff_instructions = models.TextField(blank=True)
    utility_equipment = models.TextField(blank=True)
    utility_phone_numbers = models.TextField(blank=True)
    floor_drain_location = models.CharField(max_length=255, blank=True)
    go_bag_ready = models.BooleanField(default=False)
    notes = models.TextField(blank=True)


class Vehicle(models.Model):
    class Status(models.TextChoices):
        HAVE = "have", "Have"
        WILL_TAKE = "will_take", "Will take"

    household = models.ForeignKey(Household, on_delete=models.CASCADE, related_name="vehicles")
    description = models.CharField(max_length=120, help_text="e.g. Blue Ford F-150")
    license_plate = models.CharField(max_length=20, blank=True)
    capacity = models.PositiveSmallIntegerField(default=1)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.HAVE)


class EvacuationNotice(models.Model):
    """An alert an admin issues; while is_active, residents' apps enter the evacuation stage."""

    title = models.CharField(max_length=160)
    reason = models.TextField(blank=True, default="", help_text="Why residents are being evacuated.")
    message = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    # Optional targeting: when households is empty the notice goes to everyone (the original behaviour).
    area_polygon = models.JSONField(null=True, blank=True, help_text="[[lat, lng], ...] drawn by the incident commander")
    households = models.ManyToManyField(Household, blank=True, related_name="targeted_notices")
    created_at = models.DateTimeField(auto_now_add=True)
    ended_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.title} ({'active' if self.is_active else 'ended'})"


class SmsMessage(models.Model):
    """SMS recorded for the demo. Residents are never texted; at most one real text goes to the operator's own demo phone."""

    body = models.TextField()
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    area_polygon = models.JSONField(null=True, blank=True)
    skipped_no_phone = models.PositiveIntegerField(default=0)
    # "mock" = recorded only; "sent"/"failed" = one real text to the operator's demo phone was attempted.
    delivery_status = models.CharField(max_length=10, default="mock")
    delivery_detail = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class SmsRecipient(models.Model):
    message = models.ForeignKey(SmsMessage, on_delete=models.CASCADE, related_name="recipients")
    household = models.ForeignKey(Household, null=True, on_delete=models.SET_NULL, related_name="+")
    name = models.CharField(max_length=120, blank=True)
    phone = models.CharField(max_length=32)


class AccountedForMixin(models.Model):
    """Who the resident ticked as accounted for. `family_roster` is every name offered at submit time."""

    family_roster = models.JSONField(default=list, blank=True)
    family_accounted = models.JSONField(default=list, blank=True)

    class Meta:
        abstract = True

    @property
    def not_accounted(self):
        remaining = list(self.family_accounted)
        missing = []
        for name in self.family_roster:
            if name in remaining:
                remaining.remove(name)
            else:
                missing.append(name)
        return missing

    @property
    def accounted_summary(self):
        total = len(self.family_roster)
        return f"{total - len(self.not_accounted)} of {total} accounted" if total else ""


class DeviceCheckIn(AccountedForMixin):
    """Latest check-in answers from a device (its anonymous household), saved even when no notice is active."""

    household = models.OneToOneField(Household, on_delete=models.CASCADE, related_name="device_checkin")
    needs_emergency_services = models.BooleanField()
    mock_911_at = models.DateTimeField(null=True, blank=True, help_text="When the on-screen MOCK 911 call ran. Nobody is actually called.")
    has_food = models.BooleanField(default=False)
    has_water = models.BooleanField(default=False)
    needs_medical = models.BooleanField(default=False)
    has_transportation = models.BooleanField(default=True)
    # null = not answered (rows saved before this question existed)
    using_evacuation_route = models.BooleanField(null=True, blank=True, default=None)
    updated_at = models.DateTimeField(auto_now=True)

    @property
    def needs_attention(self):
        return self.needs_emergency_services or self.needs_medical or (not self.has_transportation)


class SharedLocation(models.Model):
    """A location the resident explicitly chose to share with local governments. Saved only after confirmation."""

    household = models.OneToOneField(Household, on_delete=models.CASCADE, related_name="shared_location")
    latitude = models.FloatField(validators=[MinValueValidator(-90), MaxValueValidator(90)])
    longitude = models.FloatField(validators=[MinValueValidator(-180), MaxValueValidator(180)])
    accuracy_m = models.FloatField(null=True, blank=True)
    consent = models.BooleanField(default=True)
    captured_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)


class EvacuationResponse(AccountedForMixin):
    """A household's status check-in for one notice (the in-evacuation form)."""

    notice = models.ForeignKey(EvacuationNotice, on_delete=models.CASCADE, related_name="responses")
    household = models.ForeignKey(Household, on_delete=models.CASCADE, related_name="evacuation_responses")
    needs_emergency_services = models.BooleanField()
    mock_911_at = models.DateTimeField(null=True, blank=True, help_text="When the on-screen MOCK 911 call ran. Nobody is actually called.")
    has_food = models.BooleanField(default=False)
    has_water = models.BooleanField(default=False)
    needs_medical = models.BooleanField(default=False)
    has_transportation = models.BooleanField(default=True)
    # null = not answered (rows saved before this question existed)
    using_evacuation_route = models.BooleanField(null=True, blank=True, default=None)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta(AccountedForMixin.Meta):
        abstract = False
        constraints = [
            models.UniqueConstraint(fields=["notice", "household"], name="one_response_per_notice")
        ]

    @property
    def needs_attention(self):
        return self.needs_emergency_services or self.needs_medical or (not self.has_transportation)
