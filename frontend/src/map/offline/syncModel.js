import { prepareFeatures } from "../province/data.js";

const wildfire = {
  source: "Government of Alberta · Alberta Wildfire",
  source_url: "https://www.alberta.ca/wildfire-status",
};
export const SOURCES = Object.freeze({
  wildfires: wildfire,
  perimeters: wildfire,
  alerts: {
    source: "Government of Alberta · Alberta Emergency Alert",
    source_url: "https://www.alberta.ca/alberta-emergency-alert.aspx",
  },
  orders: {
    source: "Alberta Emergency Management Agency",
    source_url:
      "https://geospatial.alberta.ca/mimas/rest/services/PSES/alberta_evacuation_orders_public/FeatureServer/0",
  },
});
export const FEED_KEYS = Object.freeze(Object.keys(SOURCES));
export const STALE_MS = 10 * 60 * 1000;
export const EXPIRE_MS = 6 * 60 * 60 * 1000;
const CLOCK_SKEW = 5 * 60 * 1000;
const stampPattern =
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/;
function requireValue(condition) {
  if (!condition) throw Error("Incomplete official report");
}
function timestamp(value, required = false) {
  if (value == null && !required) return null;
  requireValue(
    typeof value === "string" &&
      stampPattern.test(value) &&
      Number.isFinite(Date.parse(value)),
  );
  return new Date(value).toISOString();
}
function text(value, required = false, limit = 320) {
  if (value == null && !required) return null;
  requireValue(
    typeof value === "string" &&
      value.length <= limit &&
      (!required || value.trim()) &&
      !/[\u0000-\u001f]/.test(value),
  );
  return value;
}
function publicLink(value, fallback) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password)
      return url.href;
  } catch {
    /* The canonical publisher URL also works without a record link. */
  }
  return fallback;
}
function point(value) {
  requireValue(
    Array.isArray(value) &&
      value.length === 2 &&
      value.every(Number.isFinite) &&
      Math.abs(value[0]) <= 180 &&
      Math.abs(value[1]) <= 90,
  );
  return [value[0], value[1]];
}
function polygon(rings) {
  requireValue(Array.isArray(rings) && rings.length);
  return rings.map((ring) => {
    requireValue(Array.isArray(ring) && ring.length >= 4);
    const copy = ring.map(point);
    const first = copy[0],
      last = copy.at(-1);
    requireValue(
      first[0] === last[0] &&
        first[1] === last[1] &&
        new Set(copy.map((p) => p.join(","))).size >= 3,
    );
    return copy;
  });
}

function projectFeature(key, feature, mode) {
  requireValue(
    feature?.type === "Feature" &&
      feature.properties &&
      typeof feature.id === "string",
  );
  const { properties: raw, geometry, id } = feature;
  const fire = key === "wildfires" || key === "perimeters";
  const restoring = mode === "stored",
    toDisk = mode !== "live";
  const properties = {
    name: text(raw.name, true),
    status: text(raw.status, true),
    observed_at: timestamp(raw.observed_at, key === "alerts"),
    updated_at: timestamp(raw.updated_at, key === "alerts"),
    source_url: publicLink(raw.source_url, SOURCES[key].source_url),
  };
  if (fire) {
    requireValue(
      (key === "wildfires" ? [0, 1, 8] : [4, 5]).includes(raw.source_layer) &&
        new RegExp("^ab-fire-" + raw.source_layer + "-[0-9]+$").test(id),
    );
    requireValue(
      raw.size_ha == null || (Number.isFinite(raw.size_ha) && raw.size_ha >= 0),
    );
    Object.assign(properties, {
      incident_id: text(raw.incident_id, true),
      source_layer: raw.source_layer,
      size_ha: raw.size_ha ?? null,
      status_date_local: text(raw.status_date_local),
      observation_type: [
        "Assessment or assistance",
        "Estimated start",
        "Perimeter capture",
      ].includes(raw.observation_type)
        ? raw.observation_type
        : null,
      fire_type: text(raw.fire_type),
      responsible_area: text(raw.responsible_area),
    });
    if (toDisk) properties.name = properties.incident_id;
  } else {
    const isOrder = key === "orders";
    requireValue(
      isOrder
        ? /^ab-order-(?:[0-9]+|\{?[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}\}?)$/i.test(
            id,
          ) && raw.status === "Active"
        : /^aea-[a-f\d]{24}$/.test(id),
    );
    requireValue(
      raw.area_role === (isOrder ? "order_boundary" : "warning_coverage"),
    );
    requireValue(
      isOrder
        ? raw.evacuation_type === "order"
        : [null, undefined, "alert", "order"].includes(raw.evacuation_type),
    );
    Object.assign(properties, {
      area_role: raw.area_role,
      evacuation_type: raw.evacuation_type ?? null,
      expires_at: timestamp(raw.expires_at, !isOrder),
    });
    if (properties.expires_at && properties.observed_at)
      requireValue(
        Date.parse(properties.expires_at) > Date.parse(properties.observed_at),
      );
    if (toDisk) {
      if (isOrder) properties.name = "Evacuation order";
    } else {
      properties.area = text(raw.area, false, 65536);
      properties.issuer = text(raw.issuer);
      properties.hazard_type = text(raw.hazard_type);
      if (!isOrder) {
        requireValue(
          raw.unmapped_areas == null ||
            (Number.isInteger(raw.unmapped_areas) && raw.unmapped_areas >= 0),
        );
        properties.unmapped_areas = raw.unmapped_areas ?? 0;
        if (raw.response_types != null) {
          requireValue(
            Array.isArray(raw.response_types) &&
              raw.response_types.length <= 16,
          );
          properties.response_types = raw.response_types.map((v) =>
            text(v, true, 32),
          );
        }
      }
    }
  }
  if (toDisk) properties.source_url = SOURCES[key].source_url;
  const restricted =
    key === "alerts" ||
    key === "orders" ||
    (key === "perimeters" && raw.source_layer === 5);
  let cleanGeometry = null;
  if (geometry == null) {
    requireValue(
      geometry === null &&
        (key === "alerts" ||
          (restoring && restricted && raw.offline_boundary === true)),
    );
  } else {
    requireValue(!restoring || !restricted);
    if (key === "wildfires") {
      requireValue(geometry.type === "Point");
      cleanGeometry = {
        type: "Point",
        coordinates: point(geometry.coordinates),
      };
    } else if (geometry.type === "Polygon") {
      cleanGeometry = {
        type: "Polygon",
        coordinates: polygon(geometry.coordinates),
      };
    } else {
      requireValue(
        geometry.type === "MultiPolygon" &&
          Array.isArray(geometry.coordinates) &&
          geometry.coordinates.length,
      );
      cleanGeometry = {
        type: "MultiPolygon",
        coordinates: geometry.coordinates.map(polygon),
      };
    }
  }
  if (
    toDisk &&
    restricted &&
    (cleanGeometry || (restoring && raw.offline_boundary === true))
  ) {
    cleanGeometry = null;
    properties.offline_boundary = true;
  }
  return { type: "Feature", id, geometry: cleanGeometry, properties };
}

