import { expect, it } from "vitest";
import { readFileSync } from "node:fs";

const directory = (file) =>
  JSON.parse(readFileSync("public/map-data/alberta/reference/" + file, "utf8"))
    .features;

it("publishes the provider-classified hospital subset only as optional infrastructure", () => {
  const all = directory("healthcare.geojson");
  const expected = all.filter(
    ({ properties: p }) =>
      p.classification === "Hospital" &&
      p.sourceClass?.toLowerCase() === "hospital",
  );
  const reference = directory("infrastructure.geojson");
  expect(expected.length).toBeGreaterThan(0);
  expect(reference.map((f) => f.id)).toEqual(expected.map((f) => f.id));
  for (const { properties: p } of reference) {
    expect(p.designation).toBe("public-infrastructure");
    expect(p.availability).toBe("unknown");
  }
});
