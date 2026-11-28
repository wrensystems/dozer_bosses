import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import RequestDetails from "../src/pages/mutual-aid/RequestDetails.jsx";
import { setHouseholdToken, setToken } from "../src/api/client.js";

const request = {
  id: 41, primary_aid_type: "food_water", aid_types: ["food_water"],
  description: "Water needed at the reception centre.", priority: "unclassified",
  is_demonstration: false, status: "submitted", location: null,
  source: null, created_at: "2026-11-28T12:00:00Z",
};
const historical = {
  ...request, is_demonstration: true, status: "historical_demonstration",
  description: "A past request for water.", created_at: null,
  source: { event_id: "ab_2024_jasper", date_week: "2024-W30", direction: "request",
    primary_aid_type: "food_water", aid_types: ["food_water"], urgency: "immediate" },
};
const reply = (data, status = 200) => ({ ok: status === 200, status, json: async () => data });

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

test("public request details show the submitted status and hand the fetched request to a direct offer", async () => {
  const fetch = vi.fn().mockResolvedValue(reply(request));
  vi.stubGlobal("fetch", fetch);
  const giveAid = vi.fn();
  render(<RequestDetails id={41} historical={false} onGiveAid={giveAid} />);
  expect(await screen.findByText(request.description)).toBeVisible();
  expect(screen.getByText("Submitted", { exact: true, selector: "dd" })).toBeVisible();
  expect(fetch).toHaveBeenCalledWith("/api/requests/41/", expect.objectContaining({ method: "GET" }));
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByRole("combobox")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Give Aid" }));
  expect(giveAid).toHaveBeenCalledWith(request);
});

test("the owner can save just a description and retry a rejected change", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(reply({ ...request, can_edit: true }))
    .mockResolvedValueOnce(reply({ description: ["Keep private household details out."] }, 400))
    .mockResolvedValueOnce(reply({ ...request, description: "Still need water." }));
  vi.stubGlobal("fetch", fetch);
  setHouseholdToken("resident-test");
  const saved = vi.fn();
  render(<RequestDetails id={41} historical={false} onSaved={saved} />);
  const description = await screen.findByRole("textbox", { name: "Public description" });
  expect(description).toHaveValue(request.description);
  expect(screen.queryByRole("combobox")).toBeNull();
  const save = screen.getByRole("button", { name: "Save description" });
  expect(save).toBeDisabled();
  fireEvent.change(description, { target: { value: "Call my private number." } });
  fireEvent.click(save);
  await screen.findByRole("alert");
  expect(saved).not.toHaveBeenCalled();
  expect(description).toHaveValue("Call my private number.");
  fireEvent.change(description, { target: { value: "Still need water." } });
  fireEvent.click(save);
  await waitFor(() => expect(saved).toHaveBeenCalledTimes(1));
  expect(fetch).toHaveBeenLastCalledWith("/api/requests/41/", expect.objectContaining({
    method: "PATCH", body: JSON.stringify({ description: "Still need water." }),
    headers: expect.objectContaining({ "X-Household-Token": "resident-test" }),
  }));
});

test("staff can save a priority override without changing resident fields", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(reply({ ...request, can_set_priority: true }))
    .mockResolvedValueOnce(reply({ ...request, priority: "high", priority_source: "staff" }));
  vi.stubGlobal("fetch", fetch);
  setToken("staff-test");
  const saved = vi.fn();
  render(<RequestDetails id={41} historical={false} onSaved={saved} />);
  const select = await screen.findByRole("combobox", { name: "Priority" });
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.change(select, { target: { value: "high" } });
  fireEvent.click(screen.getByRole("button", { name: "Save priority" }));
  await waitFor(() => expect(saved).toHaveBeenCalledTimes(1));
  expect(fetch).toHaveBeenLastCalledWith("/api/requests/41/", expect.objectContaining({
    method: "PATCH", body: JSON.stringify({ priority: "high" }),
    headers: expect.objectContaining({ Authorization: "Token staff-test" }),
  }));
});

