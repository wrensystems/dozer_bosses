import { formatAidSelection } from "../../utils/aidSelection.js";
import { categoryName, priorityLabel } from "../../pages/mutual-aid/requests.js";
import { availabilityLabels, providerLabels } from "../../pages/mutual-aid/OfferSummary.jsx";

export const CURRENT_AID = "current-aid";
export const REQUEST_PRIORITIES = ["high", "medium", "low", "unclassified"];
const MERCATOR_LATITUDE_LIMIT = 85.0511287798;

export function prepareCurrentAid(data) {
  if (data?.type !== "FeatureCollection" || !Array.isArray(data.features))
    throw Error("Invalid current assistance collection");
  const seen = new Set();
  return data.features.map((feature) => {
    const {
      kind, id, provider_type, provider_name, aid_types, priority, priority_source, availability,
    } = feature?.properties || {};
    const key = formatAidSelection(kind, id);
    const coords = feature?.geometry?.coordinates;
    if (
      !key || feature?.id !== key || feature?.type !== "Feature" || seen.has(key) ||
      feature.geometry?.type !== "Point" || !Array.isArray(coords) || coords.length !== 2 ||
      !coords.every((c) => Number.isFinite(c) && Math.round(c * 10) === c * 10) ||
      Math.abs(coords[0]) > 180 || Math.abs(coords[1]) > 90 ||
      !Array.isArray(aid_types) || !aid_types.length ||
      !aid_types.every((type) => typeof type === "string" && type.trim()) ||
      !REQUEST_PRIORITIES.includes(priority) ||
      typeof provider_type !== "string" ||
      !Object.hasOwn(providerLabels, provider_type) ||
      typeof provider_name !== "string" ||
      (kind === "request"
        ? provider_type !== "individual" ||
          !["staff", "automatic", "legacy"].includes(priority_source) ||
          availability !== null
        : priority_source !== null || !["available_now", "by_arrangement"].includes(availability))
    ) throw Error("Invalid current assistance feature");
    seen.add(key);
    return {
      type: "Feature",
      id: key,
      geometry: { type: "Point", coordinates: coords },
      properties: {
        kind, id, provider_type, aid_types, priority, priority_source, availability,
        provider_name: provider_type === "individual" ? "" : provider_name,
        community: typeof feature.properties.community === "string" ? feature.properties.community : "",
        ...(typeof feature.properties.contact_phone === "string" && /^[+\d\s().-]{5,30}$/.test(feature.properties.contact_phone)
          ? {
            contact_phone: feature.properties.contact_phone,
            contact_name: typeof feature.properties.contact_name === "string" ? feature.properties.contact_name.slice(0, 120) : "",
          }
          : {}),
      },
    };
  });
}

export function aidKindLabel(p) {
  return `Assistance ${p.kind} #${p.id}`;
}

export function aidMarkerLabel(p) {
  return [
    aidKindLabel(p),
    p.provider_name || providerLabels[p.provider_type],
    p.aid_types.map(categoryName).join(", "),
    availabilityLabels[p.availability],
    aidPriorityLabel(p),
  ].filter(Boolean).join(" · ");
}

export function aidPriorityLabel(p) {
  return p.kind === "request" || p.priority !== "unclassified" ? priorityLabel(p) : null;
}

export function aidMarkerTone(p) {
  return p.kind === "offer" && p.priority === "unclassified" ? "offer" : p.priority;
}

export function canLocateAid(feature) {
  return Math.abs(feature.geometry.coordinates[1]) <= MERCATOR_LATITUDE_LIMIT;
}
