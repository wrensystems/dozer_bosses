import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Survey from "../src/pages/onboarding/Survey.jsx";

// Minimal in-memory stand-in for the Django API (replace-on-PUT, token lookup).
function fakeServer() {
  let row = null;
  globalThis.fetch = vi.fn(async (url, opts = {}) => {
    const body = opts.body ? JSON.parse(opts.body) : null;
    const token = opts.headers?.["X-Household-Token"];
    const ok = (data, status = 200) => ({ ok: true, status, json: async () => data });
    const nf = { ok: false, status: 404, json: async () => ({ detail: "Household not found." }) };
    if (url === "/api/households/" && opts.method === "POST") {
      row = { ...body, id: 1, access_token: "tok" };
      return ok(row, 201);
    }
    if (url === "/api/households/me/") {
      if (!row || token !== row.access_token) return nf;
      if (opts.method === "PUT") row = { ...row, ...body, id: 1, access_token: "tok" };
      return ok(row);
    }
    return nf;
  });
}

const renderSurvey = () =>
  render(<MemoryRouter><Survey /></MemoryRouter>);

beforeEach(() => {
  localStorage.clear();
  fakeServer();
});

test("saved answers are reloaded after remount and when navigating Back", async () => {
  const first = renderSurvey();
  fireEvent.change(await screen.findByLabelText(/primary contact name/i), { target: { value: "David T" } });
  fireEvent.click(screen.getByRole("button", { name: /save & continue/i }));

  await screen.findByRole("heading", { name: /who lives in your home/i });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ada" } });
  fireEvent.click(screen.getByRole("button", { name: /save & continue/i }));

  await screen.findByRole("heading", { name: /home address/i });
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(await screen.findByDisplayValue("Ada")).toBeInTheDocument();

  first.unmount();
  renderSurvey();
  // resumes on the step we left (members), so check it and the earlier step were reloaded
  expect(await screen.findByDisplayValue("Ada")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(await screen.findByDisplayValue("David T")).toBeInTheDocument();
});

test("a stale token is cleared with a visible notice instead of silently showing an empty form", async () => {
  localStorage.setItem("evac_household_token", "gone");
  renderSurvey();
  expect(await screen.findByText(/couldn't find your previously saved plan/i)).toBeInTheDocument();
  expect(localStorage.getItem("evac_household_token")).toBeNull();
});

test("reloading resumes on the step the resident was on", async () => {
  const first = renderSurvey();
  fireEvent.change(await screen.findByLabelText(/primary contact name/i), { target: { value: "David T" } });
  fireEvent.click(screen.getByRole("button", { name: /save & continue/i }));
  await screen.findByRole("heading", { name: /who lives in your home/i });
  first.unmount();
  renderSurvey();
  expect(await screen.findByRole("heading", { name: /who lives in your home/i })).toBeInTheDocument();
});
