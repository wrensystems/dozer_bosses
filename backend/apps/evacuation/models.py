import uuid

from django.conf import settings
from django.db import models


class Household(models.Model):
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


class SafetyPlan(models.Model):
    household = models.OneToOneField(Household, on_delete=models.CASCADE, related_name="safety_plan")
    muster_point = models.CharField(max_length=255, blank=True)
    evacuation_routes = models.TextField(blank=True)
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
