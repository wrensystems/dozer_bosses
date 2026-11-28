import { isPublicPackPath, MAX_ASSETS, MAX_BYTES } from "./pack-policy.js";
export { isPublicPackPath } from "./pack-policy.js";

export const PACK_STATE = "iapgo-map-pack-state-v1";
export const DATA_PREFIX = "iapgo-map-pack-data-v1-";
export const ACTIVE_URL = "/map/offline/active-pack";
const validDataCache = /^iapgo-map-pack-data-v1-[a-f0-9-]{36}$/;

export async function getActiveRecord() {
  const response = await caches.match(new URL(ACTIVE_URL, location.origin), {cacheName: PACK_STATE});
  if (!response) return null;
  let record;
  try { record = await response.json(); }
  catch { throw new DOMException("The installed map inventory cannot be read.", "DataError"); }
  if (record?.schemaVersion !== 1 || !validDataCache.test(record.cacheName)
      || typeof record.version !== "string" || !/^[a-z\d._-]{1,80}$/i.test(record.version)
      || typeof record.installedAt !== "string" || !Number.isFinite(Date.parse(record.installedAt))
      || ![record.bytes, record.archiveBytes].every(size => Number.isSafeInteger(size) && size > 0 && size <= MAX_BYTES)
      || !Array.isArray(record.paths) || !record.paths.length || record.paths.length > MAX_ASSETS
      || record.paths.length !== record.assetCount || !record.paths.every(isPublicPackPath)
      || new Set(record.paths).size !== record.assetCount) {
    throw new DOMException("The installed map inventory is damaged. Download the map to repair it.", "DataError");
  }
  return record;
}

export async function readActivePackAsset(request) {
  const url = new URL(request.url, location.origin);
  if (request.method !== "GET" || url.origin !== location.origin || url.search || url.hash || url.username || url.password
      || !isPublicPackPath(url.pathname) || request.credentials === "include" || request.cache === "no-store"
      || ["authorization", "proxy-authorization", "cookie", "range", "x-api-key", "x-auth-token", "x-csrftoken", "x-iap-map-download"].some(key => request.headers.has(key))) return;
  const previous = await getActiveRecord();
  if (!previous?.paths.includes(url.pathname)) return;
  const cached = await caches.match(url.href, {cacheName: previous.cacheName});
  if (cached) return cached;
  // Updates and deletions can happen in another tab between the two lookups.
  const current = await getActiveRecord();
  if (current?.cacheName !== previous.cacheName && current?.paths.includes(url.pathname)) {
    return caches.match(url.href, {cacheName: current.cacheName});
  }
}
