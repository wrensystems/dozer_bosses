import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../src/App.jsx";
import { AuthProvider } from "../src/auth/AuthContext.jsx";
import { safetyPlanFilled, STEPS } from "../src/pages/onboarding/surveyModel.js";

const household = { id: 1, members: [], dependents: [], pets: [], vehicles: [], safety_plan: { muster_point: "Town hall" } };

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("evac_household_token", "t");
  globalThis.fetch = vi.fn(async (url) => {
    if (String(url).includes("notices/active")) return { ok: true, status: 200, json: async () => null };
    return { ok: true, status: 200, json: async () => household };
  });
});

test("safetyPlanFilled needs plan content and the last step reached", () => {
  const last = STEPS.length - 1;
  expect(safetyPlanFilled({ safety_plan: {} }, last)).toBe(false);
  expect(safetyPlanFilled({ safety_plan: { muster_point: "x" } }, 2)).toBe(false);
  expect(safetyPlanFilled({ safety_plan: { muster_point: "x" } }, last)).toBe(true);
  expect(safetyPlanFilled({ survey_completed: true, safety_plan: { muster_point: "x" } }, 0)).toBe(true);
});

test("/safetyPlan shows the saved plan with edit links", async () => {
  render(<MemoryRouter initialEntries={["/safetyPlan"]}><AuthProvider><App /></AuthProvider></MemoryRouter>);
  expect(await screen.findByRole("heading", { name: /review my safety plan/i })).toBeInTheDocument();
  expect(await screen.findByText("Town hall")).toBeInTheDocument();
  expect(screen.getAllByRole("link", { name: /back to questionnaire/i })).toHaveLength(2);
  fireEvent.click(screen.getAllByRole("button", { name: /^Edit/ })[0]);
  expect(localStorage.getItem("evac_survey_step")).toBe("6");
});

test("the safety plan is a checklist with progress that persists per device", async () => {
  localStorage.setItem("evac_household_token", "tok");
  const { unmount } = render(<MemoryRouter initialEntries={["/safetyPlan"]}><AuthProvider><App /></AuthProvider></MemoryRouter>);
  const status = await screen.findByTestId("plan-progress");
  expect(status).toHaveTextContent(/^0 of \d+ done$/);
  fireEvent.click(screen.getAllByRole("checkbox")[0]);
  expect(screen.getByTestId("plan-progress")).toHaveTextContent(/^1 of \d+ done$/);
  unmount();
  render(<MemoryRouter initialEntries={["/safetyPlan"]}><AuthProvider><App /></AuthProvider></MemoryRouter>);
  expect(await screen.findByTestId("plan-progress")).toHaveTextContent(/^1 of \d+ done$/);
});
