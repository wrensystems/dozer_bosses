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

test("the safety plan is a checklist whose ticks persist per device", async () => {
  localStorage.setItem("evac_household_token", "tok");
  const { unmount } = render(<MemoryRouter initialEntries={["/safetyPlan"]}><AuthProvider><App /></AuthProvider></MemoryRouter>);
  await screen.findByText("Town hall");
  expect(screen.queryByText(/ done$/)).toBeNull();
  fireEvent.click(screen.getAllByRole("checkbox")[0]);
  unmount();
  render(<MemoryRouter initialEntries={["/safetyPlan"]}><AuthProvider><App /></AuthProvider></MemoryRouter>);
  await screen.findByText("Town hall");
  expect(screen.getAllByRole("checkbox")[0]).toBeChecked();
});

test("back button reads Back to dashboard once the survey is complete", async () => {
  household.survey_completed = true;
  render(<MemoryRouter initialEntries={["/safetyPlan"]}><AuthProvider><App /></AuthProvider></MemoryRouter>);
  const links = await screen.findAllByRole("link", { name: "Back to dashboard" });
  expect(links[0]).toHaveAttribute("href", "/evacueeDashboard");
  expect(screen.queryByRole("link", { name: "Back to questionnaire" })).toBeNull();
  delete household.survey_completed;
});

test("back button stays Back to questionnaire before the survey is complete", async () => {
  render(<MemoryRouter initialEntries={["/safetyPlan"]}><AuthProvider><App /></AuthProvider></MemoryRouter>);
  expect((await screen.findAllByRole("link", { name: "Back to questionnaire" }))[0]).toHaveAttribute("href", "/initalSurvey");
});
