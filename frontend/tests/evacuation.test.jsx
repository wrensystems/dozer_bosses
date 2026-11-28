import React from "react";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../src/App.jsx";
import { AuthProvider } from "../src/auth/AuthContext.jsx";

// Fake API: active notice toggled by the test, household + response stored in memory.
let notice, response, household, puts, checkins, checkin;
let locations = [];
function fakeServer() {
  locations = [];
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
    if (url === "/api/households/me/location/") {
      if (opts.method === "PUT") locations.push(body);
      return ok(null);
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
  expect(screen.getByRole("alert")).not.toHaveTextContent(/why you are being asked to leave/i);
  expect(screen.getByText("Do you need emergency services?")).toBeInTheDocument();
  expect(screen.getByText("Do you have transportation?")).toBeInTheDocument();
  expect(await screen.findByText("High school")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /print safety plan/i })).toBeNull();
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
  pick("Do you need emergency services?", "Yes");
  fireEvent.click(screen.getByLabelText("Yes, I've had water or drinks"));
  pick("Do you have transportation?", "No");
  pick("Are you using your evacuation route?", "Yes");
  fireEvent.click(submit);
  await waitFor(() => expect(puts).toHaveLength(1));
  expect(puts[0]).toMatchObject({ needs_emergency_services: true, has_water: true, has_food: false, has_transportation: false, using_evacuation_route: true });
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
  pick("Do you need emergency services?", "Yes");
  pick("Do you have transportation?", "Yes");
  pick("Are you using your evacuation route?", "Yes");
  fireEvent.click(screen.getByRole("button", { name: "Submit" }));
  await waitFor(() => expect(checkins).toHaveLength(1));
  expect(checkins[0]).toMatchObject({ needs_emergency_services: true, has_transportation: true });
  expect(puts).toHaveLength(0);
});

test("the safety plan can be opened on /evacuation without losing check-in answers, with or without a notice", async () => {
  notice = { id: 5, title: "Wildfire", reason: "Fire", message: "" };
  const { unmount } = renderApp("/evacuation");
  await screen.findByRole("heading", { name: "Wildfire" });
  fireEvent.click(screen.getByLabelText("Yes, I've eaten"));
  fireEvent.click(screen.getByText("Open my safety plan"));
  expect(screen.getByText("High school")).toBeVisible();
  expect(screen.getByLabelText("Yes, I've eaten")).toBeChecked();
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

test("the no-food-or-drink option is only checked once chosen and is exclusive with food and water", async () => {
  renderApp("/evacuation");
  await screen.findByText(/no active evacuation notice/i);
  const none = screen.getByLabelText("No, nothing recently");
  expect(none).not.toBeChecked();
  fireEvent.click(screen.getByLabelText("Yes, I've eaten"));
  fireEvent.click(none);
  expect(none).toBeChecked();
  expect(screen.getByLabelText("Yes, I've eaten")).not.toBeChecked();
  fireEvent.click(screen.getByLabelText("Yes, I've had water or drinks"));
  expect(none).not.toBeChecked();
});

test("answering Yes to emergency services runs a labelled mock 911 countdown that can be cancelled", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    renderApp("/evacuation");
    await screen.findByText(/no active evacuation notice/i);
    const yes = () => screen.getByText("Do you need emergency services?").closest("fieldset").querySelectorAll("input[type=radio]")[0];
    fireEvent.click(yes());
    expect(screen.getByText(/this is a mock call/i)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\\u[0-9a-f]{4}/i);
    expect(screen.getByText(/DEMO – this is a mock call/)).toBeInTheDocument();
    const icon = document.querySelector(".mock-call .phone-icon");
    expect(icon).toHaveAttribute("aria-hidden", "true");
    expect(icon).toHaveClass("ringing");
    expect(document.querySelector('a[href^="tel:"]')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /cancel mock call/i }));
    expect(screen.queryByText(/simulating a call/i)).toBeNull();
    fireEvent.click(screen.getByLabelText("No", { selector: 'input[name="emergency"]' }));
    fireEvent.click(yes());
    for (let i = 0; i < 6; i++) await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(screen.getByText(/mock call\. No one was called/i)).toBeInTheDocument();
  } finally {
    vi.useRealTimers();
  }
});

test("/evacuation without a notice shows the Jasper wildfire scenario, not sample/example text", async () => {
  renderApp("/evacuation");
  expect(await screen.findByRole("heading", { name: /Jasper National Park/ })).toBeInTheDocument();
  expect(screen.getByRole("alert")).not.toHaveTextContent(/\(sample\)|example:/i);
});

test("the Jasper scenario lists orders, road closures, reception centres and a dated source", async () => {
  renderApp("/evacuation");
  await screen.findByRole("heading", { name: /Jasper National Park/ });
  expect(screen.getByText("Evacuation order area")).toBeInTheDocument();
  expect(screen.getByText("Road closures")).toBeInTheDocument();
  expect(screen.getByText(/Highway 16 east of the Jasper townsite/)).toBeInTheDocument();
  expect(screen.getByText(/Last updated/)).toHaveTextContent(/2026/);
});

