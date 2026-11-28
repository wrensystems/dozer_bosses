import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../src/App.jsx";
import { setHouseholdToken } from "../src/api/client.js";

function resident(id, overrides = {}) {
  return {
    id, priority: "unclassified", status: "submitted", is_demonstration: false,
    primary_aid_type: "food_water", aid_types: ["food_water", "transportation"],
    description: `Drinking water for household ${id}`, source: null,
    location: { latitude: 53.5, longitude: -113.5 }, created_at: "2026-11-28T12:00:00Z",
    ...overrides,
  };
}

const past = resident(50, {
  status: "historical_demonstration", is_demonstration: true, priority: "high",
  description: "A past request for water.", location: null, created_at: null,
  source: { event_id: "ab_2024_jasper", date_week: "2024-W30" },
});
const reply = (data) => ({ ok: true, status: 200, json: async () => data });

function serve({ current = [], archive = [], notice = null, offers = [], details = {} } = {}) {
  const fetch = vi.fn(async (url) => {
    if (url === "/api/notices/active/") return reply(notice);
    if (url === "/api/requests/?is_demonstration=false") return reply(await current);
    if (url === "/api/requests/?is_demonstration=true") return reply(await archive);
    if (url === "/api/offers/?is_demonstration=false") return reply(offers);
    if (url in details) {
      return details[url] === null ? { ...reply(null), ok: false, status: 404 } : reply(details[url]);
    }
    throw new Error("Unexpected endpoint");
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

function visit(path = "/mutual-aid") {
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

test("the welcome link opens the current board with resident actions and public card information", async () => {
  const fetch = serve({ current: [resident(1, { community: "Secret address", access_token: "private-token" }), past] });
  setHouseholdToken("test-household");
  visit("/welcomeScreen");
  fireEvent.click(screen.getByRole("link", { name: "Mutual aid dashboard" }));
  expect(await screen.findByText("1 current request")).toBeInTheDocument();
  expect(fetch).toHaveBeenCalledWith("/api/requests/?is_demonstration=false", expect.objectContaining({
    headers: expect.objectContaining({ "X-Household-Token": "test-household" }), method: "GET",
  }));
  expect(screen.getByRole("button", { name: "Make a Request" })).toBeEnabled();
  const card = within(screen.getByRole("article", { name: "Food & water" }));
  expect(card.getByText("Household submission")).toBeVisible();
  expect(card.getByText("Approx. 53.5° N, 113.5° W")).toBeVisible();
  expect(card.getByText("Transportation")).toBeVisible();
  expect(card.getByText(/unclassified.*review history unknown/i)).toBeVisible();
  expect(card.getByRole("button", { name: "Give Aid" })).toBeEnabled();
  expect(card.getByRole("button", { name: "View details" })).toBeEnabled();
  expect(document.querySelector("time")).toHaveAttribute("datetime", "2026-11-28T12:00:00Z");
  expect(document.body).not.toHaveTextContent(/private-token|Secret address|A past request/);
});

test("historical data needs an explicit choice and each record stays identifiable when scrolled", async () => {
  const fetch = serve({ archive: [{ ...past, classification: { emergency_guidance: true } }, resident(1)] });
  visit();
  expect(await screen.findByText("No current requests")).toBeVisible();
  expect(fetch.mock.calls.some(([url]) => url.includes("is_demonstration=true"))).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Historical demo" }));
  expect(await screen.findByText("1 historical request")).toBeVisible();
  expect(screen.getByRole("note")).toHaveTextContent("read-only");
  const card = within(screen.getByRole("article"));
  expect(card.getByText("Historical demo")).toBeVisible();
  expect(card.queryByText(/911|provisional|review history|staff-reviewed/i)).toBeNull();
  expect(card.getByText("Jasper, 2024")).toBeVisible();
  expect(card.getByText("Week 30, 2024")).toBeVisible();
  expect(card.getByText("Location unavailable")).toBeVisible();
  expect(card.queryByRole("button", { name: "Give Aid" })).toBeNull();
  expect(screen.queryByText("Drinking water for household 1")).toBeNull();
});

test("switching back while the archive loads never inserts historical records into the current board", async () => {
  let resolveArchive;
  serve({ current: [resident(1)], archive: new Promise((resolve) => { resolveArchive = resolve; }) });
  visit();
  await screen.findByText("1 current request");
  fireEvent.click(screen.getByRole("button", { name: "Historical demo" }));
  expect(screen.getByRole("status")).toHaveTextContent("Loading historical");
  expect(screen.queryByRole("article")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Current requests" }));
  await screen.findByText("1 current request");
  await act(() => { resolveArchive([past]); });
  expect(screen.queryByText(past.description)).toBeNull();
  expect(screen.getAllByRole("article")).toHaveLength(1);
});

test("secondary-category filters combine with case-insensitive search and can be cleared", async () => {
  serve({ current: [
    resident(1), resident(2, { description: "A ride to the centre" }),
    resident(3, { description: "Water delivery", primary_aid_type: "supplies_goods", aid_types: ["supplies_goods"] }),
  ] });
  visit();
  await screen.findByText("3 current requests");
  fireEvent.change(screen.getByRole("combobox", { name: "Aid category" }), { target: { value: "transportation" } });
  expect(screen.getByRole("status")).toHaveTextContent("2 current requests of 3");
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "  DRINKING " } });
  expect(screen.getByRole("status")).toHaveTextContent("1 current request of 3");
  expect(screen.getByText("Drinking water for household 1")).toBeVisible();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "unmatched" } });
  expect(screen.getByText("No matching requests")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(screen.getByRole("status")).toHaveTextContent("3 current requests");
});

