import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter, useLocation } from "react-router-dom";
import App from "../src/App.jsx";
import { setHouseholdToken } from "../src/api/client.js";
import { AuthProvider } from "../src/auth/AuthContext.jsx";
import { POLL_MS } from "../src/hooks/useActiveNotice.js";

const wildfire = { id: 3, title: "Wildfire evacuation", reason: "Smoke", message: "Use Route 8." };
const flood = { id: 4, title: "Flood evacuation", message: "Seek higher ground." };
const answers = { needs_emergency_services: false, needs_medical: false, has_transportation: false, has_food: false, has_water: true, using_evacuation_route: true, family_roster: [], family_accounted: [] };
const saved = { ...answers, id: 10, notice: wildfire.id };

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

function serve({ notice = wildfire, response = null } = {}) {
  const server = { notice, response };
  vi.stubGlobal("fetch", vi.fn(async (url, options) => {
    const ok = async (data) => ({ ok: true, status: 200, json: async () => data });
    if (url === "/api/notices/active/") return ok(await server.notice);
    if (url === "/api/notices/active/response/") {
      if (options.method === "PUT") {
        const form = JSON.parse(options.body);
        if ("notice" in form && form.notice !== server.notice.id) {
          return { ok: false, status: 409, json: async () => ({ detail: "The active notice changed." }) };
        }
        server.response = server.saveResult ?? { ...form, id: 10, notice: server.notice.id };
      }
      return ok(await server.response);
    }
    if (url === "/api/households/me/checkin/") return ok(null);
    if (url === "/api/households/") return ok({ id: 1, access_token: "new-household" });
    if (url === "/api/households/me/") return ok({ id: 1, safety_plan: null, pets: [] });
    if (url === "/api/requests/?is_demonstration=false" || url === "/api/offers/?is_demonstration=false") return ok([]);
    if (url === "/api/requests/1/") return ok({ id: 1, is_demonstration: false, status: "submitted", priority: "low",
      aid_types: ["water"], primary_aid_type: "water", description: "Water delivery requested." });
    throw new Error("Unexpected endpoint " + url);
  }));
  return server;
}

function Path() {
  const location = useLocation();
  return <span data-testid="pathname">{location.pathname}</span>;
}

function visit(path = "/mutual-aid") {
  return render(<MemoryRouter initialEntries={[path]}><App /><Path /></MemoryRouter>);
}

