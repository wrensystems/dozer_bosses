import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, test, vi } from "vitest";
import EvacueeDashboard from "../src/pages/EvacueeDashboard.jsx";
import * as client from "../src/api/client.js";

const household = { id: 1, contact_name: "Ada Lovelace", phone: "555", email: "", members: [{ name: "Ada Lovelace", age: 40 }], dependents: [], pets: [{ name: "Rex", species: "dog" }] };

function setup(notice = null) {
  vi.spyOn(client, "getHouseholdToken").mockReturnValue("tok");
  vi.spyOn(client, "getMyHousehold").mockResolvedValue(household);
  vi.spyOn(client, "getActiveNotice").mockResolvedValue(notice);
  return render(<MemoryRouter initialEntries={["/evacueeDashboard"]}><EvacueeDashboard /></MemoryRouter>);
}
afterEach(() => vi.restoreAllMocks());

test("greets by first name; Requests disabled without a notice", async () => {
  setup();
  expect(await screen.findByRole("heading", { name: "Hi Ada!" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Requests/ })).toHaveAttribute("aria-disabled", "true");
  expect(screen.getByRole("link", { name: /Safety Plan/ })).toHaveAttribute("href", "/safetyPlan");
  expect(screen.getByRole("link", { name: /Info on Fire/ })).toHaveAttribute("aria-disabled", "true");
  expect(screen.queryByRole("region", { name: "Latest official update" })).toBeNull();
  expect(screen.getByText("Additional Services")).toBeInTheDocument();
});

test("Requests links to /evacuation when a notice is active", async () => {
  setup({ id: 3, title: "Order", reason: "Fire" });
  await screen.findByRole("heading", { name: "Hi Ada!" });
  expect(await screen.findByRole("link", { name: /Requests/ })).toHaveAttribute("href", "/evacuation");
  expect(screen.getByRole("link", { name: /Info on Fire/ })).not.toHaveAttribute("aria-disabled");
  expect(screen.getByRole("region", { name: "Latest official update" })).toHaveTextContent("Fire");
});

test("tabs show status, services and family", async () => {
  setup();
  await screen.findByRole("heading", { name: "Hi Ada!" });
  fireEvent.click(screen.getByRole("button", { name: "Status of Home / Area" }));
  expect(screen.getByText(/No active evacuation notice/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Nearby Services/ }));
  expect(screen.getByText(/Alberta 211/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Nearby Services/ }));
  fireEvent.click(screen.getByRole("link", { name: /Family\/Dependents/ }));
  expect(screen.getByText(/Rex/)).toBeInTheDocument();
});

test("profile saves contact info", async () => {
  const save = vi.spyOn(client, "saveMyHousehold").mockResolvedValue({ ...household, phone: "999" });
  setup();
  await screen.findByRole("heading", { name: "Hi Ada!" });
  fireEvent.click(screen.getByRole("button", { name: "Profile / Update Info" }));
  fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "999" } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect(await screen.findByText("Saved.")).toBeInTheDocument();
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ phone: "999" }));
});

test("dashboard has no link to the mutual aid dashboard (route only)", async () => {
  setup();
  await screen.findByRole("heading", { name: "Hi Ada!" });
  expect(document.querySelector('a[href^="/mutual-aid"]')).toBeNull();
});