test("all four named priority sections are reachable and overflow records can be revealed", async () => {
  serve({ current: [resident(1), resident(2), resident(3), resident(4, { priority: "medium" })] });
  visit();
  await screen.findByText("4 current requests");
  for (const name of ["High priority", "Medium priority", "Low priority", "Unclassified"]) {
    expect(screen.getByRole("region", { name })).toBeInTheDocument();
  }
  expect(screen.getByRole("link", { name: "Jump to unclassified" })).toHaveAttribute("href", "#ma-unclassified");
  const section = within(screen.getByRole("region", { name: "Unclassified" }));
  expect(section.getAllByRole("article")).toHaveLength(2);
  fireEvent.click(section.getByRole("button", { name: "Show all unclassified requests" }));
  expect(section.getAllByRole("article")).toHaveLength(3);
  fireEvent.click(section.getByRole("button", { name: "Show fewer unclassified requests" }));
  expect(section.getAllByRole("article")).toHaveLength(2);
});

test("missing historical metadata and custom category codes have readable fallbacks", async () => {
  serve({ archive: [{ ...past, primary_aid_type: "winter_clothing", aid_types: [], source: null, description: "" }] });
  visit();
  fireEvent.click(await screen.findByRole("button", { name: "Historical demo" }));
  const card = within(await screen.findByRole("article", { name: "Winter clothing" }));
  for (const label of ["Week unavailable", "Location unavailable", "Wildfire mutual aid dataset", "No description provided."]) {
    expect(card.getByText(label)).toBeVisible();
  }
});

test("a failed or malformed list can be retried without reporting an empty board", async () => {
  let responses = 0;
  vi.stubGlobal("fetch", vi.fn(async (url) => {
    if (url === "/api/notices/active/") return reply(null);
    if (url === "/api/offers/?is_demonstration=false") return reply([]);
    responses++;
    if (responses === 1) return { ...reply(null), ok: false, status: 503 };
    return reply(responses === 2 ? null : []);
  }));
  visit();
  expect(await screen.findByRole("alert")).toHaveTextContent("Requests could not be loaded");
  expect(screen.queryByText("0 current requests")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("No current requests")).toBeVisible();
  expect(responses).toBe(3);
});

test("an active evacuation notice still takes precedence on the dashboard route", async () => {
  serve({ notice: { id: 1, title: "Evacuation notice", message: "Follow local instructions." } });
  visit();
  expect(await screen.findByRole("heading", { name: "Evacuation notice" })).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Mutual aid dashboard" })).toBeNull();
});

test("map links use stable IDs for located live requests and available general offers", async () => {
  const offer = { ...resident(2), availability: "available_now", capacity: null, aid_request: null };
  serve({ current: [resident(1), resident(3, { location: null })], archive: [{ ...past, location: resident(1).location }],
    offers: [offer, { ...offer, id: 4, aid_request: 1 }, { ...offer, id: 5, availability: "unavailable" },
      { ...offer, id: 6, capacity: 0 }, { ...offer, id: 7, location: null }] });
  visit();
  await screen.findByText("2 current requests");
  expect(screen.getByRole("link", { name: "Map" })).toHaveAttribute("href", "/map/");
  expect(within(screen.getAllByRole("article")[0]).getByRole("link", { name: "View on map" })).toHaveAttribute("href", "/map/?aid=request-1");
  fireEvent.click(screen.getByRole("button", { name: /Browse all offers/ }));
  await screen.findByText("For request #1");
  expect(screen.getAllByRole("link", { name: "View on map" }).map(link => link.getAttribute("href")))
    .toEqual(["/map/?aid=request-1", "/map/?aid=offer-2"]);
  fireEvent.click(screen.getByRole("button", { name: "Historical demo" }));
  await screen.findByText(past.description);
  expect(screen.queryByRole("link", { name: "View on map" })).toBeNull();
});

test.each([
  ["request-1", "requests", resident(1), "Request details", "Give Aid"],
  ["offer-2", "offers", { ...resident(2), aid_request: null, availability: "available_now" }, "Offer details", "Matching requests"],
])("a map link for %s opens its existing dashboard workflow", async (aid, endpoint, record, title, action) => {
  serve({ details: { [`/api/${endpoint}/${record.id}/`]: record } });
  visit(`/mutual-aid?aid=${aid}`);
  expect(await screen.findByRole("heading", { name: title })).toBeVisible();
  expect(await screen.findByText(record.description)).toBeVisible();
  expect(screen.getByRole("button", { name: action })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /back to dashboard/i }));
  expect(screen.getByRole("heading", { name: "Mutual aid dashboard" })).toBeVisible();
});

