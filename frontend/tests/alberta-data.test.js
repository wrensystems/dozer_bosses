import { expect, it } from "vitest";
import {
  prepareFeatures,
  reconcileCommunities,
  nearby,
  searchIndex,
  normalizeFeed,
} from "../src/map/province/data.js";

function point(id, name, lon, lat, props = {}) {
  return {
    type: "Feature",
    id,
    geometry: { type: "Point", coordinates: [lon, lat] },
    properties: { name, ...props },
  };
}
const fc = (features) => ({ type: "FeatureCollection", features });
it("joins research event IDs only to a nearby namesake", () => {
  const places = [
    point("official", "Jasper", -118.08, 52.87),
    point("elsewhere", "Jasper", -113, 55),
  ];
  const research = point("research", "Jasper", -118.081, 52.8702, {
    events: [{ researchId: "R1" }],
  });
  const merged = reconcileCommunities(places, [research]);
  expect(merged).toHaveLength(2);
  expect(
    merged.find((f) => f.id === "official").properties.events[0].researchId,
  ).toBe("R1");
  expect(
    merged.find((f) => f.id === "elsewhere").properties.events,
  ).toBeUndefined();
});
it("rejects invalid coordinates and duplicate feature identifiers", () => {
  expect(() => prepareFeatures(fc([point("bad", "Bad", 53, -113)]))).toThrow();
  const p = point("duplicate", "Town", -114, 53);
  expect(() => prepareFeatures(fc([p, p]))).toThrow();
});
it("finds accented community names and measures approximate straight-line distance", () => {
  const a = point("a", "Métis test", -113, 53);
  const b = point("b", "Clinic", -113, 53.1);
  expect(searchIndex([a], "metis")[0].id).toBe("a");
  expect(nearby(a, [b], 15)[0].km).toBeCloseTo(11.12, 1);
});
it("does not interpret an unavailable official feed as zero reports", () => {
  expect(() => normalizeFeed({ state: "unavailable", ...fc([]) })).toThrow();
  expect(() =>
    normalizeFeed({ state: "fresh", count: 3, ...fc([]) }),
  ).toThrow();
});

it("expires offline alerts and retires the entire stale snapshot after six hours", async () => {
  const { visibleFeed } = await import("../src/map/province/data.js");
  const time = Date.parse("2026-11-28T12:00:00Z");
  const snapshot = {
    state: "stale",
    value: {
      retrieved_at: "2026-11-28T11:00:00Z",
      features: [
        point("old", "Expired", -114, 53, {
          expires_at: "2026-11-28T12:00:00Z",
        }),
        point("new", "Current", -115, 54, {
          expires_at: "2026-11-28T13:00:00Z",
        }),
      ],
    },
  };
  expect(
    visibleFeed(snapshot, time, true).value.features.map((f) => f.id),
  ).toEqual(["new"]);
  expect(visibleFeed(snapshot, time + 5 * 3600000, true).state).toBe(
    "unavailable",
  );
});

it("rejects open polygon rings and collapsed lines before Leaflet receives them", () => {
  const f = point("bad", "Bad", -113, 53);
  for (const geometry of [
    {
      type: "Polygon",
      coordinates: [
        [
          [-113, 53],
          [-113, 54],
          [-112, 54],
          [-112, 53],
        ],
      ],
    },
    { type: "LineString", coordinates: [[-113, 53]] },
  ])
    expect(() => prepareFeatures(fc([{ ...f, geometry }]))).toThrow();
});