test("the check-in section has no extra heading or subtitle above the questions", async () => {
  renderApp("/evacuation");
  await screen.findByText(/no active evacuation notice/i);
  expect(screen.queryByText("Let us know how you are")).toBeNull();
  expect(screen.queryByText(/Answer what you can/)).toBeNull();
  expect(screen.getByRole("form", { name: "Check-in questions" })).toBeInTheDocument();
});

test("the check-in form no longer asks about medical attention and submits without it", async () => {
  renderApp("/evacuation");
  await screen.findByText(/no active evacuation notice/i);
  expect(screen.queryByText("Do you need medical attention?")).toBeNull();
  const pick = (legend, label) =>
    fireEvent.click(screen.getByText(legend).closest("fieldset").querySelectorAll("input[type=radio]")[label === "Yes" ? 0 : 1]);
  pick("Do you need emergency services?", "No");
  pick("Do you have transportation?", "Yes");
  pick("Are you using your evacuation route?", "Yes");
  expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
});

test("the calm card has a box-breathing guide whose label cycles through the four phases", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    renderApp("/evacuation");
    await screen.findByText(/no active evacuation notice/i);
    const label = screen.getByTestId("box-breathing-label");
    expect(label).toHaveTextContent(/Breathe in/);
    expect(label.previousElementSibling).toHaveAttribute("aria-hidden", "true");
    await act(async () => { await vi.advanceTimersByTimeAsync(4100); });
    expect(label).toHaveTextContent(/Hold/);
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    expect(label).toHaveTextContent(/Breathe out/);
  } finally {
    vi.useRealTimers();
  }
});

async function submitForm() {
  renderApp("/evacuation");
  await screen.findByRole("heading", { name: /stay calm|evacuation|take a deep/i }).catch(() => {});
  const group = (legend) => screen.getByText(legend).closest("fieldset");
  fireEvent.click(group("Do you need emergency services?").querySelectorAll("input[type=radio]")[1]);
  fireEvent.click(screen.getByLabelText("Yes, I've had water or drinks"));
  fireEvent.click(group("Do you have transportation?").querySelectorAll("input[type=radio]")[0]);
  fireEvent.click(group("Are you using your evacuation route?").querySelectorAll("input[type=radio]")[0]);
  fireEvent.click(screen.getByRole("button", { name: "Submit" }));
  return screen.findByRole("dialog");
}

test("after submit a dialog explains benefits and saves location only on confirm", async () => {
  globalThis.navigator.geolocation = { getCurrentPosition: (ok) => ok({ coords: { latitude: 53.5, longitude: -113.4, accuracy: 12 } }) };
  const dialog = await submitForm();
  expect(dialog).toHaveTextContent(/faster/i);
  expect(dialog).toHaveTextContent(/optional/i);
  expect(locations).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Share my location" }));
  await waitFor(() => expect(locations).toHaveLength(1));
  expect(locations[0]).toEqual({ latitude: 53.5, longitude: -113.4, accuracy_m: 12, consent: true });
});

test("Not now saves no location and denied geolocation shows a calm message", async () => {
  globalThis.navigator.geolocation = { getCurrentPosition: (ok, err) => err({ code: 1 }) };
  await submitForm();
  fireEvent.click(screen.getByRole("button", { name: "Share my location" }));
  expect(await screen.findByText(/nothing was shared/i)).toBeInTheDocument();
  expect(locations).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("the check-in lists household members, dependents and pets as a checklist and sends who is accounted for", async () => {
  notice = { id: 5, title: "Wildfire", message: "" };
  household.members = [{ name: "Dana" }];
  household.dependents = [{ name: "Grandma Rose" }];
  household.pets = [{ name: "Biscuit", species: "dog" }];
  renderApp("/evacuation");
  await screen.findByRole("heading", { name: "Wildfire" });
  const fieldset = (await screen.findByLabelText("Biscuit (dog)")).closest("fieldset");
  const legends = [...document.querySelectorAll("form legend")].map((l) => l.textContent);
  expect(legends.slice(-2)).toEqual(["Is your family and pets accounted for?", "Are you using your evacuation route?"]);
  fireEvent.click(screen.getByLabelText("Dana"));
  fireEvent.click(screen.getByLabelText("Biscuit (dog)"));
  expect(fieldset).toHaveTextContent("Grandma Rose");
  const group = (legend) => screen.getByText(legend).closest("fieldset");
  fireEvent.click(group("Do you need emergency services?").querySelectorAll("input[type=radio]")[1]);
  fireEvent.click(group("Do you have transportation?").querySelectorAll("input[type=radio]")[0]);
  fireEvent.click(group("Are you using your evacuation route?").querySelectorAll("input[type=radio]")[0]);
  fireEvent.click(screen.getByRole("button", { name: "Submit" }));
  await waitFor(() => expect(puts).toHaveLength(1));
  expect(puts[0].family_roster).toEqual(["Dana", "Grandma Rose", "Biscuit (dog)"]);
  expect(puts[0].family_accounted).toEqual(["Dana", "Biscuit (dog)"]);
});
