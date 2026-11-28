import { ACTIVE_URL, DATA_PREFIX, PACK_STATE, getActiveRecord } from "./pack-reader.js";
import { CATALOG_PATH, MAX_ASSETS, MAX_BYTES, isPublicPackPath } from "./pack-policy.js";
import { ensureMapWorkerReady } from "./worker.js";

const LOCK = "iapgo-map-pack-writer-v1";
const CHANNEL = "iapgo-map-pack-changes-v1";
const changes = new EventTarget();
let listeners = 0;
let channel;
const hashPattern = /^[a-f0-9]{64}$/;
const validSize = (value, limit) => Number.isSafeInteger(value) && value > 0 && value <= limit;
const parseJson = bytes => JSON.parse(new TextDecoder("utf-8", {fatal: true}).decode(bytes));

export function subscribePackChanges(callback) {
  changes.addEventListener("change", callback);
  if (++listeners === 1 && globalThis.BroadcastChannel) {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = () => changes.dispatchEvent(new Event("change"));
  }
  return () => {
    changes.removeEventListener("change", callback);
    if (--listeners === 0) { channel?.close(); channel = undefined; }
  };
}

function changed() {
  changes.dispatchEvent(new Event("change"));
  if (globalThis.BroadcastChannel) {
    const sender = channel || new BroadcastChannel(CHANNEL);
    sender.postMessage("changed");
    if (sender !== channel) sender.close();
  }
}

async function digest(bytes) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), part => part.toString(16).padStart(2, "0")).join("");
}

function checkAbort(signal) {
  if (signal?.aborted) throw signal.reason || new DOMException("Map download cancelled.", "AbortError");
}

