import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFile } from "node:fs/promises";
import path from "node:path";
import AtlasWorkspace from "../src/map/AtlasWorkspace.jsx";

const canvas = vi.hoisted(() => vi.fn(() => null));
vi.mock("../src/map/emergency/EmergencyCanvas.jsx", () => ({ default: canvas }));

const listing = {
  type: "Feature", id: "request-1", geometry: { type: "Point", coordinates: [-118.1, 52.9] },
  properties: {
    kind: "request", id: 1, provider_type: "individual", provider_name: "", aid_types: ["shelter"],
    priority: "high", priority_source: "staff", availability: null,
  },
};

function connect() {
  let features = [listing];
  const fetch = vi.fn(async (url) => {
    if (url === "/api/demo/jasper/mutual-aid/map/") {
      return Response.json({ type: "FeatureCollection", features });
    }
    if (url === "/api/demo/jasper/notices/public/") return Response.json({
      id: 1, title: "Exercise notice", area_polygon: [[52.8, -118], [52.9, -118], [52.8, -118.2]],
    });
    if (url === "/api/demo/jasper/scenario/") return Response.json({
      title: "Jasper 2024 demonstration",
      incident: { title: "Jasper wildfire exercise", status: "Evacuation exercise", simulated: true },
      notice: { title: "Exercise notice", message: "This is a simulated evacuation." },
    });
    if (url.startsWith("/api/")) throw new Error(`Unexpected map API ${url}`);
    return Response.json(JSON.parse(await readFile(path.join(process.cwd(), "public", url), "utf8")));
  });
  vi.stubGlobal("fetch", fetch);
  return { fetch, clearListings: () => { features = []; } };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  canvas.mockClear();
  history.replaceState({}, "", "/");
});

it("deep-links to a simulated listing with archived Jasper geography, without querying live feeds", async () => {
  history.replaceState({}, "", "/map/?scenario=jasper-2024&aid=request-1");
  const { fetch } = connect();
  render(<AtlasWorkspace />);

  expect(await screen.findByText("Exercise evacuation notice · Exercise notice")).toBeVisible();
  expect(await screen.findByRole("link", { name: "Open on Mutual Aid" })).toHaveAttribute(
    "href", "/mutual-aid?scenario=jasper-2024&aid=request-1",
  );

  await waitFor(() => {
    const { perimeters, currentAid } = canvas.mock.lastCall[0];
    expect(perimeters).toHaveLength(1);
    expect(perimeters[0].properties.gid).toBe("2024_451");
    expect(currentAid[0].id).toBe("request-1");
  });
  fireEvent.click(screen.getByRole("button", { name: /Back to results/ }));
  fireEvent.click(await screen.findByText("Historical hosts"));
  expect(await screen.findByRole("button", { name: /Hinton/ })).toBeVisible();
  expect(fetch.mock.calls.filter(([url]) => url.startsWith("/api/")).map(([url]) => url)).toEqual(
    expect.arrayContaining(["/api/demo/jasper/mutual-aid/map/", "/api/demo/jasper/scenario/"]),
  );
  expect(fetch.mock.calls.some(([url]) => url.startsWith("/api/") && !url.startsWith("/api/demo/"))).toBe(false);
});

it("removes simulated markers immediately on going offline and retains the historical geography", async () => {
  history.replaceState({}, "", "/map/?scenario=jasper-2024&aid=request-1");
  connect();
  render(<AtlasWorkspace />);
  await screen.findByRole("link", { name: "Open on Mutual Aid" });
  await waitFor(() => expect(canvas.mock.lastCall[0].perimeters).toHaveLength(1));

  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  act(() => window.dispatchEvent(new Event("offline")));

  expect(await screen.findByText("Simulated assistance is unavailable offline.")).toBeVisible();
  expect(screen.queryByRole("link", { name: "Open on Mutual Aid" })).toBeNull();
  expect(canvas.mock.lastCall[0].currentAid).toEqual([]);
  expect(canvas.mock.lastCall[0].perimeters).toHaveLength(1);
});

it("polls for board changes and clears a removed deep-linked listing", async () => {
  history.replaceState({}, "", "/map/?scenario=jasper-2024&aid=request-1");
  const { clearListings } = connect();
  render(<AtlasWorkspace />);
  await screen.findByRole("link", { name: "Open on Mutual Aid" });
  clearListings();

  expect(await screen.findByText("This assistance listing is no longer available on the map.", {}, { timeout: 4000 })).toBeVisible();
  expect(canvas.mock.lastCall[0].currentAid).toEqual([]);
});
