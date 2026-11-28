import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../src/App.jsx";
import { setHouseholdToken } from "../src/api/client.js";

const request = {
  id: 17, primary_aid_type: "other", aid_types: ["other"], description: "We need water tonight.",
  status: "submitted", is_demonstration: false, priority: "low", priority_source: "staff", location: null,
  classification: { inferred_aid_types: ["water"], suggested_priority: "medium", priority_explanation: "The request mentions tonight." },
};
const offer = {
  id: 25, primary_aid_type: "food", aid_types: ["food", "water"], description: "Drinking water and packaged food.",
  status: "submitted", is_demonstration: false, availability: "available_now", capacity: 3, location: null,
  provider_type: "business", provider_name: "Valley Market", limitations: "Pickup only", aid_request: null,
};
const reply = data => ({ ok: true, status: 200, json: async () => data });

function start(owner, { pendingSave, sourceOffer = offer } = {}) {
  const writes = [];
  setHouseholdToken(owner);
  vi.stubGlobal("fetch", async (url, options) => {
    if (url === "/api/notices/active/") return reply(null);
    if (options.method === "PATCH" && pendingSave) {
      writes.push({ url, body: JSON.parse(options.body) });
      return pendingSave;
    }
    if (options.method === "POST") {
      writes.push({ url, body: JSON.parse(options.body), token: options.headers["X-Household-Token"] });
      if (url === "/api/requests/17/offers/25/interest/") return reply({ request_id: 17, offer_id: 25 });
      if (url === "/api/offers/") return reply({ ...offer, id: 26, aid_request: 17 });
    }
    const data = {
      "/api/requests/?is_demonstration=false": [request],
      "/api/offers/?is_demonstration=false": [sourceOffer],
      "/api/requests/17/": { ...request, can_edit: owner === "requester", asked_offer_ids: [] },
      "/api/offers/25/": { ...sourceOffer, can_edit: owner === "provider", interested_request_ids: owner === "provider" ? [17] : [] },
      "/api/requests/17/matches/": [{ entry: offer, reasons: ["Matches water."] }],
      "/api/offers/25/matches/": [{ entry: request, reasons: ["Available now."] }],
    };
    if (!(url in data)) throw new Error("Unexpected route");
    return reply(data[url]);
  });
  render(<MemoryRouter initialEntries={["/mutual-aid"]}><App /></MemoryRouter>);
  return writes;
}

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

test("a request owner filters by a detected need and explicitly asks a business about an offer", async () => {
  const writes = start("requester");
  await screen.findByText("1 current request");
  fireEvent.change(screen.getByRole("combobox", { name: "Aid category" }), { target: { value: "water" } });
  expect(screen.getByText("Water · detected")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "View details" }));
  expect(await screen.findByText(/automatic assessment.*medium/i)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Matching offers" }));
  const matches = within(screen.getByRole("button", { name: "Matching offers" }).closest("section"));
  expect(await matches.findByText("Valley Market")).toBeVisible();
  expect(matches.getByText("Local business")).toBeVisible();
  expect(screen.getByText("Pickup only")).toBeVisible();
  expect(writes).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "Ask about this offer" }));
  expect(await screen.findByText(/visible to this provider as interested/)).toBeVisible();
  expect(writes).toEqual([{ url: "/api/requests/17/offers/25/interest/", body: {}, token: "requester" }]);
});

test("a provider reviews an interested household and confirms a direct offer with their own resources", async () => {
  const writes = start("provider");
  fireEvent.click(await screen.findByRole("button", { name: "View offer" }));
  fireEvent.click(await screen.findByRole("button", { name: "Matching requests" }));
  const interest = await screen.findByText("This household asked about your offer");
  expect(within(interest.closest("li")).getByText(/staff-reviewed priority.*low/i)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Give Aid to this request" }));
  const form = within(screen.getByRole("button", { name: "Submit offer" }).closest("form"));
  expect(form.getByRole("checkbox", { name: "Water" })).toBeChecked();
  expect(form.getByRole("checkbox", { name: "Food" })).toBeChecked();
  expect(form.getByLabelText("Public business name")).toHaveValue("Valley Market");
  expect(form.getByLabelText(/Available resources/)).toHaveValue(offer.description);
  expect(writes).toEqual([]);
  fireEvent.click(form.getByRole("button", { name: "Submit offer" }));
  expect(await screen.findByText("Your offer was linked to request #17.")).toBeVisible();
  expect(writes).toEqual([{ url: "/api/offers/", token: "provider", body: {
    primary_aid_type: "food", aid_types: ["food", "water"], provider_name: "Valley Market", provider_type: "business",
    aid_request: 17, source_offer: 25, description: offer.description, availability: "available_now", capacity: 3, limitations: "Pickup only",
  } }]);
});

test.each(["requester", "provider"])("keeps linked details in place during a %s save", async owner => {
  let finish;
  const pendingSave = new Promise(resolve => { finish = resolve; });
  const sourceOffer = { ...offer, aid_request: request.id };
  const writes = start(owner, { pendingSave, sourceOffer });
  if (owner === "requester") {
    fireEvent.click(await screen.findByRole("button", { name: "View details" }));
    fireEvent.click(await screen.findByRole("button", { name: "Matching offers" }));
    await screen.findByRole("button", { name: "View offer" });
    fireEvent.change(screen.getByLabelText("Public description"), { target: { value: "Need more water." } });
    fireEvent.click(screen.getByRole("button", { name: "Save description" }));
    expect(screen.getByRole("button", { name: "View offer" })).toBeDisabled();
    finish(reply({ ...request, description: "Need more water." }));
    await screen.findByText("Request description updated.");
  } else {
    fireEvent.click(await screen.findByRole("button", { name: /Browse all offers/ }));
    fireEvent.click(await screen.findByRole("button", { name: "View offer" }));
    fireEvent.change(await screen.findByLabelText("Households you can help"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Save availability" }));
    expect(screen.getByRole("button", { name: "View linked request" })).toBeDisabled();
    expect(writes).toEqual([{ url: "/api/offers/25/", body: { capacity: 4, expected_capacity: offer.capacity } }]);
    // A second tab has already withdrawn the offer.
    finish(reply({ ...sourceOffer, availability: "unavailable", capacity: 4 }));
    await screen.findByText("Your offer availability was updated.");
  }
});