beforeEach(() => {
  setHouseholdToken("my-household");
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const enter = () => screen.queryByRole("button", { name: "Open mutual aid" });

function fillCheckIn() {
  for (const answer of screen.getAllByRole("radio", { name: "No" })) fireEvent.click(answer);
  fireEvent.click(screen.getByRole("button", { name: "Submit" }));
}

test("the evacuation preview waits for an all-clear and yields to a real notice without granting board access", async () => {
  const pending = deferred();
  const server = serve({ notice: pending.promise });
  visit("/Evacuation/");
  expect(screen.queryByText(/no active evacuation notice/i)).toBeNull();
  await act(async () => { pending.resolve(null); });
  expect(await screen.findByText(/no active evacuation notice/i)).toBeVisible();
  expect(screen.getByRole("button", { name: "Submit" })).toBeDisabled();
  expect(enter()).toBeNull();
  expect(fetch.mock.calls.map(([url]) => url)).toContain("/api/households/me/");
  expect(fetch.mock.calls.every(([url, options]) =>
    options.method === "GET" && ["/api/notices/active/", "/api/households/me/", "/api/households/me/checkin/"].includes(url))).toBe(true);

  server.notice = wildfire;
  await act(async () => { vi.advanceTimersByTime(POLL_MS); });
  expect(await screen.findByRole("heading", { name: wildfire.title })).toBeVisible();
  expect(screen.getByRole("alert")).toHaveTextContent(wildfire.reason);
  expect(screen.getByLabelText("Yes, I've eaten")).toBeEnabled();
  expect(screen.queryByText(/no active evacuation notice/i)).toBeNull();
  expect(enter()).toBeNull();
});

test("a direct visit waits for the notice and presents check-in even with an existing response", async () => {
  const active = deferred();
  serve({ notice: active.promise, response: saved });
  visit("/Mutual-Aid//?checkedIn=true");
  expect(screen.queryByRole("heading", { name: "Mutual aid dashboard" })).toBeNull();
  expect(fetch.mock.calls.some(([url]) => url.startsWith("/api/requests/"))).toBe(false);
  await act(async () => { active.resolve(wildfire); });
  await screen.findByText(/your answers were sent/i);
  expect(screen.getByTestId("pathname")).toHaveTextContent("/evacuation");
  expect(screen.getByRole("form", { name: "Check-in questions" })).toBeVisible();
  expect(enter()).toBeVisible();
});

test("a pre-route check-in stays gated until the resident answers the new route question", async () => {
  serve({ response: { ...saved, using_evacuation_route: null } });
  visit("/mutual-aid");
  await screen.findByText(/your answers were sent/i);
  expect(enter()).toBeNull();
  expect(screen.getByRole("button", { name: "Submit" })).toBeDisabled();
  fireEvent.click(screen.getByLabelText("No", { selector: 'input[name="route"]' }));
  fireEvent.click(screen.getByRole("button", { name: "Submit" }));
  fireEvent.click(await screen.findByRole("button", { name: "Not now" }));
  expect(enter()).toBeVisible();
});

test("a map selection survives active-notice check-in without granting early board access", async () => {
  serve();
  visit("/mutual-aid?aid=request-1");
  await screen.findByRole("heading", { name: wildfire.title });
  expect(screen.getByTestId("pathname")).toHaveTextContent("/evacuation");
  expect(enter()).toBeNull();
  expect(fetch.mock.calls.some(([url]) => url.startsWith("/api/requests/"))).toBe(false);
  fillCheckIn();
  fireEvent.click(await screen.findByRole("button", { name: "Not now" }));
  fireEvent.click(await screen.findByRole("button", { name: "Open mutual aid" }));
  expect(await screen.findByRole("heading", { name: "Request details" })).toBeVisible();
  expect(await screen.findByText("Water delivery requested.")).toBeVisible();
});

test("a new household can check in, intentionally open mutual aid, and return to its saved check-in", async () => {
  setHouseholdToken(null);
  serve();
  visit("/evacuation");
  await screen.findByRole("heading", { name: wildfire.title });
  expect(enter()).toBeNull();
  fillCheckIn();
  fireEvent.click(await screen.findByRole("button", { name: "Not now" }));
  fireEvent.click(await screen.findByRole("button", { name: "Open mutual aid" }));
  expect(screen.getByTestId("pathname")).toHaveTextContent("/mutual-aid");
  expect(await screen.findByRole("heading", { name: "Mutual aid dashboard" })).toBeVisible();
  expect(screen.getByRole("alert")).toHaveTextContent(wildfire.reason);
  expect(screen.getByRole("alert")).toHaveTextContent(wildfire.message);
  fireEvent.click(screen.getByRole("link", { name: "Return to check-in" }));
  expect(await screen.findByText(/your answers were sent/i)).toBeVisible();
  expect(screen.getByTestId("pathname")).toHaveTextContent("/evacuation");
});

test("a new notice and a household change each close the board and reset the check-in", async () => {
  const server = serve({ response: saved });
  visit();
  fireEvent.click(await screen.findByRole("button", { name: "Open mutual aid" }));
  server.notice = flood;
  server.response = { ...saved, notice: flood.id };
  await act(async () => { vi.advanceTimersByTime(POLL_MS); });
  expect(screen.getByRole("heading", { name: flood.title })).toBeVisible();
  expect(screen.getByRole("form", { name: "Check-in questions" })).toBeVisible();
  fireEvent.click(await screen.findByRole("button", { name: "Open mutual aid" }));
  expect(screen.getByRole("heading", { name: "Mutual aid dashboard" })).toBeVisible();
  server.response = null;
  setHouseholdToken("another-household");
  await act(async () => { window.dispatchEvent(new Event("storage")); });
  expect(screen.getByRole("form", { name: "Check-in questions" })).toBeVisible();
  expect(enter()).toBeNull();
  expect(screen.getByRole("button", { name: "Submit" })).toBeDisabled();
});

test("a delayed prior notice response cannot populate the new notice or open its board", async () => {
  const original = deferred();
  const server = serve({ response: original.promise });
  visit();
  await screen.findByRole("heading", { name: wildfire.title });
  server.notice = flood;
  server.response = null;
  await act(async () => { vi.advanceTimersByTime(POLL_MS); });
  expect(screen.getByRole("heading", { name: flood.title })).toBeVisible();
  await act(async () => { original.resolve(saved); });
  expect(screen.queryByText(/your answers were sent/i)).toBeNull();
  expect(screen.getByRole("button", { name: "Submit" })).toBeDisabled();
  expect(enter()).toBeNull();
});

test("reloading the dashboard history entry returns to evacuation check-in", async () => {
  serve({ response: saved });
  const first = visit("/evacuation");
  fireEvent.click(await screen.findByRole("button", { name: "Open mutual aid" }));
  expect(await screen.findByRole("heading", { name: "Mutual aid dashboard" })).toBeVisible();
  first.unmount();
  visit({ pathname: "/mutual-aid", state: { fromCheckIn: true } });
  expect(await screen.findByRole("form", { name: "Check-in questions" })).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Mutual aid dashboard" })).toBeNull();
});

test("a check-in saved as the server changes notices cannot open the board for the displayed notice", async () => {
  const server = serve({ response: saved });
  server.saveResult = { ...saved, notice: flood.id };
  visit();
  await screen.findByRole("button", { name: "Open mutual aid" });
  fireEvent.click(screen.getByRole("button", { name: "Submit" }));
  expect(await screen.findByText(/the active notice changed/i)).toBeVisible();
  expect(enter()).toBeNull();
});

test("a failed first notice lookup explains how to recover and retries before opening mutual aid", async () => {
  const unavailable = deferred();
  const server = serve({ notice: unavailable.promise });
  visit();
  await act(async () => { unavailable.resolve(Promise.reject(new Error("offline"))); });
  expect(screen.getByRole("alert")).toHaveTextContent(/connection/i);
  expect(screen.queryByRole("heading", { name: "Mutual aid dashboard" })).toBeNull();
  server.notice = null;
  await act(async () => { vi.advanceTimersByTime(POLL_MS); });
  expect(screen.getByRole("heading", { name: "Mutual aid dashboard" })).toBeVisible();
});

test("a first check-in sends the displayed notice and guides the resident after a 409", async () => {
  const server = serve();
  visit();
  await screen.findByRole("heading", { name: wildfire.title });
  server.notice = flood;
  fillCheckIn();
  expect(await screen.findByText(/check in again/i)).toBeVisible();
  expect(enter()).toBeNull();
  expect(server.response).toBeNull();
  await act(async () => { vi.advanceTimersByTime(POLL_MS); });
  expect(screen.getByRole("heading", { name: flood.title })).toBeVisible();
  expect(screen.getByRole("button", { name: "Submit" })).toBeDisabled();
});

test("returning from admin waits for a fresh notice check before showing the resident board", async () => {
  const server = serve({ notice: null });
  render(
    <MemoryRouter initialEntries={["/mutual-aid"]}>
      <Link to="/admin/login">Visit admin</Link><Link to="/mutual-aid">Visit board</Link>
      <AuthProvider><App /></AuthProvider>
    </MemoryRouter>
  );
  await screen.findByRole("heading", { name: "Mutual aid dashboard" });
  fireEvent.click(screen.getByRole("link", { name: "Visit admin" }));
  expect(screen.getByRole("heading", { name: "Admin sign in" })).toBeVisible();
  const pending = deferred();
  server.notice = pending.promise;
  fireEvent.click(screen.getByRole("link", { name: "Visit board" }));
  expect(screen.queryByRole("heading", { name: "Mutual aid dashboard" })).toBeNull();
  await act(async () => { pending.resolve(flood); });
  expect(screen.getByRole("heading", { name: flood.title })).toBeVisible();
});
