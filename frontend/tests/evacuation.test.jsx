import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../src/App.jsx";
import { AuthProvider } from "../src/auth/AuthContext.jsx";

// Fake API: active notice toggled by the test, household + response stored in memory.
let notice, response, household, puts, checkins, checkin;
function fakeServer() {
  notice = null; response = null; puts = []; checkins = []; checkin = null;
  household = { id: 1, access_token: "tok", safety_plan: { muster_point: "High school", safe_exits: "Back door" } };
  globalThis.fetch = vi.fn(async (url, opts = {}) => {
    const body = opts.body ? JSON.parse(opts.body) : null;
    const ok = (data, status = 200) => ({ ok: true, status, json: async () => data });
    const nf = { ok: false, status: 404, json: async () => ({}) };
    if (url === "/api/notices/active/") return ok(notice);
    if (url === "/api/households/me/checkin/") {
      if (opts.method === "PUT") { checkins.push(body); checkin = { ...body, id: 1 }; }
      return ok(checkin);
    }
    if (url === "/api/notices/active/response/") {
      if (!notice) return nf;
      if (opts.method === "PUT") {
        puts.push(body);
        response = { ...body, id: 1 };
      }
      return ok(response);
    }
    if (url === "/api/households/me/") return opts.headers["X-Household-Token"] === "tok" ? ok(household) : nf;
    return nf;
  });
}

const renderApp = (path = "/") =>
  render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>);

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("evac_household_token", "tok");
  fakeServer();
});

test("an active notice switches the resident app into the evacuation stage with the form and plan", async () => {
  notice = { id: 5, title: "Wildfire", reason: "Fire moving toward Elm Rd", message: "Leave via Route 9" };
  renderApp();
  expect(await screen.findByRole("heading", { name: "Wildfire" })).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent(/evacuation alert/i);
  expect(screen.getByRole("alert")).toHaveTextContent("Fire moving toward Elm Rd");
  expect(screen.getByText("Are you in a safe location?")).toBeInTheDocument();
  expect(screen.getByText("Do you have transportation?")).toBeInTheDocument();
  expect(await screen.findByText("High school")).toBeInTheDocument();
});

test("without a notice the resident sees the welcome screen", async () => {
  renderApp();
  expect(await screen.findByRole("link", { name: /get started/i })).toBeInTheDocument();
});

test("submitting the status form saves answers for the notice", async () => {
  notice = { id: 5, title: "Flood", message: "" };
  renderApp();
  await screen.findByRole("alert");
  const submit = screen.getByRole("button", { name: "Submit" });
  expect(submit).toBeDisabled();
  const group = (legend) => screen.getByText(legend).closest("fieldset");
  const pick = (legend, label) => fireEvent.click(group(legend).querySelectorAll("input[type=radio]")[label === "Yes" ? 0 : 1]);
  pick("Are you in a safe location?", "No");
  fireEvent.click(screen.getByLabelText("Water"));
  pick("Do you need medical attention?", "Yes");
  pick("Do you have transportation?", "No");
  fireEvent.click(submit);
  await waitFor(() => expect(puts).toHaveLength(1));
  expect(puts[0]).toMatchObject({ is_safe: false, has_water: true, has_food: false, needs_medical: true, has_transportation: false });
  expect(await screen.findByRole("status")).toHaveTextContent(/sent/i);
});

test("a direct load of /evacuation with an active notice shows the evacuation page", async () => {
  notice = { id: 5, title: "Wildfire", reason: "Fire near Elm Rd", message: "" };
  renderApp("/evacuation");
  expect(await screen.findByRole("heading", { name: "Wildfire" })).toBeInTheDocument();
});

test("/evacuation without an active notice lets the user answer the sample questions and saves them", async () => {
  renderApp("/evacuation");
  expect(await screen.findByText(/no active evacuation notice/i)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Submit" })).toBeDisabled();
  const pick = (legend, label) =>
    fireEvent.click(screen.getByText(legend).closest("fieldset").querySelectorAll("input[type=radio]")[label === "Yes" ? 0 : 1]);
  pick("Are you in a safe location?", "No");
  pick("Do you need medical attention?", "Yes");
  pick("Do you have transportation?", "Yes");
  fireEvent.click(screen.getByRole("button", { name: "Submit" }));
  await waitFor(() => expect(checkins).toHaveLength(1));
  expect(checkins[0]).toMatchObject({ is_safe: false, needs_medical: true, has_transportation: true });
  expect(puts).toHaveLength(0);
});

test("the safety plan can be opened on /evacuation without losing check-in answers, with or without a notice", async () => {
  notice = { id: 5, title: "Wildfire", reason: "Fire", message: "" };
  const { unmount } = renderApp("/evacuation");
  await screen.findByRole("heading", { name: "Wildfire" });
  fireEvent.click(screen.getByLabelText("Food"));
  fireEvent.click(screen.getByText("Open my safety plan"));
  expect(screen.getByText("High school")).toBeVisible();
  expect(screen.getByLabelText("Food")).toBeChecked();
  unmount();
  notice = null;
  renderApp("/evacuation");
  expect(await screen.findByText("Open my safety plan")).toBeInTheDocument();
  expect(await screen.findByText("High school")).toBeInTheDocument();
});

test("the evacuation page reassures the user and points them to their safety plan", async () => {
  notice = { id: 5, title: "Wildfire", reason: "Fire", message: "" };
  renderApp("/evacuation");
  await screen.findByRole("heading", { name: "Wildfire" });
  expect(screen.getByRole("heading", { name: /stay calm\. take a deep breath/i })).toBeInTheDocument();
  fireEvent.click(screen.getByText("Open my safety plan"));
  expect(await screen.findByText("High school")).toBeVisible();
});
