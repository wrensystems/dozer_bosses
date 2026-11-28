from django.contrib import admin

from .models import Dependent, Household, HouseholdMember, SafetyPlan, Vehicle


class MemberInline(admin.TabularInline):
    model = HouseholdMember
    extra = 0


class DependentInline(admin.TabularInline):
    model = Dependent
    extra = 0


class VehicleInline(admin.TabularInline):
    model = Vehicle
    extra = 0


class SafetyPlanInline(admin.StackedInline):
    model = SafetyPlan


@admin.register(Household)
class HouseholdAdmin(admin.ModelAdmin):
    list_display = ("owner", "contact_name", "street_address", "city", "survey_completed")
    list_filter = ("survey_completed", "city")
    search_fields = ("owner__username", "contact_name", "street_address")
    inlines = [MemberInline, DependentInline, VehicleInline, SafetyPlanInline]
