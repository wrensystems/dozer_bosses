import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { readFile } from "node:fs/promises";
import path from "node:path";
import ProvincePage from "../src/map/province/ProvincePage.jsx";

const canvas = vi.hoisted(() => vi.fn(() => null));
vi.mock("../src/map/province/ProvinceCanvas.jsx", () => ({ default: canvas }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  canvas.mockClear();
});

function connect(unavailable) {
  const fetch = vi.fn(async (url) => {
    if (url === unavailable) return new Response("", { status: 503 });
    if (url.startsWith("/api/")) return Response.json(null);
    const file = path.join(process.cwd(), "public", url);
    return Response.json(JSON.parse(await readFile(file, "utf8")));
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

const cases = [
  ["ab_2024_jasper", "July–October 2024", 65, 5, 2, 125, 122],
  ["ab_2024_fortmcmurray", "May–June 2024", 137, 1, 3, 2, 2],
  ["ab_2023_spring", "May–July 2023", 263, 14, 11, 15, 15],
  ["ab_2025_north", "May–August 2025", 110, 6, 1, 5, 4],
];

it("switches actual source windows, retains event-specific roles and provides the separate season archive", async () => {
  const fetch = connect();
  render(<ProvincePage />);
  const picker = screen.getByTestId("historical-event");
  for (const [id, window, count, evacuated, host, samples, aid] of cases) {
    fireEvent.change(picker, { target: { value: id } });
    expect(await screen.findByText(new RegExp(window))).toBeVisible();
    await waitFor(() => {
      const { layers, eventId } = canvas.mock.lastCall[0];
      expect(eventId).toBe(id);
      expect(layers.archivedArea).toHaveLength(count);
      expect(
        layers.archivedArea.every((f) => f.properties.events.includes(id)),
      ).toBe(true);
      for (const [role, n] of [
        ["evacuated", evacuated],
        ["host", host],
      ]) {
        expect(
          layers.communities.filter((f) =>
            f.properties.events.some(
              (e) => e.eventId === id && e.role === role,
            ),
          ),
        ).toHaveLength(n);
      }
    });
    expect(screen.getByTestId("event-assistance")).toHaveTextContent(
      aid + " of " + samples + " sampled records",
    );
  }
  expect(fetch.mock.calls.some(([url]) => url.includes("/fires-"))).toBe(false);
  fireEvent.change(picker, { target: { value: "season-archive" } });
  expect(screen.getByTestId("year")).toBeVisible();
  fireEvent.change(screen.getByTestId("year"), { target: { value: "2022" } });
  await waitFor(() =>
    expect(
      fetch.mock.calls.some(([url]) => url.endsWith("/fires-2022.geojson")),
    ).toBe(true),
  );
});

it("shows supported bands and leaves unmatched points off the map", async () => {
  connect();
  render(<ProvincePage />);
  const register = await screen.findByTestId("event-communities");
  const hosts = within(register).getByText("Historical hosts");
  fireEvent.click(hosts);
  await waitFor(() =>
    expect(within(register).getByText("McBride")).toBeInTheDocument(),
  );
  expect(
    within(register).queryByRole("button", { name: /McBride/ }),
  ).not.toBeInTheDocument();
  const hinton = within(register).getByRole("button", { name: /Hinton/ });
  fireEvent.click(hinton);
  expect(screen.getByTestId("event-feature")).toHaveTextContent(
    "Historical host",
  );
  expect(screen.getByTestId("event-feature")).toHaveTextContent(
    "Published distance band to mapped burn · 25–100 km",
  );
  fireEvent.change(screen.getByTestId("historical-event"), {
    target: { value: "ab_2024_fortmcmurray" },
  });
  expect(screen.queryByTestId("event-feature")).not.toBeInTheDocument();
});

it("preserves community research and marks unavailable perimeter geometry", async () => {
  connect("/map-data/alberta/research/perimeters-2024.geojson");
  render(<ProvincePage />);
  expect(
    await screen.findByText(/Historical data incomplete · burned areas/),
  ).toBeVisible();
  expect(
    screen.getByText(/Burned-area coverage is loading or unavailable/),
  ).toBeVisible();
  await waitFor(() =>
    expect(screen.getByTestId("event-summary")).toHaveTextContent(
      "7 mapped representative points",
    ),
  );
  expect(
    screen.queryByText(/0 Alberta burned-area features/),
  ).not.toBeInTheDocument();
});
