import { SAFETY_SECTIONS } from "./safetyPlanSections.js";

const filled = (v) => (typeof v === "string" ? v.trim() !== "" : Boolean(v));
const row = (label, value) => ({ label, value });
const named = (items = []) => items.filter((i) => filled(i.name) || filled(i.description));

// Field-level validation shared by the form and the review page. "" = fine / empty.
export function validateValue(type, value) {
  const v = String(value ?? "").trim();
  if (!v) return "";
  if (type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return "Enter a valid email address.";
  if (type === "tel" && v.replace(/\D/g, "").length < 7) return "Enter a valid phone number.";
  if (type === "number" && (Number.isNaN(Number(v)) || Number(v) < 0)) return "Enter a valid number.";
  return "";
}

export const petLine = (p) =>
  [p.name, p.species, p.breed, p.count > 1 && `x${p.count}`, p.special_needs, p.needs_carrier && "needs carrier",
    p.vet_name && `vet ${p.vet_name}`, p.vet_phone].filter(filled).join(", ");

const BASE = [
  {
    id: "contact", title: "Contact", required: true,
    isComplete: (d) => filled(d.contact_name) && filled(d.phone),
    hasContent: (d) => ["contact_name", "phone", "alternate_phone", "email"].some((k) => filled(d[k])),
    rows: (d) => [row("Name", d.contact_name), row("Phone", d.phone), row("Alternate phone", d.alternate_phone), row("Email", d.email)],
  },
  {
    id: "members", title: "Residents", required: true,
    isComplete: (d) => named(d.members).length > 0,
    hasContent: (d) => named(d.members).length > 0,
    rows: (d) => named(d.members).map((m, i) =>
      row(`Resident ${i + 1}`, [m.name, m.age && `age ${m.age}`, m.relationship, m.phone, m.email].filter(filled).join(", "))),
  },
  {
    id: "address", title: "Home address", required: true,
    isComplete: (d) => filled(d.street_address) && filled(d.city),
    hasContent: (d) => ["street_address", "city", "state", "postal_code"].some((k) => filled(d[k])),
    rows: (d) => [row("Address", [d.street_address, d.city, d.state, d.postal_code].filter(filled).join(", "))],
  },
  {
    id: "dependents", title: "Other family & pets", required: false,
    isComplete: () => true,
    hasContent: (d) => named(d.dependents).length > 0 || named(d.pets).length > 0,
    rows: (d) => named(d.dependents).map((p, i) =>
      row(`Person ${i + 1}`, [p.name, p.age && `age ${p.age}`, p.category, p.location, p.needs].filter(filled).join(", ")))
      .concat(named(d.pets).map((p, i) => row(`Pet ${i + 1}`, petLine(p)))),
  },
  {
    id: "vehicles", title: "Vehicles", required: false,
    isComplete: () => true,
    hasContent: (d) => named(d.vehicles).length > 0,
    rows: (d) => named(d.vehicles).map((v, i) =>
      row(`Vehicle ${i + 1}`, [v.description, v.license_plate, v.capacity && `${v.capacity} seats`, v.status].filter(filled).join(", "))),
  },
];

const planSteps = SAFETY_SECTIONS.map((section) => ({
  id: `plan-${section.title}`, title: section.title, group: "Safety plan", required: false,
  isComplete: () => true,
  hasContent: (d) => section.fields.some((f) => filled(d.safety_plan?.[f.key])),
  rows: (d) => section.fields
    .filter((f) => filled(d.safety_plan?.[f.key]))
    .map((f) => row(f.label, f.kind === "checkbox" ? "Yes" : d.safety_plan[f.key])),
}));

export const STEPS = [...BASE, ...planSteps];
export const BASE_STEP_COUNT = BASE.length;

// The safety plan counts as filled out once some of it is saved and the resident reached the last step (or finished).
export const safetyPlanFilled = (data, reached) =>
  STEPS.slice(BASE.length).some((s) => s.hasContent(data)) && (Boolean(data.survey_completed) || reached >= STEPS.length - 1);

// done = finished; "todo" = required and missing; "skipped" = optional, passed with nothing entered; "empty" = optional, not reached.
// Only steps that actually hold data get a check mark.
export function stepStatus(i, data, reached) {
  const s = STEPS[i];
  if (s.required) return s.isComplete(data) ? "done" : "todo";
  if (s.hasContent(data)) return "done";
  return reached > i ? "skipped" : "empty";
}
