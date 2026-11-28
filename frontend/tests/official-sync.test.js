import { describe, expect, it, vi } from "vitest";
import {
  officialSnapshot,
  readStored,
  visibleOfficial,
  SOURCES,
} from "../src/map/offline/syncModel.js";
import { mergeSuccessful } from "../src/map/offline/syncStorage.js";
import { createOfficialSync } from "../src/map/offline/syncController.js";

const start = Date.parse("2026-11-28T12:00:00Z");
const stamp = (n = 0) => new Date(start + n).toISOString();
const collection = (key, features = [], offset = 0) => ({
  type: "FeatureCollection",
  state: "fresh",
  count: features.length,
  features,
  retrieved_at: stamp(offset),
  checked_at: stamp(offset),
  source_updated_at: key === "alerts" ? stamp(offset) : null,
  ...SOURCES[key],
});
const ring = [
  [-113, 54],
  [-112, 54],
  [-112, 55],
  [-113, 54],
];
const fire = {
  type: "Feature",
  id: "ab-fire-0-1",
  geometry: { type: "Point", coordinates: [-113, 54] },
  properties: {
    name: "WI-1",
    incident_id: "WI-1",
    source_layer: 0,
    status: "Being Held",
  },
};
const alert = {
  type: "Feature",
  id: "aea-010101010101010101010101",
  geometry: { type: "Polygon", coordinates: [ring] },
  properties: {
    name: "Evacuation Alert",
    status: "Severe",
    area: "Published coverage",
    area_role: "warning_coverage",
    evacuation_type: "alert",
    observed_at: stamp(),
    updated_at: stamp(),
    expires_at: stamp(60000),
    source_url: "https://example.ca/?token=sensitive",
  },
};
function saved(key, features, offset = 0) {
  const snapshot = officialSnapshot(
    key,
    collection(key, features, offset),
    start + offset,
  );
  return mergeSuccessful(key, null, snapshot, start + offset);
}

describe("allowlisted official reports", () => {
  it("projects public fields and excludes protected geometries, noncanonical URLs, and foreign fields", () => {
    const record = saved("alerts", [
      {
        ...alert,
        private: "private-value",
        properties: {
          ...alert.properties,
          household: "private-value",
          description: "private-value",
        },
      },
    ]);
    const text = JSON.stringify(record);
    expect(text).not.toMatch(/private-value|sensitive|Published coverage/);
    expect(record.snapshot.features[0].geometry).toBeNull();
    expect(
      readStored("alerts", record, start).features[0].properties
        .offline_boundary,
    ).toBe(true);
    expect(saved("wildfires", [fire]).snapshot.features[0].geometry).toEqual(
      fire.geometry,
    );
    expect(() =>
      officialSnapshot("notices", collection("alerts"), start),
    ).toThrow();
  });
  it("rejects mismatched identity/count, invalid geometry/time, and malformed stored data", () => {
    for (const input of [
      { ...collection("wildfires"), count: 2 },
      collection("alerts"),
      collection("wildfires", [
        { ...fire, geometry: { type: "Polygon", coordinates: [ring] } },
      ]),
      collection("wildfires", [
        { ...fire, properties: { ...fire.properties, observed_at: "later" } },
      ]),
      collection("wildfires", [
        {
          ...fire,
          geometry: { type: "Point", coordinates: [-113, 54, "private"] },
        },
      ]),
      collection("wildfires", [fire, fire]),
    ])
      expect(() => officialSnapshot("wildfires", input, start)).toThrow();
    expect(() =>
      readStored("alerts", saved("wildfires", [fire]), start),
    ).toThrow();
  });
  it("compares retrieval order in the atomic write, preserving newer records and last success", () => {
    const previous = saved("wildfires", [fire], 1000);
    const older = officialSnapshot("wildfires", collection("wildfires"), start);
    expect(mergeSuccessful("wildfires", previous, older, start + 2000)).toEqual(
      previous,
    );
    expect(saved("wildfires", []).snapshot.count).toBe(0);
  });
  it("expires individual reports and six-hour snapshots while preserving provenance", () => {
    const record = saved("alerts", [alert]);
    const entry = {
      value: readStored("alerts", record, start),
      lastSuccessfulAt: record.lastSuccessfulAt,
      fromDisk: true,
    };
    expect(visibleOfficial(entry, start, false).state).toBe("cached");
    expect(visibleOfficial(entry, start + 60000, false)).toMatchObject({
      state: "expired",
      value: null,
      lastSuccessfulAt: stamp(),
    });
    expect(
      visibleOfficial(
        { ...entry, value: collection("alerts") },
        start + 600001,
        false,
      ).state,
    ).toBe("stale");
    expect(
      visibleOfficial(
        { ...entry, value: collection("alerts") },
        start + 21600000,
        false,
      ).state,
    ).toBe("expired");
    expect(visibleOfficial({ value: null }, start, false).state).toBe(
      "unavailable",
    );
  });
  it("coalesces simultaneous checks, rejects malformed refreshes and retains successful empty snapshots offline", async () => {
    let mode = "success",
      online = true,
      now = start;
    const disk = new Map();
    const storage = {
      read: async (key) => disk.get(key),
      write: async (key, snapshot, time) => {
        const row = mergeSuccessful(key, disk.get(key), snapshot, time);
        disk.set(key, row);
        return row;
      },
    };
    const fetcher = vi.fn(async (url, opts) => {
      expect(opts).toMatchObject({
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
      });
      const key = url.split("/").at(-2);
      const data = collection(key, [], now - start);
      return {
        ok: true,
        text: async () =>
          JSON.stringify(mode === "success" ? data : { ...data, count: null }),
      };
    });
    const sync = createOfficialSync({
      storage,
      fetcher,
      now: () => now,
      online: () => online,
    });
    await Promise.all([sync.refresh(), sync.refresh()]);
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(disk.size).toBe(4);
    const before = structuredClone(disk.get("wildfires"));
    mode = "invalid";
    now += 300000;
    await sync.refresh();
    expect(sync.getSnapshot().wildfires).toMatchObject({
      state: "stale",
      lastSuccessfulAt: stamp(),
      value: { count: 0 },
    });
    expect(disk.get("wildfires")).toEqual(before);
    online = false;
    await sync.refresh();
    expect(fetcher).toHaveBeenCalledTimes(8);
    const reopen = createOfficialSync({
      storage,
      fetcher,
      now: () => now,
      online: () => online,
    });
    await reopen.restore();
    expect(reopen.getSnapshot().wildfires).toMatchObject({
      offline: true,
      state: "cached",
      lastSuccessfulAt: stamp(),
      value: { count: 0 },
    });
    now += 21600000;
    reopen.tick();
    expect(reopen.getSnapshot().wildfires).toMatchObject({
      state: "expired",
      value: null,
    });
  });
});

