import {
  EXPIRE_MS,
  FEED_KEYS,
  STALE_MS,
  officialSnapshot,
  readStored,
  visibleOfficial,
} from "./syncModel.js";
import {
  conflictsAtSameRetrieval,
  officialStorage,
  precedes,
} from "./syncStorage.js";

export const POLL_MS = 5 * 60 * 1000;
export const RETRY_MS = 2 * 60 * 1000;
export const TIMEOUT_MS = 40 * 1000;
const MAX_BYTES = 16 * 1024 * 1024;
const ISO = (ms) => new Date(ms).toISOString();

async function publicReport(key, fetcher, controller) {
  const response = await fetcher("/api/map/feeds/" + key + "/", {
    method: "GET",
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal: controller.signal,
  });
  if (!response.ok || response.redirected)
    throw Error("Public endpoint unavailable");
  const mime = response.headers?.get("content-type");
  if (mime && !/^application\/(?:geo\+)?json(?:\s*;|$)/i.test(mime))
    throw Error("Expected public JSON");
  if (Number(response.headers?.get("content-length")) > MAX_BYTES)
    throw Error("Public report too large");
  if (!response.body?.getReader) {
    const text = await response.text();
    if (new TextEncoder().encode(text).length > MAX_BYTES)
      throw Error("Public report too large");
    return JSON.parse(text);
  }
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let size = 0,
    text = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > MAX_BYTES) {
        controller.abort();
        throw Error("Public report too large");
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally {
    reader.releaseLock();
  }
}

