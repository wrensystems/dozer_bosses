import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../src/App.jsx";
import { setHouseholdToken } from "../src/api/client.js";

const token = "test-resident";
const reply = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
const stored = (payload, id) => ({
  ...payload, id, is_demonstration: false, status: "submitted", priority: "unclassified",
  location: null, source: null, created_at: "2026-11-28T11:00:00Z",
  aid_types: payload.aid_types || [payload.primary_aid_type],
});

function start({ requests = [], requestResult = {}, rejectOnce } = {}) {
  const offers = [];
  const writes = [];
  const fetch = vi.fn(async (url, options) => {
    if (url === "/api/notices/active/") return reply(null);
    if (url === "/api/requests/?is_demonstration=false") return reply([...requests]);
    if (url === "/api/offers/?is_demonstration=false") return reply([...offers]);
    if (options.method !== "POST") throw new Error("Unexpected read");
    const body = JSON.parse(options.body);
    writes.push({ url, body, headers: options.headers });
    if (url === "/api/households/") return reply({ access_token: token }, 201);
    if (options.headers["X-Household-Token"] !== token) return reply({ detail: "Household not found." }, 404);
    if (rejectOnce) {
      const response = rejectOnce;
      rejectOnce = null;
      return response;
    }
    const list = url === "/api/requests/" ? requests : offers;
    const record = stored(body, list.length + 1);
    if (url === "/api/requests/") Object.assign(record, { priority_source: "automatic" }, requestResult);
    list.push(record);
    return reply(record, 201);
  });
  vi.stubGlobal("fetch", fetch);
  render(<MemoryRouter initialEntries={["/mutual-aid"]}><App /></MemoryRouter>);
  return { writes, fetch };
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

test("a first-time resident submits all nine distinct categories and sees the refreshed request", async () => {
  const { writes, fetch } = start();
  fireEvent.click(await screen.findByRole("button", { name: "Make a Request" }));
  const submit = screen.getByRole("button", { name: "Submit request" });
  fireEvent.click(submit);
  expect(screen.getByRole("alert")).toHaveTextContent("Choose an aid category");
  for (const name of ["Water", "Food", "Bathroom access", "Internet access", "Shelter", "Gas", "Transportation", "Medication", "Other"]) {
    fireEvent.click(screen.getByRole("checkbox", { name }));
  }
  fireEvent.click(submit);
  expect(screen.getByRole("alert")).toHaveTextContent("Describe the help");
  expect(writes).toHaveLength(0);
  fireEvent.change(screen.getByLabelText(/Public description/), { target: { value: "Need supplies at the reception centre." } });
  fireEvent.click(submit);
  await screen.findByText("Your request was submitted.");
  const card = within(await screen.findByRole("article", { name: "Water" }));
  expect(card.getByText(/provisional priority.*unclassified/i)).toBeVisible();
  expect(writes.map(write => write.url)).toEqual(["/api/households/", "/api/requests/"]);
  expect(writes[1].body).toEqual({ primary_aid_type: "water",
    aid_types: ["water", "food", "bathroom_access", "internet_access", "accommodation", "gas", "transportation", "medication", "other"],
    description: "Need supplies at the reception centre." });
  expect(writes[1].headers["X-Household-Token"]).toBe(token);
  expect(fetch.mock.calls.filter(([url]) => url === "/api/requests/?is_demonstration=false")).toHaveLength(2);
});

test("direct and general offers retain their target and each appears in the refreshed offers list", async () => {
  setHouseholdToken(token);
  const original = stored({ primary_aid_type: "medication", description: "Need a prescription pickup." }, 73);
  const { writes } = start({ requests: [original] });
  fireEvent.click(await screen.findByRole("button", { name: "Give Aid" }));
  expect(screen.getByRole("checkbox", { name: "Medication" })).toBeChecked();
  fireEvent.change(screen.getByLabelText(/Available resources/), { target: { value: "I can make a pharmacy pickup." } });
  fireEvent.click(screen.getByRole("button", { name: "Submit offer" }));
  await screen.findByText("Your offer was linked to request #73.");
  await screen.findByText("I can make a pharmacy pickup.");
  fireEvent.click(screen.getByRole("button", { name: "Offer Aid" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Gas" }));
  fireEvent.change(screen.getByRole("combobox", { name: "Community" }), { target: { value: "Jasper" } });
  fireEvent.click(screen.getByRole("button", { name: "Submit offer" }));
  expect(await screen.findByText("Your general offer was submitted.")).toBeVisible();
  expect(await screen.findByText("General offer", { exact: true })).toBeVisible();
  expect(screen.getByRole("button", { name: "For request #73" })).toBeVisible();
  expect(screen.queryByText("Jasper")).toBeNull();
  expect(writes.map(write => write.body)).toEqual([
    { primary_aid_type: "medication", description: "I can make a pharmacy pickup.", aid_request: 73,
      aid_types: ["medication"], provider_type: "individual", availability: "by_arrangement" },
    { primary_aid_type: "gas", description: "", community: "Jasper", aid_request: null,
      aid_types: ["gas"], provider_type: "individual", availability: "by_arrangement" },
  ]);
});

test("a rejected description can be corrected without losing selected categories", async () => {
  setHouseholdToken(token);
  start({ rejectOnce: reply({ description: ["Keep contact details out of the public description."] }, 400) });
  fireEvent.click(await screen.findByRole("button", { name: "Make a Request" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Food" }));
  const description = screen.getByLabelText(/Public description/);
  fireEvent.change(description, { target: { value: "Contact me at test@example.com." } });
  fireEvent.click(screen.getByRole("button", { name: "Submit request" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Keep contact details out");
  expect(screen.getByRole("checkbox", { name: "Food" })).toBeChecked();
  fireEvent.change(description, { target: { value: "Canned food would help." } });
  fireEvent.click(screen.getByRole("button", { name: "Submit request" }));
  await screen.findByText("Your request was submitted.");
  expect(await screen.findByText("Canned food would help.")).toBeVisible();
});

test("an invalid existing household token cannot silently register a different owner", async () => {
  setHouseholdToken("expired");
  const { writes } = start();
  fireEvent.click(await screen.findByRole("button", { name: "Make a Request" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Water" }));
  fireEvent.click(screen.getByRole("button", { name: "Submit request" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("could not be verified");
  expect(screen.getByRole("link", { name: "Review household setup" })).toHaveAttribute("href", "/initalSurvey");
  expect(writes.map(write => write.url)).toEqual(["/api/requests/"]);
});

test("an ambiguous successful HTTP response does not confirm or automatically replay a submission", async () => {
  setHouseholdToken(token);
  const { writes } = start({ rejectOnce: reply(null) });
  fireEvent.click(await screen.findByRole("button", { name: "Offer Aid" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Water" }));
  fireEvent.click(screen.getByRole("button", { name: "Submit offer" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not confirm your submission");
  expect(screen.getByRole("checkbox", { name: "Water" })).toBeChecked();
  expect(writes).toHaveLength(1);
});

test("a resident can describe a need before choosing any categories", async () => {
  setHouseholdToken(token);
  const { writes } = start();
  fireEvent.click(await screen.findByRole("button", { name: "Make a Request" }));
  fireEvent.change(screen.getByLabelText(/Public description/), { target: { value: "Need drinking water tonight." } });
  fireEvent.click(screen.getByRole("button", { name: "Submit request" }));
  await screen.findByText("Your request was submitted.");
  expect(writes[0].body).toEqual({ primary_aid_type: "other", aid_types: [], description: "Need drinking water tonight." });
});

test("the submission receipt gives emergency guidance even when the new request is in a collapsed lane", async () => {
  const prior = [1, 2].map(id => ({ ...stored({ primary_aid_type: "water", description: "Water for delivery." }, id),
    priority: "high", priority_source: "automatic" }));
  start({ requests: prior, requestResult: { priority: "high", classification: {
    inferred_aid_types: [], suggested_priority: "high", emergency_guidance: true,
  } } });
  fireEvent.click(await screen.findByRole("button", { name: "Make a Request" }));
  expect(screen.getByText(/call 911 now/i)).toBeVisible();
  const description = "A person is trapped in the building.";
  fireEvent.change(screen.getByLabelText(/Public description/), { target: { value: description } });
  fireEvent.click(screen.getByRole("button", { name: "Submit request" }));
  const confirmation = await screen.findByRole("alert");
  expect(confirmation).toHaveFocus();
  expect(confirmation).toHaveTextContent(/call 911 now/i);
  expect(confirmation).toHaveTextContent(/your request was submitted/i);
  expect(confirmation).toHaveTextContent(/provisional priority.*high/i);
  await screen.findByText("3 current requests");
  expect(screen.queryByText(description)).toBeNull();
});
