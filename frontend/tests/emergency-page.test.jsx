import React from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SOURCES } from "../src/map/offline/syncModel.js";
import EmergencyPage from "../src/map/emergency/EmergencyPage.jsx";

const renderer = vi.hoisted(() => ({ fail: false }));
vi.mock("../src/map/emergency/EmergencyCanvas.jsx", () => ({
  default: ({ resources, assistance, wildfires, alerts }) => {
    if (renderer.fail) throw new Error("Renderer unavailable");
    return (
      <div
        data-testid="canvas-counts"
        data-assistance-ids={assistance.map((f) => f.id).join(",")}
      >
        {[resources.length, wildfires.length, alerts.length].join(",")}
      </div>
    );
  },
}));
afterEach(() => {
  cleanup();
  renderer.fail = false;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const item = {
  type: "Feature",
  id: "odhf:test",
  geometry: { type: "Point", coordinates: [-113, 53] },
  properties: {
    name: "Example Hospital",
    category: "medical",
    subtype: "Hospital",
    sourceClass: "Hospital",
    designation: "public-infrastructure",
    availability: "unknown",
    source: "Statistics Canada ODHF",
  },
};

function mockSources({ failHospital = false, fire = null } = {}) {
  const read = vi.fn(async (url) => {
    let data = { type: "FeatureCollection", features: [] };
    if (url.includes("notices")) data = null;
    if (url.includes("/feeds/")) {
      const features = url.includes("/wildfires/") && fire ? [fire] : [];
      data = {
        ...data,
        ...SOURCES[url.split("/").at(-2)],
        checked_at: new Date().toISOString(),
        source_updated_at: url.includes("/alerts/")
          ? new Date().toISOString()
          : null,
        features,
        count: features.length,
        state: "fresh",
        retrieved_at: new Date().toISOString(),
      };
    }
    if (url.endsWith("/infrastructure.geojson")) {
      if (failHospital) throw new Error("offline");
      data.features = [item];
    }
    return { ok: true, text: async () => JSON.stringify(data) };
  });
  vi.stubGlobal("fetch", read);
  return read;
}

it("loads only current reports and places on entry and keeps assistance categories independent of hospitals", async () => {
  const fire = {
    ...item,
    id: "ab-fire-0-1",
    properties: {
      name: "Official test fire",
      incident_id: "TEST-1",
      source_layer: 0,
      status: "Being Held",
    },
  };
  const read = mockSources({ fire });
  render(<EmergencyPage />);
  await waitFor(() =>
    expect(screen.getByTestId("canvas-counts")).toHaveTextContent("0,1,0"),
  );
  expect(
    screen
      .getAllByRole("button", { pressed: true })
      .map((b) => b.dataset.filter),
  ).toEqual(["wildfires", "alerts"]);
  expect(screen.getByTestId("assistance-status")).toHaveTextContent(
    "Assistance coverage unavailable",
  );
  fireEvent.click(screen.getByText("Filter assistance"));
  const categories = screen.getByRole("group", {
    name: "Assistance categories",
  });
  const buttons = [...categories.querySelectorAll("button[data-assistance]")];
  expect(buttons).toHaveLength(11);
  expect(buttons.every((b) => b.getAttribute("aria-pressed") === "false")).toBe(
    true,
  );
  buttons.forEach((b) => fireEvent.click(b));
  expect(
    read.mock.calls.some(([u]) =>
      /resources\/|infrastructure\.geojson|research\/|assistance\/|healthcare\.geojson/.test(
        u,
      ),
    ),
  ).toBe(false);
  expect(screen.getByTestId("canvas-counts")).toHaveTextContent("0,1,0");
  fireEvent.click(screen.getByRole("button", { name: "Hospital reference" }));
  const hospital = await screen.findByRole("button", {
    name: /Example Hospital/,
  });
  expect(screen.getByTestId("canvas-counts")).toHaveTextContent("1,1,0");
  fireEvent.click(hospital);
  expect(screen.getByText("Public infrastructure")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Hospital reference" }));
  expect(screen.queryByTestId("em-details")).toBeNull();
  expect(screen.getByTestId("canvas-counts")).toHaveTextContent("0,1,0");
});

it("keeps official information and optional hospital search usable when map rendering fails", async () => {
  renderer.fail = true;
  vi.spyOn(console, "error").mockImplementation(() => {});
  const read = mockSources();
  render(<EmergencyPage />);
  expect(screen.getByText(/Interactive map unavailable/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Hospital reference" }));
  fireEvent.change(
    await screen.findByRole("searchbox", { name: "Search hospital reference" }),
    { target: { value: "example" } },
  );
  fireEvent.click(
    await screen.findByRole("button", { name: /Example Hospital/ }),
  );
  expect(screen.getByText("Public infrastructure")).toBeVisible();
  expect(read.mock.calls.some(([u]) => /resources\/|research\//.test(u))).toBe(
    false,
  );
});

it("reports unavailable hospital reference separately from assistance source coverage", async () => {
  mockSources({ failHospital: true });
  render(<EmergencyPage />);
  fireEvent.click(screen.getByRole("button", { name: "Hospital reference" }));
  expect(
    await screen.findByText("Hospital reference unavailable."),
  ).toBeVisible();
  expect(screen.getByTestId("assistance-status")).toHaveTextContent(
    "Assistance coverage unavailable",
  );
});

it("shows and filters only independently confirmed locations from a supplied public snapshot", async () => {
  mockSources();
  const now = Date.now();
  const makeItem = (category, name) => ({
    ...item,
    id: category,
    properties: {
      name,
      category,
      designation: "confirmed-emergency",
      verifiedAt: new Date(now - 120000).toISOString(),
    },
  });
  const snapshot = {
    type: "FeatureCollection",
    state: "fresh",
    count: 2,
    retrieved_at: new Date(now - 60000).toISOString(),
    source: "Example local authority",
    source_url: "https://example.ca/emergency",
    features: [
      makeItem("shelter", "Reception centre"),
      makeItem("transport", "Announced shuttle pickup"),
    ],
  };
  render(<EmergencyPage assistanceSnapshot={snapshot} />);
  expect(screen.getByTestId("canvas-counts")).toHaveAttribute(
    "data-assistance-ids",
    "shelter,transport",
  );
  expect(
    await screen.findByRole("button", { name: /Reception centre/ }),
  ).toBeVisible();
  expect(
    screen.getByRole("button", { name: /Announced shuttle pickup/ }),
  ).toBeVisible();
  fireEvent.click(screen.getByText("Filter assistance"));
  fireEvent.click(
    screen.getByRole("button", { name: "Shelter and accommodation" }),
  );
  expect(
    screen.queryByRole("button", { name: /Announced shuttle pickup/ }),
  ).toBeNull();
  expect(screen.getByTestId("canvas-counts")).toHaveAttribute(
    "data-assistance-ids",
    "shelter",
  );
  fireEvent.click(screen.getByRole("button", { name: /Reception centre/ }));
  expect(screen.getByText("Confirmed emergency assistance")).toBeVisible();
});
