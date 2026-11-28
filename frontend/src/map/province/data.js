export const ROOT = "/map-data/alberta/";
export const BOUNDS = [
  [48.999, -120.01],
  [60.005, -109.99],
];
export const EMPTY = Object.freeze([]);
export const YEARS = [2021, 2022, 2023, 2024, 2025];
const DEPTH = {
  Point: 0,
  MultiPoint: 1,
  LineString: 1,
  MultiLineString: 2,
  Polygon: 2,
  MultiPolygon: 3,
};

function boundsOf(geometry) {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  function scan(coords, depth) {
    if (!Array.isArray(coords) || !coords.length) throw Error("Empty geometry");
    if (depth > 0) {
      coords.forEach((c) => scan(c, depth - 1));
      return;
    }
    const [x, y] = coords;
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      Math.abs(x) > 180 ||
      Math.abs(y) > 90
    )
      throw Error("Invalid longitude or latitude");
    box[0] = Math.min(x, box[0]);
    box[1] = Math.min(y, box[1]);
    box[2] = Math.max(x, box[2]);
    box[3] = Math.max(y, box[3]);
  }
  if (!Object.hasOwn(DEPTH, geometry.type)) throw Error("Unsupported geometry");
  const coordinates = geometry.coordinates;
  const lines =
    geometry.type === "LineString"
      ? [coordinates]
      : geometry.type === "MultiLineString"
        ? coordinates
        : [];
  if (lines.some((line) => !Array.isArray(line) || line.length < 2))
    throw Error("Invalid line");
  const polygons =
    geometry.type === "Polygon"
      ? [coordinates]
      : geometry.type === "MultiPolygon"
        ? coordinates
        : [];
  for (const polygon of polygons) {
    if (!Array.isArray(polygon) || !polygon.length)
      throw Error("Missing rings");
    for (const ring of polygon) {
      if (
        !Array.isArray(ring) ||
        ring.length < 4 ||
        ring[0]?.[0] !== ring.at(-1)?.[0] ||
        ring[0]?.[1] !== ring.at(-1)?.[1]
      )
        throw Error("Invalid polygon ring");
    }
  }
  scan(coordinates, DEPTH[geometry.type]);
  return box;
}

export function prepareFeatures(data, allowUnmapped = false) {
  if (data?.type !== "FeatureCollection" || !Array.isArray(data.features))
    throw Error("Invalid geographic collection");
  const seen = new Set();
  return data.features.map((f) => {
    if (
      f?.type !== "Feature" ||
      !["number", "string"].includes(typeof f.id) ||
      !f.properties ||
      typeof f.properties.name !== "string" ||
      seen.has(String(f.id))
    )
      throw Error("Invalid or duplicate feature");
    seen.add(String(f.id));
    if (!f.geometry && !allowUnmapped) throw Error("Missing map geometry");
    return {
      ...f,
      id: String(f.id),
      bbox: f.geometry ? boundsOf(f.geometry) : null,
    };
  });
}

export function normalizeFeed(data) {
  if (!["fresh", "cached", "stale"].includes(data?.state))
    throw Error("Official feed unavailable");
  const features = prepareFeatures(data, true);
  if (
    data.count !== features.length ||
    !Number.isFinite(Date.parse(data.retrieved_at))
  )
    throw Error("Incomplete official snapshot");
  return { ...data, features };
}

function clean(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function distanceKm(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad,
    dLon = (b[0] - a[0]) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function nearby(origin, features, radius) {
  return features
    .filter((f) => f.geometry?.type === "Point")
    .map((f) => ({
      feature: f,
      km: distanceKm(origin.geometry.coordinates, f.geometry.coordinates),
    }))
    .filter((x) => x.km <= radius)
    .sort((a, b) => a.km - b.km);
}

export function reconcileCommunities(official, research) {
  const merged = new Map(official.map((f) => [f.id, f]));
  for (const record of research) {
    const p = record.properties;
    const aliases = [p.name, p.gazetteerName, p.researchName]
      .filter(Boolean)
      .map(clean);
    const candidates = official.filter((f) =>
      aliases.includes(clean(f.properties.name)),
    );
    const close = nearby(record, candidates, 3);
    if (close.length !== 1) {
      merged.set(record.id, record);
      continue;
    }
    const id = close[0].feature.id;
    const match = merged.get(id);
    merged.set(id, {
      ...match,
      properties: {
        ...match.properties,
        events: [...(match.properties.events || []), ...(p.events || [])],
        researchIds: [...(match.properties.researchIds || []), record.id],
        researchName: p.researchName || p.name,
      },
    });
  }
  return [...merged.values()];
}

export function searchIndex(features, query) {
  const words = clean(query).split(/\s+/).filter(Boolean);
  if (!words.length) return features;
  return features
    .filter((f) => {
      const p = f.properties;
      const text = clean(
        [
          p.name,
          p.classification,
          p.sourceClass,
          p.municipality,
          p.researchName,
          p.incident_id,
          p.status,
        ]
          .filter(Boolean)
          .join(" "),
      );
      return words.every((w) => text.includes(w));
    })
    .sort(
      (a, b) =>
        Number(clean(b.properties.name) === clean(query)) -
          Number(clean(a.properties.name) === clean(query)) ||
        a.properties.name.localeCompare(b.properties.name),
    );
}

export const ANCHORS = [
  "Edmonton",
  "Calgary",
  "Fort McMurray",
  "Jasper",
  "Grande Prairie",
  "Medicine Hat",
  "High Level",
  "Fort Chipewyan",
  "Lethbridge",
  "Red Deer",
  "Peace River",
  "Cold Lake",
];
export function anchorPlaces(features) {
  return ANCHORS.map((name) =>
    features.find((f) => f.properties.name === name),
  ).filter(Boolean);
}

export function visibleFeed(entry, time, isAlert) {
  if (!entry.value) return entry;
  const age = time - Date.parse(entry.value.retrieved_at);
  if (age >= 6 * 3600000) return { state: "unavailable", value: null };
  const state = age > 10 * 60000 ? "stale" : entry.state;
  const features = isAlert
    ? entry.value.features.filter(
        (f) =>
          (f.properties.area_role === "order_boundary" &&
            f.properties.expires_at == null) ||
          Date.parse(f.properties.expires_at) > time,
      )
    : entry.value.features;
  if (features.length === entry.value.features.length && state === entry.state)
    return entry;
  return { state, value: { ...entry.value, features, count: features.length } };
}
