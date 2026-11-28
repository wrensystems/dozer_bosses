// These are the public Alberta datasets approved for the offline map. Expand only
// after reviewing the data, provenance and access terms of the specific source.
const publicFiles = new Set([
  "manifest.json",
  "base/backdrop.jpg", "base/boundary.geojson", "base/catalog.json", "base/districts.geojson",
  "base/hydro.geojson", "base/roads.geojson",
  "reference/communities.geojson", "reference/healthcare.geojson",
  "reference/infrastructure.geojson", "reference/manifest.json",
  "emergency-base/manifest.json", "emergency-base/terrain.jpg",
  "research/catalog.json", "research/communities.geojson", "research/context.json",
  ...[2021, 2022, 2023, 2024, 2025].map(year => `research/fires-${year}.geojson`),
  ...[2023, 2024, 2025].map(year => `research/perimeters-${year}.geojson`),
]);
const prefix = "/map-data/alberta/";
const publicRoadTile = /^emergency-base\/roads-(?:11[0-9]|12[01])w-(?:4[89]|5[0-9]|60)n\.geojson$/;
export function isPublicPackPath(path) {
  if (typeof path !== "string" || !path.startsWith(prefix)) return false;
  const member = path.slice(prefix.length);
  return publicFiles.has(member) || publicRoadTile.test(member);
}
export const MAX_ASSETS = 300;
export const MAX_BYTES = 48 * 1024 * 1024;
export const CATALOG_PATH = "/map/offline-data/catalog.json";
