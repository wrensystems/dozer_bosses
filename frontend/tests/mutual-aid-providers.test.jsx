import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { setHouseholdToken } from "../src/api/client.js";
import AidForm from "../src/pages/mutual-aid/AidForm.jsx";

function start(props = {}) {
  setHouseholdToken("provider-token");
  const onSaved = vi.fn();
  const writes = [];
  vi.stubGlobal("fetch", vi.fn(async (url, options) => {
    const body = JSON.parse(options.body);
    writes.push({ url, body, headers: options.headers });
    return { ok: true, status: 201, json: async () => ({ ...body, id: 7, is_demonstration: false, status: "submitted" }) };
  }));
  render(<MemoryRouter><AidForm kind="offer" onSaved={onSaved} onSaving={() => {}} {...props} /></MemoryRouter>);
  return { onSaved, writes };
}

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

test("submits a named provider's resources, availability and household capacity", async () => {
  const { onSaved, writes } = start();
  fireEvent.click(screen.getByRole("checkbox", { name: "Water" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Food" }));
  fireEvent.change(screen.getByLabelText("Provider type"), { target: { value: "organization" } });
  const providerName = screen.getByLabelText("Public organization name");
  expect(providerName).toBeRequired();
  fireEvent.change(providerName, { target: { value: "Neighbourhood Pantry" } });
  fireEvent.change(screen.getByLabelText("Availability"), { target: { value: "available_now" } });
  fireEvent.change(screen.getByLabelText(/Capacity in households/), { target: { value: "0" } });
  fireEvent.change(screen.getByLabelText(/Available resources/), { target: { value: "Water and boxed meals." } });
  fireEvent.change(screen.getByLabelText(/Limitations/), { target: { value: "Pickup only." } });
  fireEvent.click(screen.getByRole("button", { name: "Submit offer" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(writes).toHaveLength(1);
  expect(writes[0].url).toBe("/api/offers/");
  expect(writes[0].headers["X-Household-Token"]).toBe("provider-token");
  expect(writes[0].body).toEqual({
    primary_aid_type: "water", aid_types: ["water", "food"], description: "Water and boxed meals.", aid_request: null,
    provider_type: "organization", provider_name: "Neighbourhood Pantry", availability: "available_now",
    capacity: 0, limitations: "Pickup only.",
  });
});

test("reviews matched provider details and legacy categories before sending a direct offer", async () => {
  const sourceOffer = {
    id: 4, can_edit: true, primary_aid_type: "food_water", aid_types: ["food_water", "volunteer_labour"],
    description: "Meals for pickup.", availability: "available_now", capacity: 3, limitations: "Bring containers.",
    provider_type: "business", provider_name: "Valley Grocer",
    community: "Private region", latitude: 52.187172, longitude: -117.355183, interested_request_ids: [2],
  };
  const { onSaved, writes } = start({ target: { id: 2, primary_aid_type: "food" }, sourceOffer });
  expect(screen.getByRole("checkbox", { name: "Food & water" })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Volunteer help" })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Food" })).not.toBeChecked();
  expect(screen.getByLabelText("Public business name")).toHaveValue("Valley Grocer");
  expect(screen.getByLabelText(/Available resources/)).toHaveValue("Meals for pickup.");
  expect(screen.getByLabelText(/Capacity in households/)).toHaveValue(3);
  expect(screen.getByLabelText(/Community/)).toHaveValue("");
  expect(writes).toHaveLength(0);
  fireEvent.change(screen.getByLabelText(/Capacity in households/), { target: { value: "1" } });
  fireEvent.click(screen.getByRole("button", { name: "Submit offer" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(writes[0].body).toEqual({
    primary_aid_type: "food_water", aid_types: ["food_water", "volunteer_labour"], aid_request: 2, source_offer: 4,
    description: "Meals for pickup.", availability: "available_now", capacity: 1, limitations: "Bring containers.",
    provider_type: "business", provider_name: "Valley Grocer",
  });
});

test("changing back to an individual removes the public name from the submission", async () => {
  const { onSaved, writes } = start();
  fireEvent.click(screen.getByRole("checkbox", { name: "Water" }));
  const type = screen.getByLabelText("Provider type");
  fireEvent.change(type, { target: { value: "business" } });
  fireEvent.change(screen.getByLabelText("Public business name"), { target: { value: "Old name" } });
  fireEvent.change(type, { target: { value: "individual" } });
  expect(screen.queryByLabelText("Public business name")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Submit offer" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(writes[0].body).toEqual({
    primary_aid_type: "water", aid_types: ["water"], description: "", aid_request: null,
    provider_type: "individual", availability: "by_arrangement",
  });
});

test("a public offer cannot prefill a different provider's direct offer", () => {
  start({
    target: { id: 2, primary_aid_type: "food" },
    sourceOffer: { primary_aid_type: "gas", provider_type: "business", description: "Fuel vouchers." },
  });
  expect(screen.getByRole("checkbox", { name: "Food" })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Gas" })).not.toBeChecked();
  expect(screen.getByLabelText("Provider type")).toHaveValue("individual");
  expect(screen.getByLabelText(/Available resources/)).toHaveValue("");
});

test("a direct offer can provide a detected category on a description-only request", async () => {
  const { onSaved, writes } = start({ target: {
    id: 9, primary_aid_type: "other", aid_types: ["other"], description: "Need pet boarding.",
    classification: { inferred_aid_types: ["animal_care"] },
  } });
  expect(screen.getByRole("checkbox", { name: "Animal care" })).toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: "Submit offer" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(writes[0].body).toMatchObject({ aid_request: 9, primary_aid_type: "animal_care", aid_types: ["animal_care"] });
});
