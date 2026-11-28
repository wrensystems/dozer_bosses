// Structure and guidance paraphrased from the Government of Canada
// "Make an emergency plan" form (8 steps). Field keys match backend SafetyPlan.
export const PLAN_SOURCE = {
  label: "Government of Canada: Make an emergency plan",
  url: "https://www.canada.ca/en/services/policing/emergencies/preparedness/get-prepared/make-plan/emergency-plan-form.html",
};

const t = (key, label, help) => ({ key, label, help, kind: "text" });
const area = (key, label, help) => ({ key, label, help, kind: "textarea" });
const phone = (key, label) => ({ key, label, kind: "tel" });

export const SAFETY_SECTIONS = [
  {
    title: "Escape routes",
    intro:
      "Plan a way out of every room, ideally two per room. Apartment residents should not count on elevators. Also pick a route out of your neighbourhood in case you are ordered to evacuate.",
    fields: [
      area("safe_exits", "Exits from each room", "Two options per room where possible."),
      area("evacuation_routes", "Escape route from your neighbourhood"),
      area("alternate_routes", "Alternate route", "Use this if your first route is blocked."),
    ],
  },
  {
    title: "Meeting places",
    intro:
      "Choose where everyone gathers. Tip: pick a spot on your side of the street so nobody crosses traffic or emergency vehicles.",
    fields: [
      t("muster_point", "Meeting place near your home"),
      t("alternate_muster_point", "Meeting place outside your neighbourhood", "For when you cannot return home."),
    ],
  },
  {
    title: "Plan for children",
    intro:
      "If an emergency happens during school hours, someone else may need to pick up your children. Make sure the school or daycare has current contacts for you and for authorized adults.",
    fields: [
      t("child_pickup_name", "Designated person 1"),
      phone("child_pickup_phone", "Phone"),
      t("child_pickup2_name", "Designated person 2"),
      phone("child_pickup2_phone", "Phone"),
      area("school_pickup_instructions", "School pick-up instructions", "For example, where to meet."),
    ],
  },
  {
    title: "Special health needs",
    intro:
      "Build a support network of friends, relatives, health-care providers and neighbours who understand your needs. Include household members' needs, and keep copies in your emergency kit.",
    fields: [
      area("health_info", "Health information", "Conditions, allergies, surgeries, vaccinations, emergency contacts."),
      area("medications", "Medications and medical equipment", "Consider a spare two-week supply if your doctor agrees."),
      t("family_doctor", "Family doctor and phone"),
      area("insurance_info", "Insurance company/agent and phone"),
      t("emergency_kit_location", "Where is your emergency kit?"),
    ],
  },
  {
    title: "Plan for pets",
    intro:
      "The best protection is taking pets with you. Pets are not allowed in some shelters and hotels, so line up a relative, friend, or pet-friendly hotel/boarding facility ahead of time.",
    fields: [area("pet_plan", "Where will your pet stay during an emergency?")],
  },
  {
    title: "Risks in your region",
    intro:
      "Write instructions for the hazards most likely where you live, such as wildfire, flood, earthquake or power failure.",
    fields: [area("regional_risks", "Instructions for likely risks")],
  },
  {
    title: "Emergency contacts",
    intro:
      "Family may not be together when disaster strikes. Plan how to reach each other (texts and email use less bandwidth than calls). Choose an out-of-town contact everyone can check in with.",
    fields: [
      area("local_emergency_numbers", "Local emergency numbers", "Fire, police, ambulance, other."),
      t("nearby_contact_name", "Friend/neighbour to check on"),
      phone("nearby_contact_phone", "Phone"),
      t("out_of_town_contact_name", "Out-of-town contact"),
      phone("out_of_town_contact_phone", "Phone"),
    ],
  },
  {
    title: "Safe home instructions",
    intro:
      "Make sure you have a working smoke detector and fire extinguisher, and write down where shut-offs are so everyone at home can find them. Keep the floor drain clear in case of flooding.",
    fields: [
      t("fire_extinguisher_location", "Fire extinguisher location"),
      t("water_valve_location", "Water valve location"),
      area("water_shutoff_instructions", "Water shut-off instructions"),
      t("electrical_panel_location", "Electrical box location"),
      t("gas_valve_location", "Heating source (gas valve, propane, oil) location"),
      area("gas_shutoff_instructions", "Heating shut-off instructions"),
      area("utility_equipment", "Other utility equipment", "For example, solar panels or a sump pump, with location and shut-off."),
      area("utility_phone_numbers", "Utility phone numbers"),
      t("floor_drain_location", "Floor drain location"),
      { key: "go_bag_ready", label: "Our go-bag / emergency kit is packed", kind: "checkbox" },
    ],
  },
];
