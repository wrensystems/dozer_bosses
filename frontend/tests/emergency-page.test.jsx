import React from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SOURCES } from "../src/map/offline/syncModel.js";
import EmergencyPage from "../src/map/emergency/EmergencyPage.jsx";

const renderer = vi.hoisted(() => ({ fail: false }));
vi.mock("../src/map/emergency/EmergencyCanvas.jsx", () => ({
  default: ({ resources, assistance, currentAid = [], wildfires, alerts, focus }) => {
    if (renderer.fail) throw new Error("Renderer unavailable");
    return (
      <div
        data-testid="canvas-counts"
        data-assistance-ids={assistance.map((f) => f.id).join(",")}
        data-current-aid-ids={currentAid.map((f) => f.id).join(",")}
        data-focus-id={focus?.feature?.id || ""}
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

const request = {
  ...item,
  id: "request-27",
  properties: {
    kind: "request",
    id: 27,
    provider_type: "individual",
    provider_name: "",
    aid_types: ["water", "food"],
    priority: "high",
    priority_source: "automatic",
    availability: null,
  },
};
const offer = {
  ...item,
  id: "offer-31",
  properties: {
    kind: "offer",
    id: 31,
    provider_type: "business",
    provider_name: "Valley Market",
    aid_types: ["transportation"],
    priority: "unclassified",
    priority_source: null,
    availability: "available_now",
  },
};
const aidResponse = (...features) =>
  Response.json({ type: "FeatureCollection", features });

function mockSources({ failHospital = false, fire = null, readAid = () => aidResponse() } = {}) {
  const read = vi.fn(async (url, options) => {
    if (url === "/api/mutual-aid/map/") return readAid(options);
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
  ).toEqual(["wildfires", "alerts", "current-aid"]);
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

it("filters current aid features by the API categories and shows available provider details", async () => {
  const read = mockSources({ readAid: () => aidResponse(request, offer) });
  render(<EmergencyPage />);
  const current = screen.getByRole("region", { name: "Current assistance" });
  const canvas = screen.getByTestId("canvas-counts");
  expect(await within(current).findByRole("button", { name: /Assistance request #27/ })).toBeVisible();
  expect(canvas).toHaveAttribute("data-current-aid-ids", "request-27,offer-31");
  expect(read).toHaveBeenCalledWith("/api/mutual-aid/map/", expect.objectContaining({
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
  }));
  fireEvent.click(within(current).getByRole("button", { name: /^Offers / }));
  expect(within(current).queryByRole("button", { name: /Assistance request #27/ })).toBeNull();
  expect(screen.getByTestId("canvas-counts")).toHaveAttribute("data-current-aid-ids", "offer-31");
  fireEvent.click(within(current).getByRole("button", { name: /^All / }));
  fireEvent.click(within(current).getByText("Filter current assistance"));
  fireEvent.click(within(current).getByRole("button", { name: "Water" }));
  expect(canvas).toHaveAttribute("data-current-aid-ids", "request-27");
  expect(within(current).queryByRole("button", { name: /Valley Market/ })).toBeNull();
  fireEvent.click(within(current).getByRole("button", { name: "Water" }));
  fireEvent.click(within(current).getByRole("button", { name: /Valley Market/ }));
  expect(screen.getByRole("heading", { name: "Valley Market" })).toBeVisible();
  expect(screen.getByText("Local business")).toBeVisible();
  expect(screen.getByText("Available now")).toBeVisible();
  expect(screen.getByText("Submitted · Unverified")).toBeVisible();
  expect(screen.getByRole("link", { name: "Open on Mutual Aid" })).toHaveAttribute("href", "/mutual-aid?aid=offer-31");
});

it("locates an assistance deep link and clears its selection when the refreshed projection removes it", async () => {
  const readAid = vi.fn().mockResolvedValueOnce(aidResponse(request)).mockResolvedValueOnce(aidResponse());
  mockSources({ readAid });
  render(<EmergencyPage aidId="request-27" />);
  expect(await screen.findByRole("heading", { name: "Assistance request #27" })).toBeVisible();
  const canvas = screen.getByTestId("canvas-counts");
  expect(canvas).toHaveAttribute("data-focus-id", "request-27");
  expect(screen.getByText("Provisional priority · high")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Refresh current assistance" }));
  expect(await screen.findByText("This assistance listing is no longer available on the map.")).toBeVisible();
  expect(canvas).toHaveAttribute("data-current-aid-ids", "");
  expect(canvas).toHaveAttribute("data-focus-id", "");
  expect(screen.queryByText("Provisional priority · high")).toBeNull();
});

it("clears live map features during refresh, offline, and after a failed refresh", async () => {
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  let finishRefresh;
  const readAid = vi.fn()
    .mockResolvedValueOnce(aidResponse(offer))
    .mockImplementationOnce(() => new Promise((resolve) => { finishRefresh = resolve; }))
    .mockResolvedValueOnce(aidResponse(offer))
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  mockSources({ readAid });
  render(<EmergencyPage />);
  await screen.findByRole("button", { name: /Valley Market/ });
  const canvas = screen.getByTestId("canvas-counts");
  act(() => window.dispatchEvent(new Event("focus")));
  expect(canvas).toHaveAttribute("data-current-aid-ids", "");
  online.mockReturnValue(false);
  act(() => window.dispatchEvent(new Event("offline")));
  expect(screen.getByText("Current assistance is unavailable offline.")).toBeVisible();
  await act(async () => finishRefresh(aidResponse(offer)));
  expect(canvas).toHaveAttribute("data-current-aid-ids", "");
  online.mockReturnValue(true);
  act(() => window.dispatchEvent(new Event("online")));
  await screen.findByRole("button", { name: /Valley Market/ });
  act(() => document.dispatchEvent(new Event("visibilitychange")));
  expect(await screen.findByText("Current assistance could not be loaded.")).toBeVisible();
  expect(canvas).toHaveAttribute("data-current-aid-ids", "");
});

it("revalidates live availability after restoring a page and while it stays open", async () => {
  vi.useFakeTimers();
  try {
    const readAid = vi.fn()
      .mockResolvedValueOnce(aidResponse(offer))
      .mockResolvedValueOnce(aidResponse(offer))
      .mockResolvedValueOnce(aidResponse());
    mockSources({ readAid });
    render(<EmergencyPage />);
    await act(async () => {});
    const canvas = screen.getByTestId("canvas-counts");
    expect(canvas).toHaveAttribute("data-current-aid-ids", "offer-31");
    act(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
    expect(canvas).toHaveAttribute("data-current-aid-ids", "");
    await act(async () => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    expect(canvas).toHaveAttribute("data-current-aid-ids", "offer-31");
    await act(async () => vi.advanceTimersByTimeAsync(60000));
    expect(canvas).toHaveAttribute("data-current-aid-ids", "");
  } finally {
    vi.useRealTimers();
  }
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