test("keeps a pending edit in its panel and never announces a mismatched PATCH response as saved", async () => {
  let finish;
  const fetch = vi.fn().mockResolvedValueOnce(reply({ ...request, can_edit: true }))
    .mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  vi.stubGlobal("fetch", fetch);
  const saving = vi.fn();
  const saved = vi.fn();
  render(<RequestDetails id={41} historical={false} onSaving={saving} onSaved={saved} />);
  fireEvent.change(await screen.findByRole("textbox"), { target: { value: "More water needed." } });
  fireEvent.click(screen.getByRole("button", { name: "Save description" }));
  expect(saving).toHaveBeenLastCalledWith(true);
  expect(screen.getByRole("textbox")).toBeDisabled();
  await act(() => finish(reply({ ...request, id: 42, description: "More water needed." })));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(saved).not.toHaveBeenCalled();
  expect(saving).toHaveBeenLastCalledWith(false);
});

test("a denied owner update drops stale edit controls until permissions are reloaded", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(reply({ ...request, can_edit: true }))
    .mockResolvedValueOnce(reply({ detail: "Forbidden" }, 403)).mockResolvedValueOnce(reply(request)));
  const saved = vi.fn();
  render(<RequestDetails id={41} historical={false} onSaved={saved} />);
  fireEvent.change(await screen.findByRole("textbox"), { target: { value: "More water needed." } });
  fireEvent.click(screen.getByRole("button", { name: "Save description" }));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText(request.description)).toBeVisible();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(saved).not.toHaveBeenCalled();
});

test("historical details have no edit or offer actions even with capability flags", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply({ ...historical, can_edit: true, can_set_priority: true })));
  render(<RequestDetails id={41} historical onGiveAid={vi.fn()} />);
  expect(await screen.findByText(historical.description)).toBeVisible();
  expect(screen.getByText("Historical demonstration", { selector: "dd" })).toBeVisible();
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByRole("combobox")).toBeNull();
});

test.each([
  historical, { ...request, status: "historical_demonstration" }, { ...request, id: 42 },
])("rejects details that disagree with the selected request and allows a fresh read", async (wrong) => {
  const fetch = vi.fn().mockResolvedValueOnce(reply(wrong)).mockResolvedValueOnce(reply(request));
  vi.stubGlobal("fetch", fetch);
  render(<RequestDetails id={41} historical={false} onGiveAid={vi.fn()} />);
  await screen.findByRole("alert");
  expect(screen.queryByRole("article")).toBeNull();
  expect(screen.queryByRole("button", { name: "Give Aid" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText(request.description)).toBeVisible();
});

test("a late previous detail response cannot replace the current selection", async () => {
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const fetch = vi.fn().mockReturnValueOnce(pending).mockResolvedValueOnce(reply(request));
  vi.stubGlobal("fetch", fetch);
  const { rerender } = render(<RequestDetails id={41} historical />);
  rerender(<RequestDetails id={41} historical={false} />);
  expect(await screen.findByText(request.description)).toBeVisible();
  await act(() => finish(reply(historical)));
  expect(screen.queryByText(historical.description)).toBeNull();
});

test.each(["medium", "unclassified"])("staff can confirm an automatic %s priority at its current level", async priority => {
  const pending = { ...request, can_set_priority: true, priority, priority_source: "automatic",
    classification: { inferred_aid_types: [], suggested_priority: priority, emergency_guidance: false } };
  const fetch = vi.fn().mockResolvedValueOnce(reply(pending))
    .mockResolvedValueOnce(reply({ ...pending, priority_source: "staff" }));
  vi.stubGlobal("fetch", fetch);
  const saved = vi.fn();
  render(<RequestDetails id={41} historical={false} onSaved={saved} />);
  const confirm = await screen.findByRole("button", { name: "Confirm priority" });
  expect(confirm).toBeEnabled();
  fireEvent.click(confirm);
  await waitFor(() => expect(saved).toHaveBeenCalledTimes(1));
  expect(fetch).toHaveBeenLastCalledWith("/api/requests/41/", expect.objectContaining({
    method: "PATCH", body: JSON.stringify({ priority }),
  }));
});

test("staff confirmation requires a staff-reviewed response", async () => {
  const pending = { ...request, can_set_priority: true, priority_source: "legacy" };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(pending)));
  const saved = vi.fn();
  render(<RequestDetails id={41} historical={false} onSaved={saved} />);
  fireEvent.click(await screen.findByRole("button", { name: "Confirm priority" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/could not confirm/i);
  expect(saved).not.toHaveBeenCalled();
});
