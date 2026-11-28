import { aidApi as api, ensureAidHousehold, inDemo, demoMap } from "./scenario.js";
import { formatAidSelection } from "../../utils/aidSelection.js";

export function aidMapHref(kind, record) {
  const { latitude, longitude } = record.location ?? {};
  if (record.is_demonstration !== false || record.status !== "submitted"
      || !Number.isFinite(latitude) || Math.abs(latitude) > 90
      || !Number.isFinite(longitude) || Math.abs(longitude) > 180) return null;
  if (kind === "request" && record.remaining_categories?.length === 0) return null;
  if (kind === "offer" && (record.aid_request !== null
      || !["available_now", "by_arrangement"].includes(record.availability)
      || (record.capacity != null && (!Number.isSafeInteger(record.capacity) || record.capacity <= 0)))) return null;
  const aid = formatAidSelection(kind, record.id);
  return aid && (inDemo() ? `${demoMap}&aid=${aid}` : `/map/?aid=${aid}`);
}

export async function listRequests(historical) {
  const records = await api(`/requests/?is_demonstration=${historical}`);
  if (!Array.isArray(records)) throw new Error("Unexpected request list");
  const status = historical ? "historical_demonstration" : "submitted";
  return records.filter((record) => record.is_demonstration === historical && record.status === status);
}

export async function listCurrentOffers() {
  const records = await api("/offers/?is_demonstration=false");
  if (!Array.isArray(records)) throw new Error("Unexpected offer list");
  return records.filter((record) => record.is_demonstration === false && record.status === "submitted");
}

export async function submitAid(kind, body) {
  // The evacuation check-in uses the same first-write household registration.
  await ensureAidHousehold();
  const isRequest = kind === "request";
  const record = await api(isRequest ? "/requests/" : "/offers/", { method: "POST", body });
  if (!Number.isSafeInteger(record?.id) || record.id < 1 || record.status !== "submitted"
      || record.is_demonstration !== false || record.primary_aid_type !== body.primary_aid_type
      || (!isRequest && record.aid_request !== body.aid_request)) {
    throw new Error("Unconfirmed submission");
  }
  return record;
}

export function priorityLabel(request) {
  if (request.is_demonstration) return request.priority;
  if (request.priority_source === "staff") return `${inDemo() ? "Exercise-reviewed" : "Staff-reviewed"} priority · ${request.priority}`;
  if (request.priority_source === "automatic") return `Provisional priority · ${request.priority}`;
  return `Priority · ${request.priority} (review history unknown)`;
}

export const emergencyMessage = "If anyone is in immediate danger, call 911 now. This board does not contact emergency services.";

export function needsEmergencyGuidance(request) {
  return request?.is_demonstration === false && request.classification?.emergency_guidance === true;
}

// Reuse matching historical codes. The API accepts separate codes for more specific needs.
export const submissionCategories = [
  ["food", "Food"], ["water", "Water"], ["bathroom_access", "Bathroom access"],
  ["internet_access", "Internet access"], ["accommodation", "Shelter"], ["gas", "Gas"],
  ["transportation", "Transportation"], ["medication", "Medication"], ["other", "Other"],
];

const categoryNames = {
  accommodation: "Shelter & accommodation",
  animal_care: "Animal care",
  chronic_care_medication: "Chronic care & medication",
  emotional_social_support: "Emotional & social support",
  financial_donation: "Financial donations",
  food_water: "Food & water",
  in_kind_donation: "In-kind donations",
  information_navigation: "Information & guidance",
  medical_health: "Medical & health",
  supplies_goods: "Supplies & goods",
  volunteer_labour: "Volunteer help",
};

export function categoryName(code) {
  if (Object.hasOwn(categoryNames, code)) return categoryNames[code];
  return (code.charAt(0).toUpperCase() + code.slice(1)).replaceAll("_", " ");
}

export function requestCategories(request) {
  const detected = request.is_demonstration ? [] : request.classification?.inferred_aid_types || [];
  return [...new Set([request.primary_aid_type, ...(request.aid_types || []), ...detected])];
}

const eventNames = {
  ab_2023_spring: "Alberta spring wildfires, 2023",
  ab_2024_fortmcmurray: "Fort McMurray, 2024",
  ab_2024_jasper: "Jasper, 2024",
  ab_2025_north: "Northern Alberta, 2025",
  bc_2021_lytton: "Lytton, 2021",
  bc_2023_okanagan_shuswap: "Okanagan–Shuswap, 2023",
  bc_2026_summerland: "Summerland, 2026",
  sk_2025_north: "Northern Saskatchewan, 2025",
};

export function sourceName(request) {
  if (inDemo() && request.replay_source) return "Jasper 2024 · simulated replay";
  if (!request.is_demonstration) return inDemo() ? "Simulated household submission" : "Household submission";
  const event = request.source?.event_id;
  if (Object.hasOwn(eventNames, event)) return eventNames[event];
  return event ? event.replaceAll("_", " ") : "Wildfire mutual aid dataset";
}

// Use only the API's public location. The source event describes provenance, not a household location.
export function locationLabel(location) {
  if (!location || !Number.isFinite(location.latitude) || !Number.isFinite(location.longitude)) {
    return "Location unavailable";
  }
  if (location.community) return `${location.community} area`;
  const { latitude, longitude } = location;
  return `Approx. ${Math.abs(latitude).toFixed(1)}° ${latitude < 0 ? "S" : "N"}, ${Math.abs(longitude).toFixed(1)}° ${longitude < 0 ? "W" : "E"}`;
}

const submittedAt = new Intl.DateTimeFormat("en-CA", { dateStyle: "medium", timeStyle: "short" });

export function timestampLabel(request) {
  if (request.is_demonstration) {
    const week = request.source?.date_week?.match(/^(\d{4})-W(\d{2})$/);
    return week ? `Week ${Number(week[2])}, ${week[1]}` : "Week unavailable";
  }
  const date = request.created_at && new Date(request.created_at);
  return date && Number.isFinite(date.getTime()) ? submittedAt.format(date) : "Time unavailable";
}
