const REGION_ROOT = "/map-data/fort-mcmurray/";
export const layerIds = ["communities", "resources", "fires", "aid"];

export async function fetchPublicJSON(url, signal) {
  const response = await fetch(url, { credentials: "omit", signal, headers: { Accept: "application/json, application/geo+json" } });
  if (!response.ok) throw new Error(`Data request failed (${response.status})`);
  const body = await response.text();
  return body === "" ? null : JSON.parse(body);
}

function isPosition(value) {
  return Array.isArray(value) && Number.isFinite(value[0]) && Math.abs(value[0]) <= 180
    && Number.isFinite(value[1]) && Math.abs(value[1]) <= 90;
}

function isPolygon(rings) {
  return Array.isArray(rings) && rings.length > 0 && rings.every(ring =>
    Array.isArray(ring) && ring.length >= 4 && ring.every(isPosition)
    && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1]);
}

function validateCollection(data, layer) {
  if (data?.type !== "FeatureCollection" || !Array.isArray(data.features)) throw new Error("Invalid collection");
  const ids = new Set();
  for (const feature of data.features) {
    const { type, coordinates } = feature?.geometry || {};
    const valid = layer === "fires"
      ? (type === "Polygon" && isPolygon(coordinates)) || (type === "MultiPolygon" && Array.isArray(coordinates) && coordinates.length && coordinates.every(isPolygon))
      : (type === "Point" && isPosition(coordinates)) || (layer === "resources" && feature.geometry === null);
    if (!valid || feature.type !== "Feature" || !feature.id || ids.has(feature.id) || !feature.properties) throw new Error("Invalid feature");
    if (layer !== "aid" && typeof feature.properties.name !== "string") throw new Error("Missing name");
    ids.add(feature.id);
  }
  return data;
}

export function readAid(feed, regionId, now = Date.now()) {
  validateCollection(feed, "aid");
  const asOf = Date.parse(feed.asOf);
  const expiry = Date.parse(feed.expiresAt);
  if (feed.schemaVersion !== 1 || feed.regionId !== regionId || !Number.isFinite(asOf) || !(expiry > asOf)) {
    throw new Error("Invalid public request feed");
  }
  const features = [];
  for (const { id, geometry, properties } of feed.features) {
    const { category, status, communityId, approximationMethod, approximationRadiusM, updatedAt, expiresAt, simulated } = properties;
    if (![category, status, communityId, approximationMethod].every(value => typeof value === "string" && value.length)
      || !Number.isFinite(approximationRadiusM) || approximationRadiusM <= 0 || typeof simulated !== "boolean"
      || !Number.isFinite(Date.parse(updatedAt)) || !Number.isFinite(Date.parse(expiresAt))) throw new Error("Invalid public request");
    if (status !== "open" || expiry <= now || Date.parse(expiresAt) <= now) continue;
    features.push({ type: "Feature", id, geometry: { type: "Point", coordinates: geometry.coordinates.slice(0, 2) },
      properties: { name: `${category} request`, category, status, communityId, approximationMethod, approximationRadiusM, updatedAt, expiresAt, simulated } });
  }
  return { type: "FeatureCollection", features, asOf: feed.asOf, expiresAt: feed.expiresAt };
}

function hasBounds(bounds) {
  if (!Array.isArray(bounds) || bounds.length !== 2) return false;
  const [sw, ne] = bounds;
  return [sw, ne].every(p => Array.isArray(p) && isPosition([p[1], p[0]]))
    && sw[0] < ne[0] && sw[1] < ne[1];
}

function validateManifest(manifest) {
  const validLayers = layerIds.every(id => {
    const spec = manifest?.layers?.[id];
    return typeof spec?.file === "string" && spec.file && spec.label && spec.kind && spec.source?.name;
  });
  if (!validLayers || !manifest.id || !manifest.basemap?.file || !manifest.basemap.source?.name
    || !hasBounds(manifest.basemap.bounds) || (manifest.initialBounds && !hasBounds(manifest.initialBounds))) {
    throw new Error("Invalid region manifest");
  }
}

// A storage-backed reader can implement the same URL -> JSON interface.
export async function loadRegion({ base = REGION_ROOT, read = fetchPublicJSON, signal } = {}) {
  const manifest = await read(base + "manifest.json", signal);
  validateManifest(manifest);
  const settled = await Promise.allSettled(layerIds.map(async id => {
    const spec = manifest.layers[id];
    const url = spec.file.startsWith("/") ? spec.file : base + spec.file;
    const data = await read(url, signal);
    // A dated exercise can be replayed after its scenario expires. Live feeds use wall-clock time.
    return id === "aid" ? readAid(data, manifest.id, spec.scenarioTime ? Date.parse(spec.scenarioTime) : Date.now()) : validateCollection(data, id);
  }));
  const errors = [];
  const layers = {};
  settled.forEach((result, i) => {
    const id = layerIds[i];
    if (result.status === "rejected") errors.push(id);
    layers[id] = result.status === "fulfilled" ? result.value : { type: "FeatureCollection", features: [] };
  });
  return { manifest, layers, errors, basemapUrl: base + manifest.basemap.file };
}

export function searchResources(features, query, communityId) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return features.filter(({ properties: p }) => {
    const text = [p.name, p.category, p.communityName].join(" ").toLowerCase();
    return (!communityId || p.communityId === communityId) && terms.every(term => text.includes(term));
  });
}