export function officialSnapshot(key, data, now, mode = "live") {
  requireValue(
    FEED_KEYS.includes(key) &&
      data?.source === SOURCES[key].source &&
      data.source_url === SOURCES[key].source_url,
  );
  requireValue(
    data.type === "FeatureCollection" &&
      Array.isArray(data.features) &&
      data.count === data.features.length &&
      data.count <= 30000,
  );
  requireValue(["fresh", "cached", "stale"].includes(data.state));
  const retrieved_at = timestamp(data.retrieved_at, true),
    checked_at = timestamp(data.checked_at, true);
  const source_updated_at = timestamp(data.source_updated_at, key === "alerts");
  requireValue(
    !source_updated_at || Date.parse(source_updated_at) <= now + CLOCK_SKEW,
  );
  requireValue(
    Date.parse(retrieved_at) <= Date.parse(checked_at) + CLOCK_SKEW &&
      Date.parse(checked_at) <= now + CLOCK_SKEW,
  );
  const features = data.features.map((f) => projectFeature(key, f, mode));
  const oldIndex =
    source_updated_at && now - Date.parse(source_updated_at) >= EXPIRE_MS;
  const result = {
    type: "FeatureCollection",
    state: oldIndex ? "stale" : data.state,
    count: features.length,
    retrieved_at,
    checked_at,
    source_updated_at,
    ...SOURCES[key],
    features,
  };
  // This also checks duplicate IDs and derives bounding boxes locally.
  const prepared = prepareFeatures(result, true);
  if (mode !== "save") result.features = prepared;
  return result;
}

export function readStored(key, record, now) {
  requireValue(
    record?.key === key &&
      record.version === 1 &&
      Date.parse(timestamp(record.lastSuccessfulAt, true)) <= now + CLOCK_SKEW,
  );
  requireValue(["fresh", "cached"].includes(record.snapshot?.state));
  return officialSnapshot(key, record.snapshot, now, "stored");
}

const offlineCopies = new WeakMap();
export function visibleOfficial(entry, now, online, key) {
  const result = { ...entry, offline: !online };
  if (!entry.value)
    return {
      ...result,
      state: entry.loading && online ? "loading" : "unavailable",
    };
  let snapshot = entry.value;
  if (!online && key && !entry.fromDisk) {
    if (!offlineCopies.has(snapshot)) {
      const permitted = officialSnapshot(key, snapshot, now, "save");
      permitted.features = prepareFeatures(permitted, true);
      offlineCopies.set(snapshot, permitted);
    }
    snapshot = offlineCopies.get(snapshot);
  }
  result.retrievedAt = snapshot.retrieved_at;
  result.sourceUpdatedAt = snapshot.source_updated_at;
  const age = now - Date.parse(snapshot.retrieved_at);
  if (age >= EXPIRE_MS) return { ...result, state: "expired", value: null };
  const features = snapshot.features.filter(({ properties: p }) => {
    if (!p.area_role) return true;
    return (
      (!p.expires_at || Date.parse(p.expires_at) > now) &&
      (!p.observed_at || Date.parse(p.observed_at) <= now)
    );
  });
  if (features.length !== snapshot.count && !features.length)
    return { ...result, state: "expired", value: null };
  const state =
    entry.failed || snapshot.state === "stale" || age >= STALE_MS ||
    (snapshot.source_updated_at && now - Date.parse(snapshot.source_updated_at) >= EXPIRE_MS)
      ? "stale"
      : !online || entry.fromDisk || snapshot.state === "cached"
        ? "cached"
        : "fresh";
  return {
    ...result,
    state,
    value:
      features.length === snapshot.count
        ? snapshot
        : { ...snapshot, features, count: features.length },
  };
}
