import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFile } from "node:fs/promises";
import path from "node:path";
import MapPage from "../src/map/MapPage.jsx";

vi.hoisted(() => { SVGSVGElement.prototype.createSVGRect = () => ({}); });

function connect({ notice = null, fail = "" } = {}) {
  vi.stubGlobal("fetch", async (url) => {
    if (fail && url.includes(fail)) throw Error("unavailable");
    const data = url.startsWith("/api/") ? notice : JSON.parse(await readFile(path.join(process.cwd(), "public", url), "utf8"));
    return Response.json(data);
  });
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("keeps the map and searchable resources visible during an active notice", async () => {
  connect({ notice: { id: 5, title: "Exercise notice", message: "Test alert" } });
  render(<MapPage />);
  expect(await screen.findByText(/Evacuation notice · Exercise notice/)).toBeVisible();
  const directory = await screen.findByRole("region", { name: "Resource directory" });
  const input = within(directory).getByRole("searchbox");
  fireEvent.change(input, { target: { value: "water" } });
  const result = await within(directory).findByRole("button", { name: /Drinking water pickup/ });
  expect(within(directory).queryByText("Supply exchange")).toBeNull();
  fireEvent.click(result);
  expect(await screen.findByRole("heading", { name: "Drinking water pickup" })).toBeVisible();
  expect(screen.getByText(/Invented exercise site/)).toBeVisible();
});

it("requests device location only after the user asks and handles denial", async () => {
  connect();
  const locate = vi.fn((ok, fail) => fail({ code: 1 }));
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { geolocation: { getCurrentPosition: locate } }));
  render(<MapPage />);
  const button = await screen.findByRole("button", { name: "Use my location" });
  expect(locate).not.toHaveBeenCalled();
  fireEvent.click(button);
  expect(await screen.findByText(/Location permission was denied/)).toBeVisible();
  expect(screen.getByLabelText("Community")).toBeEnabled();
});

it("distinguishes a failed resource feed from an empty search", async () => {
  connect({ fail: "resources.geojson" });
  render(<MapPage />);
  expect(await screen.findByText("Resource data is unavailable.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Retry data" })).toBeVisible();
});
