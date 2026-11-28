import { distanceKm, prepareFeatures } from "../province/data.js";
import { CURRENT_AID } from "./currentAid.js";

export const ASSISTANCE_CATEGORIES = {
  shelter: "Shelter and accommodation",
  food: "Food and water",
  supplies: "Essential supplies",
  transport: "Transportation and accessible transportation",
  medical: "Medical and prescription assistance",
  mobility: "Mobility and disability support",
  pets: "Animal care",
  financial: "Financial assistance",
  volunteers: "Volunteers",
  information: "Information and navigation",
  childcare: "Childcare",
};
export const MAP_FILTERS = {
  wildfires: "Wildfires",
  alerts: "Emergency alerts",
  [CURRENT_AID]: "Current assistance",
  infrastructure: "Hospital reference",
};
export const INITIAL_FILTERS = ["wildfires", "alerts", CURRENT_AID];
export const FEED_LABELS = {
  wildfires: "Reported wildfires",
  perimeters: "Fire perimeters",
  alerts: "Emergency alerts",
  orders: "Evacuation orders",
};

export function fold(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function prepareHospitals(collection) {
  const features = prepareFeatures(collection);
  for (const { geometry, properties: p } of features) {
    if (
      geometry.type !== "Point" ||
      p.designation !== "public-infrastructure" ||
      p.category !== "medical" ||
      p.sourceClass !== "Hospital"
    ) {
      throw Error("Unexpected hospital reference record");
    }
  }
  return features;
}

export function findHospitals(features, query, origin) {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  const matches = [];
  for (const feature of features) {
    const p = feature.properties;
    const text = fold(
      [p.name, p.community, p.address, p.subtype].filter(Boolean).join(" "),
    );
    if (!terms.every((term) => text.includes(term))) continue;
    const km = origin ? distanceKm(origin, feature.geometry.coordinates) : null;
    matches.push({ feature, km });
  }
  return matches.sort(
    (a, b) =>
      (origin ? a.km - b.km : 0) ||
      a.feature.properties.name.localeCompare(b.feature.properties.name),
  );
}

const NOT_CONNECTED = Object.freeze({
  state: "unavailable",
  features: [],
  retrievedAt: null,
});

export function confirmedLocations(snapshot, time = Date.now()) {
  if (!snapshot || !["fresh", "cached", "stale"].includes(snapshot.state))
    return NOT_CONNECTED;
  const retrieved = Date.parse(snapshot.retrieved_at);
  const age = time - retrieved;
  if (
    !Number.isFinite(age) ||
    age < 0 ||
    age >= 6 * 3600000 ||
    !snapshot.source ||
    !/^https:\/\//.test(snapshot.source_url || "") ||
    snapshot.count !== snapshot.features?.length
  )
    return NOT_CONNECTED;
  try {
    const approved = [];
    for (const feature of prepareFeatures(snapshot)) {
      const p = feature.properties;
      if (
        p.designation !== "confirmed-emergency" ||
        p.simulated === true ||
        feature.geometry.type !== "Point" ||
        !Object.hasOwn(ASSISTANCE_CATEGORIES, p.category) ||
        !(Date.parse(p.verifiedAt) <= time) ||
        (p.expiresAt != null && !(Date.parse(p.expiresAt) > time))
      )
        continue;
      approved.push({
        type: "Feature",
        id: feature.id,
        geometry: feature.geometry,
        bbox: feature.bbox,
        properties: {
          name: p.name,
          category: p.category,
          subtype: p.subtype,
          designation: "confirmed-emergency",
          community: p.community,
          availability: p.availability || "Unknown",
          verifiedAt: p.verifiedAt,
          expiresAt: p.expiresAt,
          source: snapshot.source,
          sourceUrl: snapshot.source_url,
        },
      });
    }
    return {
      state: age > 10 * 60000 ? "stale" : snapshot.state,
      features: approved,
      retrievedAt: snapshot.retrieved_at,
      source: snapshot.source,
      sourceUrl: snapshot.source_url,
    };
  } catch {
    return NOT_CONNECTED;
  }
}

// Boundary for an eventual publisher-owned, already anonymized public feed.
// No caller in the emergency screen until the publisher contract is agreed.
export function readPublishedAssistance(collection, now = Date.now()) {
  return prepareFeatures(collection).flatMap(
    ({ id, geometry, properties: p }) => {
      if (
        geometry.type !== "Point" ||
        p.published !== true ||
        p.simulated !== false ||
        !["community-centroid", "public-meeting-area", "coarse-grid"].includes(
          p.approximationMethod,
        ) ||
        !Number.isFinite(p.approximationRadiusM) ||
        p.approximationRadiusM <= 0 ||
        !Object.hasOwn(ASSISTANCE_CATEGORIES, p.category) ||
        !["offer", "request", "business", "availability", "support"].includes(
          p.kind,
        ) ||
        typeof p.availability !== "string" ||
        typeof p.verificationStatus !== "string" ||
        !(Date.parse(p.updatedAt) <= now && Date.parse(p.expiresAt) > now)
      )
        return [];
      const {
        name,
        category,
        kind,
        availability,
        verificationStatus,
        updatedAt,
        expiresAt,
        approximationMethod,
        approximationRadiusM,
      } = p;
      return [
        {
          type: "Feature",
          id,
          geometry: {
            type: "Point",
            coordinates: geometry.coordinates.slice(0, 2),
          },
          properties: {
            name,
            category,
            kind,
            designation: "community-assistance",
            availability,
            verificationStatus,
            updatedAt,
            expiresAt,
            approximationMethod,
            approximationRadiusM,
          },
        },
      ];
    },
  );
}
