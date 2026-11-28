import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import FeatureProfile from "../src/map/province/FeatureProfile.jsx";

function researchFile(name) {
  return JSON.parse(readFileSync("public/map-data/alberta/research/" + name, "utf8"));
}

afterEach(cleanup);

it("shows the actual Jasper event sample, geographic role and credited province-wide attention", () => {
  const records = researchFile("communities.geojson").features;
  const jasper = records.find(f => f.properties.name === "Jasper");
  const context = researchFile("context.json");
  const data = {
    context,
    layers: { communities: records, healthcare: [], wildfires: [], history: [] },
    status: { healthcare: { state: "ready" }, wildfires: { state: "unavailable" }, history: { state: "ready" } },
  };
  render(<FeatureProfile item={{ kind: "communities", feature: jasper }} data={data} year={2024} select={vi.fn()} back={vi.fn()} />);
  expect(screen.getByText(/125 sampled records across the whole event/)).toBeVisible();
  expect(screen.getByText(/122 met the study’s aid-bearing criteria/)).toBeVisible();
  expect(screen.getByText(/0-25km/)).toBeVisible();
  expect(screen.getByText(/Current wildfire report unavailable/)).toBeVisible();
  expect(screen.getByText(/109 daily Alberta-wide observations/)).toBeInTheDocument();
  expect(screen.getByText("Google Trends").closest("a")).toHaveAttribute("href", "https://trends.google.com/trends/");
});
