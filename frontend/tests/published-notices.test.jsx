import React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PublishedNotice, usePublishedNotice } from "../src/map/NoticeBanner.jsx";

function Monitor() {
  const result = usePublishedNotice(true);
  return <PublishedNotice result={result} simulated onLocate={() => {}} />;
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });
it("replaces and withdraws a published exercise area and clears stale notices offline", async () => {
  vi.useFakeTimers();
  let notice = { id: 1, title: "West sector", area_polygon: [[1,1],[2,1],[2,2]] };
  const fetch = vi.fn(async () => Response.json(notice));
  vi.stubGlobal("fetch", fetch);
  await act(async () => { render(<Monitor />); });
  expect(screen.getByText(/West sector/)).toBeVisible();
  expect(screen.getByRole("button", { name: /Show evacuation boundary/ })).toBeVisible();
  expect(fetch.mock.calls[0][0]).toBe("/api/demo/jasper/notices/public/");
  expect(fetch.mock.calls[0][1]).toMatchObject({credentials:"omit", cache:"no-store"});
  notice = { id: 2, title: "Townwide", area_polygon: null };
  await act(() => vi.advanceTimersByTimeAsync(3000));
  expect(screen.getByText(/Townwide/)).toBeVisible();
  expect(screen.queryByRole("button")).toBeNull();
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  act(() => window.dispatchEvent(new Event("offline")));
  expect(screen.queryByText(/Townwide/)).toBeNull();
  expect(screen.getByText(/unavailable offline/)).toBeVisible();
  notice = null;
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  await act(async () => window.dispatchEvent(new Event("online")));
  expect(screen.queryByRole("status")).toBeNull();
});
