import { expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { loadRegion, searchResources, readAid } from "../src/map/data.js";

const base = "/map-data/fort-mcmurray/";
async function read(url) {
  return JSON.parse(await readFile(path.join(process.cwd(), "public", url), "utf8"));
}

it("loads named communities separately from demonstration sites and supports offline search", async () => {
  const region = await loadRegion({ read });
  expect(region.errors).toEqual([]);
  expect(region.layers.communities.features.map(f => f.properties.name)).toContain("Fort McMurray");
  const matches = searchResources(region.layers.resources.features, " WATER ", "IABUQ");
  expect(matches.length).toBeGreaterThan(0);
  expect(matches.every(f => f.properties.simulated && f.properties.communityId === "IABUQ")).toBe(true);
});

it("keeps usable layers when one dataset fails", async () => {
  const region = await loadRegion({ read: url => url.endsWith("fires.geojson") ? Promise.reject(Error("offline")) : read(url) });
  expect(region.errors).toContain("fires");
  expect(region.layers.communities.features.length).toBeGreaterThan(0);
});

it("rejects schema or region mismatches and removes expired requests", async () => {
  const feed = await read(base + "aid.geojson");
  expect(() => readAid({ ...feed, schemaVersion: 999 }, feed.regionId)).toThrow();
  expect(() => readAid(feed, "other-region")).toThrow();
  const now = Date.parse(feed.asOf);
  expect(readAid(feed, feed.regionId, now).features.length).toBeGreaterThan(0);
  expect(readAid(feed, feed.regionId, Date.parse(feed.expiresAt) + 1).features).toHaveLength(0);
});

it("exposes only the public request properties, even if a producer adds a private field", async () => {
  const feed = await read(base + "aid.geojson");
  feed.features[0].properties.phone = "private";
  const result = readAid(feed, feed.regionId, Date.parse(feed.asOf));
  expect(result.features[0].properties).not.toHaveProperty("phone");
  expect(result.features[0].properties.approximationRadiusM).toBeGreaterThan(0);
});

it("accepts Django's empty successful notice response and rejects malformed JSON", async () => {
  const { fetchPublicJSON } = await import("../src/map/data.js");
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 200 }))
    .mockResolvedValueOnce(new Response("<html>unexpected fallback</html>", { status: 200 })));
  try {
    await expect(fetchPublicJSON("/api/notices/active/")).resolves.toBeNull();
    await expect(fetchPublicJSON("/api/notices/active/")).rejects.toThrow();
  } finally { vi.unstubAllGlobals(); }
});

it("keeps an unlocated resource searchable without accepting invalid point coordinates", async () => {
  const withGeometry = geometry => async url => {
    const data = await read(url);
    if (url.endsWith("resources.geojson")) data.features[0].geometry = geometry;
    return data;
  };
  const region = await loadRegion({ read: withGeometry(null) });
  expect(searchResources(region.layers.resources.features, "supply pickup", "")).toHaveLength(1);
  const broken = await loadRegion({ read: withGeometry({ type: "Point", coordinates: [56, 500] }) });
  expect(broken.errors).toContain("resources");
});

it("rejects unusable basemap bounds before mounting the map", async () => {
  const badManifest = async url => {
    const data = await read(url);
    if (url.endsWith("manifest.json")) data.basemap.bounds = [[90, 200], [10, 40]];
    return data;
  };
  await expect(loadRegion({ read: badManifest })).rejects.toThrow(/manifest/i);
});
