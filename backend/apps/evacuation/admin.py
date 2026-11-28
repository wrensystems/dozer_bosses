from django.contrib import admin

from .models import (
    Dependent,
    DeviceCheckIn,
    EvacuationNotice,
    EvacuationResponse,
    Household,
    HouseholdMember,
    Pet,
    SafetyPlan,
    SharedLocation,
    SmsMessage,
    Vehicle,
)


class MemberInline(admin.TabularInline):
    model = HouseholdMember
    extra = 0


class DependentInline(admin.TabularInline):
    model = Dependent
    extra = 0


class PetInline(admin.TabularInline):
    model = Pet
    extra = 0


class VehicleInline(admin.TabularInline):
    model = Vehicle
    extra = 0


class SafetyPlanInline(admin.StackedInline):
    model = SafetyPlan


@admin.register(Household)
class HouseholdAdmin(admin.ModelAdmin):
    list_display = ("id", "contact_name", "street_address", "city", "latitude", "longitude", "survey_completed")
    list_filter = ("survey_completed", "city")
    search_fields = ("contact_name", "street_address")
    inlines = [MemberInline, DependentInline, VehicleInline, PetInline, SafetyPlanInline]


class ResponseInline(admin.TabularInline):
    model = EvacuationResponse
    extra = 0


@admin.register(EvacuationNotice)
class EvacuationNoticeAdmin(admin.ModelAdmin):
    list_display = ("id", "title", "is_active", "created_at", "ended_at")
    list_filter = ("is_active",)
    inlines = [ResponseInline]


@admin.register(SharedLocation)
class SharedLocationAdmin(admin.ModelAdmin):
    list_display = ("household", "latitude", "longitude", "accuracy_m", "captured_at")


@admin.register(DeviceCheckIn)
class DeviceCheckInAdmin(admin.ModelAdmin):
    list_display = ("household", "needs_emergency_services", "mock_911_at", "needs_medical", "has_transportation", "using_evacuation_route", "updated_at")


@admin.register(SmsMessage)
class SmsMessageAdmin(admin.ModelAdmin):
    list_display = ("id", "created_at", "sender", "skipped_no_phone")
