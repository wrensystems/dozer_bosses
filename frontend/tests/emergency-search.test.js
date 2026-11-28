import { expect, it } from "vitest";
import {
  findHospitals,
  prepareHospitals,
  readPublishedAssistance,
  confirmedLocations,
} from "../src/map/emergency/directory.js";

const fc = (features) => ({ type: "FeatureCollection", features });
const feature = (id, name, lon, extra = {}) => ({
  type: "Feature",
  id,
  geometry: { type: "Point", coordinates: [lon, 53] },
  properties: {
    name,
    category: "medical",
    subtype: "Hospital",
    sourceClass: "Hospital",
    designation: "public-infrastructure",
    ...extra,
  },
});

it("only accepts explicitly designated hospital references, with distance sorted from the chosen place", () => {
  const results = prepareHospitals(
    fc([
      feature("a", "Nearby hospital", -113.04, { community: "Métis Town" }),
      feature("b", "Far hospital", -118),
    ]),
  );
  expect(
    findHospitals(results, "metis", [-113, 53]).map((x) => x.feature.id),
  ).toEqual(["a"]);
  expect(findHospitals(results, "", [-113, 53])[0].km).toBeCloseTo(2.68, 1);
  expect(() =>
    prepareHospitals(
      fc([feature("x", "Hotel", -113, { designation: "public-listing" })]),
    ),
  ).toThrow();
});

it("distinguishes unavailable from verified zero, filters confirmed records, and drops expired or ordinary sites", () => {
  const now = Date.parse("2026-11-28T12:00Z");
  const base = {
    type: "FeatureCollection",
    state: "fresh",
    retrieved_at: "2026-11-28T11:58Z",
    source: "Example local authority",
    source_url: "https://example.ca/emergency",
    features: [],
    count: 0,
  };
  expect(confirmedLocations(null, now).state).toBe("unavailable");
  expect(confirmedLocations(base, now)).toMatchObject({
    state: "fresh",
    features: [],
  });
  const confirmed = feature("confirmed-1", "Reception centre", -113, {
    designation: "confirmed-emergency",
    category: "shelter",
    verifiedAt: "2026-11-28T11:55Z",
    expiresAt: "2026-11-28T12:01Z",
    rawPrivateRecord: "withheld",
  });
  const data = {
    ...base,
    features: [
      confirmed,
      feature("wrong", "Hotel", -113),
      {
        ...confirmed,
        id: "expired",
        properties: { ...confirmed.properties, expiresAt: "2026-11-28T11:59Z" },
      },
    ],
    count: 3,
  };
  const snapshot = confirmedLocations(data, now);
  expect(snapshot.features.map((x) => x.id)).toEqual(["confirmed-1"]);
  expect(snapshot.features[0].properties.rawPrivateRecord).toBeUndefined();
  expect(confirmedLocations(data, now + 61000).features).toHaveLength(0);
  expect(confirmedLocations({ ...data, count: 6 }, now).state).toBe(
    "unavailable",
  );
  expect(confirmedLocations({ ...data, state: "stale" }, now).state).toBe(
    "stale",
  );
});

it("only adapts published approximate, in-date community support without enabling the future feed", () => {
  const time = Date.parse("2026-11-28T12:00Z");
  const record = feature("support:1", "Display name", -113, {
    category: "mobility",
    kind: "offer",
    published: true,
    simulated: false,
    approximationRadiusM: 1000,
    approximationMethod: "community-centroid",
    updatedAt: "2026-11-28T10:00Z",
    expiresAt: "2026-11-29T00:00Z",
    verificationStatus: "unverified",
    availability: "offered",
    privateContact: "excluded",
  });
  const read = (features) => readPublishedAssistance(fc(features), time);
  expect(read([record])[0].properties).toMatchObject({
    designation: "community-assistance",
    category: "mobility",
  });
  expect(read([record])[0].properties.privateContact).toBeUndefined();
  expect(
    read([
      { ...record, properties: { ...record.properties, simulated: true } },
    ]),
  ).toHaveLength(0);
  expect(
    read([
      { ...record, properties: { ...record.properties, category: "fuel" } },
    ]),
  ).toHaveLength(0);
});