export function createOfficialSync({
  storage = officialStorage,
  fetcher = (...args) => fetch(...args),
  now = () => Date.now(),
  online = () => navigator.onLine,
  locks = globalThis.navigator?.locks,
} = {}) {
  const listeners = new Set(),
    active = new Map(),
    retries = new Map();
  const raw = Object.fromEntries(
    FEED_KEYS.map((key) => [key, { value: null, loading: true }]),
  );
  let snapshot = {},
    subscribers = 0,
    expiryTimer,
    pollTimer,
    mounted = false;

  function tick() {
    const time = now(),
      connected = online();
    const next = Object.fromEntries(
      FEED_KEYS.map((key) => [
        key,
        visibleOfficial(raw[key], time, connected, key),
      ]),
    );
    snapshot = next;
    for (const listener of listeners) listener();
    clearTimeout(expiryTimer);
    if (!mounted) return;
    const deadlines = [];
    for (const { value } of Object.values(raw)) {
      if (!value) continue;
      const retrieved = Date.parse(value.retrieved_at);
      deadlines.push(retrieved + STALE_MS, retrieved + EXPIRE_MS);
      if (value.source_updated_at) deadlines.push(Date.parse(value.source_updated_at) + EXPIRE_MS);
      for (const { properties } of value.features) {
        if (properties.area_role)
          deadlines.push(
            Date.parse(properties.expires_at),
            Date.parse(properties.observed_at),
          );
      }
    }
    let earliest = Infinity;
    for (const t of deadlines) if (t > time && t < earliest) earliest = t;
    if (Number.isFinite(earliest))
      expiryTimer = setTimeout(tick, earliest - time);
  }
  tick();

  async function restoreKey(key) {
    const record = await storage.read(key);
    if (record?.snapshot) {
      const value = readStored(key, record, now());
      const existing = raw[key];
      if (
        !existing.value ||
        (!precedes(value, existing.value) &&
          Date.parse(record.lastSuccessfulAt) >
            (Date.parse(existing.lastSuccessfulAt) || 0))
      ) {
        Object.assign(existing, {
          value,
          fromDisk: true,
          failed: false,
          lastSuccessfulAt: record.lastSuccessfulAt,
        });
      }
    }
    if (
      record?.failedAt &&
      Date.parse(record.failedAt) >=
        (Date.parse(raw[key].lastSuccessfulAt) || 0)
    )
      Object.assign(raw[key], { failed: true, lastAttemptAt: record.failedAt });
    return record;
  }

  async function restore() {
    await Promise.all(
      FEED_KEYS.map(async (key) => {
        try {
          await restoreKey(key);
        } catch {
          raw[key].storageUnavailable = true;
        }
        raw[key].loading = Boolean(active.has(key));
      }),
    );
    tick();
  }

  async function check(key, controller) {
    const started = now();
    let timer;
    const entry = raw[key];
    entry.loading = true;
    entry.lastAttemptAt = ISO(started);
    tick();
    try {
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(Error("Public check timed out"));
        }, TIMEOUT_MS);
      });
      const data = await Promise.race([
        publicReport(key, fetcher, controller),
        timeout,
      ]);
      if (controller.signal.aborted) return;
      const finished = now();
      const value = officialSnapshot(key, data, finished);
      if (
        value.state === "stale" ||
        finished - Date.parse(value.retrieved_at) >= EXPIRE_MS
      ) {
        if (!raw[key].value) raw[key].value = value;
        throw Error("Publisher data is stale");
      }
      if (
        precedes(value, raw[key].value) ||
        conflictsAtSameRetrieval(value, raw[key].value, finished)
      )
        throw Error("Superseded report");
      let record;
      try {
        record = await storage.write(key, value, finished);
        raw[key].storageUnavailable = false;
      } catch {
        raw[key].storageUnavailable = true;
      }
      if (controller.signal.aborted) return;
      if (
        record &&
        (precedes(value, record.snapshot) ||
          conflictsAtSameRetrieval(value, record.snapshot, finished))
      ) {
        Object.assign(raw[key], {
          value: readStored(key, record, finished),
          fromDisk: true,
          lastSuccessfulAt: record.lastSuccessfulAt,
        });
        throw Error("Superseded report");
      }
      Object.assign(raw[key], {
        value,
        fromDisk: false,
        failed: false,
        lastSuccessfulAt: record?.lastSuccessfulAt || ISO(finished),
      });
      return true;
    } catch {
      raw[key].failed = true;
      try {
        await storage.failure?.(key, started);
      } catch {
        raw[key].storageUnavailable = true;
      }
      return false;
    } finally {
      clearTimeout(timer);
      controller.abort();
      raw[key].loading = false;
      tick();
    }
  }
  async function coordinatedCheck(key, controller) {
    if (!locks?.request) return check(key, controller);
    const name = "iap-map-official-check:" + key;
    // A second tab waits for the active writer and reads the committed snapshot.
    // Web Locks are an optimization. IndexedDB orders all writes on its own.
    try {
      const acquired = await locks.request(
        name,
        { ifAvailable: true },
        (lock) => (lock ? check(key, controller).then((ok) => ({ ok })) : null),
      );
      if (acquired) return acquired.ok;
    } catch {
      return check(key, controller);
    }
    raw[key].loading = true;
    tick();
    const deadline = setTimeout(() => controller.abort(), TIMEOUT_MS + 7000);
    try {
      const record = await locks.request(
        name,
        { mode: "shared", signal: controller.signal },
        () => restoreKey(key),
      );
      if (!record?.snapshot || raw[key].failed) {
        raw[key].failed = true;
        return false;
      }
      return true;
    } catch {
      raw[key].failed = true;
      return false;
    } finally {
      raw[key].loading = false;
      clearTimeout(deadline);
      tick();
    }
  }
  function refreshKey(key, mayRetry) {
    if (active.has(key)) return active.get(key).promise;
    clearTimeout(retries.get(key));
    retries.delete(key);
    const controller = new AbortController();
    const promise = coordinatedCheck(key, controller)
      .then((ok) => {
        if (ok === false && mayRetry && mounted && online()) {
          retries.set(
            key,
            setTimeout(() => {
              retries.delete(key);
              if (mounted && online() && !document.hidden)
                refreshKey(key, false);
            }, RETRY_MS),
          );
        }
      })
      .finally(() => {
        if (active.get(key)?.controller === controller) active.delete(key);
      });
    active.set(key, { controller, promise });
    return promise;
  }
  function refresh() {
    if (!online()) {
      tick();
      return Promise.resolve();
    }
    return Promise.all(FEED_KEYS.map((key) => refreshKey(key, true)));
  }
  const foreground = () => {
    tick();
    if (!document.hidden && online()) refresh();
  };
  const connectivity = () => {
    tick();
    if (online() && !document.hidden) refresh();
  };
  const resume = (e) => {
    if (e.persisted) foreground();
  };
  function start() {
    subscribers++;
    if (!mounted) {
      mounted = true;
      window.addEventListener("online", connectivity);
      window.addEventListener("offline", connectivity);
      document.addEventListener("visibilitychange", foreground);
      window.addEventListener("pageshow", resume);
      pollTimer = setInterval(() => {
        if (!document.hidden && online()) refresh();
      }, POLL_MS);
      restore().then(() => {
        if (mounted && !document.hidden && online()) refresh();
      });
    }
    let stopped = false;
    return () => {
      if (stopped) return;
      stopped = true;
      if (--subscribers) return;
      mounted = false;
      window.removeEventListener("online", connectivity);
      window.removeEventListener("offline", connectivity);
      document.removeEventListener("visibilitychange", foreground);
      window.removeEventListener("pageshow", resume);
      clearInterval(pollTimer);
      clearTimeout(expiryTimer);
      for (const id of retries.values()) clearTimeout(id);
      retries.clear();
      // A pending public check may finish; it has its own deadline. A strict-mode
      // remount or immediate view change joins that same request.
    };
  }
  return {
    refresh,
    restore,
    tick,
    start,
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const officialSync = createOfficialSync();
export const startOfficialFeedSync = officialSync.start;
export const requestOfficialSync = officialSync.refresh;
