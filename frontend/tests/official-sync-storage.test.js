import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SOURCES, officialSnapshot } from "../src/map/offline/syncModel.js";
import {
  officialStorage,
  OFFICIAL_DB,
} from "../src/map/offline/syncStorage.js";

const base = Date.parse("2026-11-28T12:00:00Z");
const stamp = (t) => new Date(base + t).toISOString();
function sample(offset, features = []) {
  return officialSnapshot(
    "wildfires",
    {
      type: "FeatureCollection",
      count: features.length,
      state: "fresh",
      features,
      retrieved_at: stamp(offset),
      checked_at: stamp(offset),
      source_updated_at: null,
      ...SOURCES.wildfires,
    },
    base + offset,
  );
}
beforeEach(() => vi.stubGlobal("indexedDB", new IDBFactory()));
afterEach(() => vi.unstubAllGlobals());

it("commits competing browser writers atomically and keeps failure metadata ordered", async () => {
  const first = sample(0),
    second = sample(1000);
  await Promise.all([
    officialStorage.write("wildfires", second, base + 1000),
    officialStorage.write("wildfires", first, base + 2000),
  ]);
  let row = await officialStorage.read("wildfires");
  expect(row.snapshot.retrieved_at).toBe(stamp(1000));
  expect(row.lastSuccessfulAt).toBe(stamp(1000));
  await officialStorage.failure("wildfires", base + 3000);
  await officialStorage.failure("wildfires", base + 500);
  row = await officialStorage.read("wildfires");
  expect(row.failedAt).toBe(stamp(3000));
  expect(row.lastSuccessfulAt).toBe(stamp(1000));
  await officialStorage.write("wildfires", sample(4000), base + 4000);
  expect((await officialStorage.read("wildfires")).failedAt).toBeNull();
  expect(await indexedDB.databases()).toEqual([
    { name: OFFICIAL_DB, version: 1 },
  ]);
});

it("rejects private source keys and leaves the last snapshot intact after failed validation or stale fallback", async () => {
  await officialStorage.write("wildfires", sample(0), base);
  const before = await officialStorage.read("wildfires");
  await expect(
    officialStorage.write("notices", sample(1000), base + 1000),
  ).rejects.toThrow();
  await expect(
    officialStorage.write(
      "wildfires",
      { ...sample(1000), state: "stale" },
      base + 1000,
    ),
  ).rejects.toThrow();
  await expect(
    officialStorage.write(
      "wildfires",
      { ...sample(1000), count: 2 },
      base + 1000,
    ),
  ).rejects.toThrow();
  expect(await officialStorage.read("wildfires")).toEqual(before);
});
