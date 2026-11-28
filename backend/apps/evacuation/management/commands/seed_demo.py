import uuid

from django.core.management.base import BaseCommand

from apps.evacuation.models import Dependent, Household, HouseholdMember, Pet, SafetyPlan, Vehicle

# Fixed so the demo plan can be opened in a browser; never seed this in production.
DEMO_TOKEN = uuid.UUID("00000000-0000-4000-8000-00000000d3a0")

PLAN = {
    "plan_title": "Rivera family emergency plan",
    "safe_exits": "Kitchen back door or living-room window; upstairs bedrooms use the fold-down ladder.",
    "evacuation_routes": "Maple St north to Highway 16, then west to Riverside Arena.",
    "alternate_routes": "Oak Ave east to Range Road 12 if Maple St is blocked.",
    "muster_point": "Mailboxes at the corner of Maple St and 4th Ave",
    "alternate_muster_point": "Riverside Arena parking lot, 200 Arena Rd",
    "child_pickup_name": "Carlos Rivera",
    "child_pickup_phone": "780-555-0142",
    "child_pickup2_name": "Ana Torres",
    "child_pickup2_phone": "780-555-0177",
    "school_pickup_instructions": "Wait at the front office of Maple Elementary; staff have both names on file.",
    "health_info": "Mateo: peanut allergy (EpiPen). Abuela Rosa: type 2 diabetes, uses a walker.",
    "medications": "EpiPen x2, insulin (fridge door), metformin. Two-week spare supply in the go-bag.",
    "family_doctor": "Dr. Singh, 780-555-0111",
    "insurance_info": "Northern Mutual, policy HM-204518, 1-800-555-0199",
    "emergency_kit_location": "Front hall closet, blue bin",
    "pet_plan": "Biscuit rides in the carrier in the van. Backup: Ana's house, or Pawsome Boarding (780-555-0133).",
    "regional_risks": "Wildfire in dry summers; spring river flooding on the low side of Maple St.",
    "local_emergency_numbers": "911; non-emergency police 780-555-0100; county emergency line 780-555-0123",
    "nearby_contact_name": "Ana Torres (neighbour)",
    "nearby_contact_phone": "780-555-0177",
    "out_of_town_contact_name": "Lucia Rivera (sister, Calgary)",
    "out_of_town_contact_phone": "403-555-0166",
    "fire_extinguisher_location": "Under the kitchen sink and in the garage",
    "water_valve_location": "Basement, north wall by the water heater",
    "water_shutoff_instructions": "Turn the red handle clockwise until it stops.",
    "electrical_panel_location": "Garage, left of the door",
    "gas_valve_location": "Outside, east wall next to the meter",
    "gas_shutoff_instructions": "Quarter turn with the wrench hanging beside the meter. Only reopen via the utility.",
    "utility_equipment": "Furnace and gas stove; propane BBQ stored in the shed.",
    "utility_phone_numbers": "Gas 1-800-555-0150, Power 1-800-555-0160",
    "floor_drain_location": "Basement laundry room, near the sump pump",
    "go_bag_ready": True,
    "notes": "Keep spare keys, documents and chargers in the go-bag.",
}


class Command(BaseCommand):
    help = "Create (or reset) a fully filled-in demo household. Idempotent."

    def handle(self, *args, **options):
        Household.objects.filter(access_token=DEMO_TOKEN).delete()
        h = Household.objects.create(
            access_token=DEMO_TOKEN, contact_name="Maria Rivera", phone="780-555-0101",
            alternate_phone="780-555-0102", email="maria.rivera@example.com",
            street_address="14 Maple Street", city="Fort McMurray", state="AB",
            postal_code="T9H 1A1", survey_completed=True,
        )
        HouseholdMember.objects.bulk_create([
            HouseholdMember(household=h, name="Maria Rivera", age=41, relationship="Self", phone="780-555-0101", email="maria.rivera@example.com"),
            HouseholdMember(household=h, name="Diego Rivera", age=43, relationship="Spouse", phone="780-555-0103"),
            HouseholdMember(household=h, name="Mateo Rivera", age=9, relationship="Child"),
        ])
        Dependent.objects.bulk_create([
            Dependent(household=h, name="Rosa Rivera", age=78, category="elderly", location="Lives in the basement suite", needs="Walker, insulin"),
            Dependent(household=h, name="Sofia Rivera", age=4, category="child", location="At home"),
        ])
        Pet.objects.create(household=h, name="Biscuit", species="dog", breed="Beagle", count=1,
                           special_needs="Daily joint medication", needs_carrier=True,
                           vet_name="Northside Vet", vet_phone="780-555-0120")
        Vehicle.objects.bulk_create([
            Vehicle(household=h, description="Grey Honda Odyssey", license_plate="ABC 123", capacity=7, status="will_take"),
            Vehicle(household=h, description="Red Toyota Tacoma", license_plate="XYZ 789", capacity=4, status="have"),
        ])
        SafetyPlan.objects.create(household=h, **PLAN)
        self.stdout.write(self.style.SUCCESS(f"Demo household ready. Token: {DEMO_TOKEN}"))