// Enforce the size limit while streaming, including during gzip decompression.
async function readStream(stream, limit, exactBytes, signal, progress) {
  if (!stream) throw new Error("Map download has no response body.");
  const reader = stream.getReader();
  const output = new Uint8Array(exactBytes ?? limit);
  let offset = 0;
  const cancel = () => { reader.cancel().catch(() => {}); };
  signal?.addEventListener("abort", cancel, {once: true});
  try {
    for (;;) {
      checkAbort(signal);
      const {value, done} = await reader.read();
      checkAbort(signal);
      if (done) break;
      if (value.length > output.length - offset) throw new Error("Map download exceeds its declared size.");
      output.set(value, offset);
      offset += value.length;
      progress?.(offset);
    }
    if (exactBytes !== null && offset !== exactBytes) throw new Error("Map download was interrupted or truncated. Retry the download.");
    return output.subarray(0, offset);
  } catch (error) {
    cancel();
    throw error;
  } finally {
    signal?.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

async function download(path, limit, signal, {expected = null, progress} = {}) {
  checkAbort(signal);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(new DOMException("Map download timed out. Retry when connected.", "TimeoutError")), 180000);
  const stop = () => controller.abort(signal.reason);
  signal?.addEventListener("abort", stop, {once: true});
  try {
    const response = await fetch(path, {
      cache: "no-store", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
      headers: {"X-IAP-Map-Download": "1"}, signal: controller.signal,
    });
    if (response.status !== 200 || response.redirected) throw new Error(`Map download returned HTTP ${response.status}. Retry when connected.`);
    return await readStream(response.body, limit, expected, controller.signal, progress);
  } catch (error) {
    checkAbort(controller.signal);
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", stop);
  }
}

export async function getAvailablePack({signal} = {}) {
  const descriptor = parseJson(await download(CATALOG_PATH, 8192, signal));
  const {schemaVersion, version, manifestUrl, manifestSha256, archiveUrl, archiveSha256, archiveBytes, bytes, assetCount} = descriptor;
  if (schemaVersion !== 1 || typeof version !== "string" || !/^[a-z\d._-]{1,80}$/i.test(version)
      || !hashPattern.test(manifestSha256) || !hashPattern.test(archiveSha256)
      || manifestUrl !== "/map/offline-data/" + manifestSha256 + ".json"
      || archiveUrl !== "/map/offline-data/" + archiveSha256 + ".pack.bin"
      || !validSize(archiveBytes, MAX_BYTES) || !validSize(bytes, MAX_BYTES) || !validSize(assetCount, MAX_ASSETS)) {
    throw new Error("The Alberta download catalogue is invalid.");
  }
  return {schemaVersion, version, manifestUrl, manifestSha256, archiveUrl, archiveSha256, archiveBytes, bytes, assetCount};
}

async function verifiedManifest(descriptor, signal) {
  const raw = await download(descriptor.manifestUrl, 131072, signal);
  if (await digest(raw) !== descriptor.manifestSha256) throw new Error("Map manifest checksum mismatch.");
  const manifest = parseJson(raw);
  const assets = manifest.assets;
  if (manifest.schemaVersion !== 1 || manifest.version !== descriptor.version || !Array.isArray(assets)
      || assets.length !== descriptor.assetCount || assets.at(-1)?.url !== "/map-data/alberta/manifest.json"
      || assets.some(item => !isPublicPackPath(item.url) || !validSize(item.bytes, MAX_BYTES) || !hashPattern.test(item.sha256))
      || new Set(assets.map(item => item.url)).size !== assets.length
      || assets.reduce((sum, item) => sum + item.bytes, 0) !== descriptor.bytes) {
    throw new Error("The pack manifest contains an unapproved member or invalid size.");
  }
  return assets;
}

function checkSourceInventory(bytes, members, version) {
  const inventoryMember = members.at(-1);
  const inventory = parseJson(bytes.subarray(bytes.length - inventoryMember.bytes));
  const registry = new Map(inventory.assets.map(item => [item.url, item]));
  const selected = new Set(inventory.packs.full.assets.map(path => "/map-data/" + path));
  if (inventory.version !== version || selected.size !== members.length - 1
      || members.slice(0, -1).some(item => !selected.has(item.url) || registry.get(item.url)?.bytes !== item.bytes
        || registry.get(item.url)?.sha256 !== item.sha256)) {
    throw new Error("Pack members do not match the published geographic inventory.");
  }
}

function publicRecord(record) {
  if (!record) return null;
  const {version, installedAt, bytes, archiveBytes, assetCount} = record;
  return {version, installedAt, bytes, archiveBytes, assetCount};
}

async function countMissing(record) {
  if (!await caches.has(record.cacheName)) return record.paths.length;
  const keys = await (await caches.open(record.cacheName)).keys();
  const available = new Set(keys.map(request => new URL(request.url).pathname));
  return record.paths.filter(path => !available.has(path)).length;
}

export async function getPackStatus() {
  const absent = {state: "absent", active: null, missing: 0};
  if (!globalThis.caches) return absent;
  try {
    let record = await getActiveRecord();
    if (!record) return absent;
    let missing = await countMissing(record);
    if (missing) {
      // A concurrent update can retire the old cache during inspection. Report
      // the new active record and clean an empty old cache recreated by open().
      const current = await getActiveRecord();
      if (current?.cacheName !== record.cacheName) {
        await caches.delete(record.cacheName);
        if (!current) return absent;
        record = current;
        missing = await countMissing(record);
      }
    }
    return {state: missing ? "incomplete" : "installed", active: publicRecord(record), missing};
  } catch (error) {
    if (error.name !== "DataError") throw error;
    return {state: "incomplete", active: null, missing: null};
  }
}

async function writer(callback) {
  if (!globalThis.caches || !navigator.locks || !crypto.subtle) {
    throw new Error("This browser cannot install an offline map. Use a browser with secure storage and Web Locks.");
  }
  return navigator.locks.request(LOCK, {mode: "exclusive", ifAvailable: true}, lock => {
    if (!lock) throw new Error("Another tab is changing the downloaded map. Retry after it finishes.");
    return callback();
  });
}

async function cleanDataCaches(keep) {
  const unused = (await caches.keys()).filter(name => name.startsWith(DATA_PREFIX) && name !== keep);
  await Promise.all(unused.map(name => caches.delete(name)));
}

async function requireSpace(bytes) {
  const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
  if (Number.isFinite(estimate?.quota) && Number.isFinite(estimate.usage) && estimate.quota - estimate.usage < bytes) {
    throw new DOMException("There is insufficient storage for the map. Free some device space and retry.", "QuotaExceededError");
  }
}

function contentType(url) {
  if (url.endsWith(".jpg")) return "image/jpeg";
  if (url.endsWith(".geojson")) return "application/geo+json";
  return "application/json";
}

export async function installPack({signal, onProgress} = {}) {
  return writer(async () => {
    checkAbort(signal);
    if (!globalThis.DecompressionStream) throw new Error("This browser cannot unpack a compressed offline map.");
    let receivedBytes = 0;
    let completedAssets = 0;
    let totalAssets = 0;
    let totalBytes = 0;
    const report = phase => onProgress?.({phase, receivedBytes, totalBytes, completedAssets, totalAssets});
    report("preparing");
    const descriptor = await getAvailablePack({signal});
    totalBytes = descriptor.archiveBytes;
    totalAssets = descriptor.assetCount;
    const members = await verifiedManifest(descriptor, signal);
    await ensureMapWorkerReady({signal});
    checkAbort(signal);
    let previous;
    try { previous = await getActiveRecord(); }
    catch (error) { if (error.name !== "DataError") throw error; }
    // Reclaim interrupted staging caches before estimating available space.
    await cleanDataCaches(previous?.cacheName);
    await requireSpace(descriptor.bytes);
    const cacheName = DATA_PREFIX + crypto.randomUUID();
    let activated = false;
    try {
      report("downloading");
      const archive = await download(descriptor.archiveUrl, MAX_BYTES, signal, {
        expected: totalBytes, progress: read => { receivedBytes = read; report("downloading"); },
      });
      report("validating");
      if (await digest(archive) !== descriptor.archiveSha256) throw new Error("Map archive checksum mismatch.");
      const stream = new Blob([archive]).stream().pipeThrough(new DecompressionStream("gzip"));
      const bytes = await readStream(stream, MAX_BYTES, descriptor.bytes, signal);
      checkSourceInventory(bytes, members, descriptor.version);
      const staging = await caches.open(cacheName);
      let offset = 0;
      for (const member of members) {
        checkAbort(signal);
        const body = bytes.subarray(offset, offset + member.bytes);
        offset += member.bytes;
        if (await digest(body) !== member.sha256) throw new Error("Map member checksum mismatch: " + member.url);
        const key = new URL(member.url, location.origin).href;
        await staging.put(key, new Response(body, {headers: {"Content-Type": contentType(member.url)}}));
        const stored = await staging.match(key);
        if (!stored || await digest(await stored.arrayBuffer()) !== member.sha256) throw new Error("Stored map checksum mismatch: " + member.url);
        completedAssets++;
        report("validating");
      }
      const paths = members.map(member => member.url);
      const stagedKeys = new Set((await staging.keys()).map(key => new URL(key.url).pathname));
      if (stagedKeys.size !== paths.length || paths.some(path => !stagedKeys.has(path))) throw new Error("A staged map member is missing.");
      const active = {schemaVersion: 1, cacheName, paths, version: descriptor.version, installedAt: new Date().toISOString(),
        bytes: descriptor.bytes, archiveBytes: descriptor.archiveBytes, assetCount: paths.length};
      const state = await caches.open(PACK_STATE);
      report("activating");
      checkAbort(signal);
      // This single atomic put is the publication point. The previous cache is
      // readable throughout the download, verification and cancellation path.
      await state.put(new URL(ACTIVE_URL, location.origin), Response.json(active));
      activated = true;
      changed();
      // An obsolete cache left by a browser shutdown is reclaimed on next mutation.
      await cleanDataCaches(cacheName).catch(() => {});
      return publicRecord(active);
    } finally {
      if (!activated) await caches.delete(cacheName).catch(() => {});
    }
  });
}

export async function deletePack() {
  return writer(async () => {
    await caches.delete(PACK_STATE);
    changed();
    await cleanDataCaches(null);
  });
}