it("opens online, refreshes on reconnection and foreground, polls only while visible, and stops on unmount", async () => {
  vi.useFakeTimers();
  let connected = true;
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  const read = vi.fn(async (url) => {
    const key = url.split("/").at(-2);
    return { ok: true, text: async () => JSON.stringify(collection(key)) };
  });
  const storage = {
    read: async () => null,
    write: async (key, s, t) => mergeSuccessful(key, null, s, t),
  };
  const sync = createOfficialSync({
    storage,
    fetcher: read,
    now: () => start,
    online: () => connected,
  });
  const stop = sync.start(),
    stopSecond = sync.start();
  const settle = async () => {
    await vi.advanceTimersByTimeAsync(0);
  };
  try {
    await settle();
    expect(read).toHaveBeenCalledTimes(4);
    connected = false;
    window.dispatchEvent(new Event("offline"));
    await settle();
    expect(sync.getSnapshot().alerts.offline).toBe(true);
    connected = true;
    window.dispatchEvent(new Event("online"));
    await settle();
    expect(read).toHaveBeenCalledTimes(8);
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(300000);
    expect(read).toHaveBeenCalledTimes(8);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
    expect(read).toHaveBeenCalledTimes(12);
    await vi.advanceTimersByTimeAsync(300000);
    expect(read).toHaveBeenCalledTimes(16);
    await sync.refresh();
    expect(read).toHaveBeenCalledTimes(20);
    stop();
    stopSecond();
    await vi.advanceTimersByTimeAsync(300000);
    expect(read).toHaveBeenCalledTimes(20);
  } finally {
    stop();
    stopSecond();
    hidden.mockRestore();
    vi.useRealTimers();
  }
});

it("times out a stalled request body, performs one deferred retry and retains the prior timestamp", async () => {
  vi.useFakeTimers();
  const signals = [];
  const storage = {
    read: async (key) => saved(key, key === "wildfires" ? [fire] : []),
    failure: vi.fn(),
  };
  const sync = createOfficialSync({
    storage,
    now: () => start,
    online: () => true,
    fetcher: vi.fn(async (_url, { signal }) => {
      signals.push(signal);
      return { ok: true, text: () => new Promise(() => {}) };
    }),
  });
  const stop = sync.start();
  try {
    await vi.advanceTimersByTimeAsync(40001);
    expect(signals).toHaveLength(4);
    expect(signals.every((s) => s.aborted)).toBe(true);
    expect(sync.getSnapshot().wildfires).toMatchObject({
      state: "stale",
      lastSuccessfulAt: stamp(),
      value: { count: 1 },
    });
    await vi.advanceTimersByTimeAsync(120000);
    expect(signals).toHaveLength(8);
    await vi.advanceTimersByTimeAsync(40001);
    expect(storage.failure).toHaveBeenCalledTimes(8);
    await vi.advanceTimersByTimeAsync(50000);
    expect(signals).toHaveLength(8);
  } finally {
    stop();
    vi.useRealTimers();
  }
});