test("a stale link to a historical request does not expose an actionable record", async () => {
  serve({ details: { "/api/requests/50/": past } });
  visit("/mutual-aid?aid=request-50");
  expect(await screen.findByRole("alert")).toHaveTextContent("Request details are unavailable");
  expect(screen.queryByText(past.description)).toBeNull();
  expect(screen.queryByRole("button", { name: "Give Aid" })).toBeNull();
});

test("a removed offer shows the existing recovery controls", async () => {
  const details = { "/api/offers/2/": null };
  serve({ details });
  visit("/mutual-aid?aid=offer-2");
  expect(await screen.findByRole("alert")).toHaveTextContent("Offer details could not be loaded");
  expect(screen.queryByRole("button", { name: "Matching requests" })).toBeNull();
  details["/api/offers/2/"] = { ...resident(2), aid_request: null, availability: "by_arrangement", capacity: 2 };
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("button", { name: "Matching requests" })).toBeVisible();
});

test.each(["request-1%0A", "request-9007199254740992", "request-1&aid=offer-2"])(
  "an invalid map ID (%s) opens the board without fetching a detail", async aid => {
    const fetch = serve();
    visit(`/mutual-aid?aid=${aid}`);
    expect(await screen.findByRole("heading", { name: "Mutual aid dashboard" })).toBeVisible();
    expect(fetch.mock.calls.some(([url]) => /^\/api\/(?:requests|offers)\/\d+\/$/.test(url))).toBe(false);
  },
);

test("live lanes display the effective priority and its source independently of the automatic assessment", async () => {
  const classification = { suggested_priority: "high", inferred_aid_types: [], emergency_guidance: true };
  serve({ current: [
    resident(1, { priority: "high", priority_source: "automatic", classification }),
    resident(2, { priority: "low", priority_source: "staff", classification }),
    resident(3, { priority: "medium", priority_source: "legacy" }),
  ] });
  visit();
  await screen.findByText("3 current requests");
  const high = within(screen.getByRole("region", { name: "High priority" }));
  const low = within(screen.getByRole("region", { name: "Low priority" }));
  expect(high.getByText(/provisional priority.*high/i)).toBeVisible();
  expect(low.getByText(/staff-reviewed priority.*low/i)).toBeVisible();
  expect(low.getByText(/call 911 now/i)).toBeVisible();
  const medium = within(screen.getByRole("region", { name: "Medium priority" }));
  expect(medium.getByText(/medium.*review history unknown/i)).toBeVisible();
  expect(medium.queryByText(/911/)).toBeNull();
});

test("the public archive shows the historical sample when no individual records were imported", async () => {
  serve({ details: { "/map-data/alberta/research/context.json": {
    events: { jasper: { eventId: "ab_2024_jasper", name: "Jasper Wildfire Complex", year: 2024, directionCounts: { request: 21, offer: 18 } } },
  } } });
  visit();
  fireEvent.click(await screen.findByRole("button", { name: "Historical demo" }));
  const table = within(await screen.findByRole("table", { name: /Hackathon research/ }));
  expect(table.getByRole("row", { name: /Jasper Wildfire Complex.*21 18/ })).toBeVisible();
  expect(screen.getByRole("link", { name: /Open Jasper 2024 replay/ })).toHaveAttribute("href", "/mutual-aid?scenario=jasper-2024");
  expect(screen.queryByText("0 historical requests")).toBeNull();
});

test("the board filters by priority and the directory exposes public provider offers before expanding", async () => {
  const general = { ...resident(9), aid_request: null, availability: "available_now", capacity: 2 };
  serve({ current: [resident(1, { priority: "high", location: { latitude: 52.9, longitude: -118.1, community: "Jasper" } }), resident(2)],
    offers: [{ ...general, provider_type: "business", provider_name: "Exercise lodge" },
      { ...general, id: 10, provider_type: "organization", provider_name: "Exercise pantry" },
      { ...general, id: 11, provider_type: "business", provider_name: "Withdrawn listing", availability: "unavailable" }],
  });
  visit();
  expect(await screen.findByText("Jasper area")).toBeVisible();
  fireEvent.change(screen.getByRole("combobox", { name: "Request priority" }), { target: { value: "high" } });
  expect(screen.getByText("1 current request of 2")).toBeVisible();
  expect(screen.getByText("Exercise lodge")).toBeVisible();
  expect(screen.getByText("Exercise pantry")).toBeVisible();
  expect(screen.queryByText("Withdrawn listing")).toBeNull();
  fireEvent.change(screen.getByRole("combobox", { name: "Provider" }), { target: { value: "organization" } });
  expect(screen.queryByText("Exercise lodge")).toBeNull();
  expect(screen.getByText("Exercise pantry")).toBeVisible();
});
