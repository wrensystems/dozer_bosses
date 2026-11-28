import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import Reports from "../src/map/emergency/Reports.jsx";
import Details from "../src/map/emergency/Details.jsx";
import { visibleFeed } from "../src/map/province/data.js";

afterEach(cleanup);
const retrieved_at = "2026-11-28T12:00:00Z";
const empty = {
  state: "cached",
  value: { features: [], retrieved_at, source: "Alberta" },
};
it("keeps healthy zero, unavailable and stale source outcomes separate", () => {
  render(
    <Reports
      feeds={{
        wildfires: empty,
        perimeters: { value: null, state: "unavailable" },
        alerts: { ...empty, state: "stale" },
        orders: empty,
      }}
      refresh={vi.fn()}
      select={vi.fn()}
    />,
  );
  expect(screen.getByTestId("report-wildfires")).toHaveTextContent("0");
  expect(screen.getByTestId("report-wildfires").parentElement).toHaveTextContent("Cached · none reported");
  expect(screen.getByTestId("report-perimeters")).toHaveTextContent("—");
  expect(
    screen.getByTestId("report-perimeters").parentElement,
  ).toHaveTextContent("Unavailable");
  expect(screen.getByTestId("report-alerts").parentElement).toHaveTextContent(
    "Stale",
  );
});
it("retains an official order with no published expiry only for the lifetime of its snapshot", () => {
  const order = {
    properties: { area_role: "order_boundary", expires_at: null },
  };
  const value = { state: "cached", value: { features: [order], retrieved_at } };
  expect(
    visibleFeed(value, Date.parse(retrieved_at) + 60000, true).value.features,
  ).toEqual([order]);
  expect(
    visibleFeed(value, Date.parse(retrieved_at) + 21600000, true).state,
  ).toBe("unavailable");
});
it("shows source date separately from verification and omits broken contact actions", () => {
  const feature = {
    id: "osm1",
    geometry: { type: "Point", coordinates: [-113, 53] },
    properties: {
      name: "Community Hospital",
      category: "medical",
      subtype: "Hospital",
      source: "Statistics Canada ODHF",
      designation: "public-infrastructure",
      sourceUpdatedAt: "2020-01-01",
      website: "javascript:void(0)",
      phone: "unknown",
    },
  };
  render(
    <Details
      item={{ feature, kind: "infrastructure" }}
      km={12.5}
      focus={vi.fn()}
      back={vi.fn()}
    />,
  );
  expect(screen.getByText("Public infrastructure")).toBeVisible();
  expect(
    screen.getByText("Availability last verified").nextElementSibling,
  ).toHaveTextContent("Unknown");
  expect(
    screen.getByText("Directory record updated").nextElementSibling,
  ).toHaveTextContent("2020-01-01");
  expect(screen.getByText(/12.5 km · straight-line/)).toBeVisible();
  expect(
    screen.queryByRole("link", { name: /Listed website|Call/ }),
  ).toBeNull();
  expect(
    screen.getByRole("link", { name: /External navigation/ }),
  ).toHaveAttribute("href", expect.stringContaining("destination=53%2C-113"));
});
