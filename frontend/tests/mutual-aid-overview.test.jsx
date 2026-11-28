import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import MutualAidOverview from "../src/pages/admin/MutualAidOverview.jsx";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it("filters coordination totals by public community and category", async () => {
  const fetch = vi.fn(async () => Response.json({
    communities: ["Jasper"], categories: ["food"], priority_distribution: {high: 1},
    available_providers: 2, remaining_capacity: 8, offers_without_capacity: 1,
    confirmed_categories: 1, partially_fulfilled_requests: 1, awaiting_resolution: 0, resolved_requests: 1,
    outstanding_requests: [{id: 5, community:"Jasper", priority:"high", remaining_categories:["food"]}],
  }));
  vi.stubGlobal("fetch", fetch);
  render(<MutualAidOverview />);
  expect(await screen.findByText("Outstanding requests · 1")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Community"),{target:{value:"Jasper"}});
  await waitFor(() => expect(fetch.mock.lastCall[0]).toContain("community=Jasper"));
  fireEvent.change(await screen.findByLabelText("Category"),{target:{value:"food"}});
  await waitFor(() => expect(fetch.mock.lastCall[0]).toContain("community=Jasper&category=food"));
  expect(await screen.findByText("Available providers · 2")).toBeVisible();
});
