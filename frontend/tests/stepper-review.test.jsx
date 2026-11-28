import React from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Survey from "../src/pages/onboarding/Survey.jsx";
import { validateValue, STEPS, stepStatus } from "../src/pages/onboarding/surveyModel.js";

beforeEach(() => {
  localStorage.clear();
  globalThis.fetch = vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }));
});

const renderSurvey = () => render(<MemoryRouter><Survey /></MemoryRouter>);

test("validators flag bad email/phone and ignore empty values", () => {
  expect(validateValue("email", "nope")).toMatch(/valid email/i);
  expect(validateValue("tel", "12")).toMatch(/valid phone/i);
  expect(validateValue("email", "a@b.co")).toBe("");
  expect(validateValue("tel", "")).toBe("");
});

test("inline validation shows a message for an invalid email", async () => {
  renderSurvey();
  fireEvent.change(await screen.findByLabelText("Email"), { target: { value: "nope" } });
  expect(screen.getByRole("alert")).toHaveTextContent(/valid email/i);
});

test("stepper marks the current step and lets you jump to any step", async () => {
  renderSurvey();
  const first = await screen.findByRole("button", { name: /step 1: contact/i });
  expect(first).toHaveAttribute("aria-current", "step");
  fireEvent.click(screen.getByRole("button", { name: /step 3: home address/i }));
  expect(await screen.findByRole("heading", { name: /home address/i })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /step 3: home address/i })).toHaveAttribute("aria-current", "step");
});

test("review shows unsaved answers, flags incomplete sections, and Edit returns to that step", async () => {
  renderSurvey();
  fireEvent.change(await screen.findByLabelText("Primary contact name"), { target: { value: "David T" } });
  fireEvent.click(screen.getByRole("button", { name: /review my information/i }));

  const review = screen.getByRole("region", { name: /review my information/i });
  expect(within(review).getByText("David T")).toBeInTheDocument();
  expect(within(review).getAllByText("Needs info").length).toBeGreaterThan(0);
  expect(within(review).getByRole("button", { name: /save & finish/i })).toBeDisabled();

  fireEvent.click(within(review).getByRole("button", { name: "Edit Home address" }));
  expect(await screen.findByRole("heading", { name: /home address/i })).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: /your information/i })).toBeNull();
});

test("closing review returns to the step the resident was on", async () => {
  renderSurvey();
  await screen.findByLabelText("Primary contact name");
  fireEvent.click(screen.getByRole("button", { name: /review my information/i }));
  fireEvent.click(screen.getByRole("button", { name: /back to questionnaire/i }));
  expect(screen.getByLabelText("Primary contact name")).toBeInTheDocument();
});

test("only steps with data get a check mark", () => {
  const idx = STEPS.findIndex((s) => s.id === "vehicles");
  expect(stepStatus(idx, { vehicles: [] }, 12)).toBe("skipped");
  expect(stepStatus(idx, { vehicles: [] }, 0)).toBe("empty");
  expect(stepStatus(idx, { vehicles: [{ description: "Truck" }] }, 0)).toBe("done");
  const plan = STEPS.findIndex((s) => s.id.startsWith("plan-"));
  expect(stepStatus(plan, { safety_plan: {} }, 12)).toBe("skipped");
  expect(stepStatus(0, {}, 12)).toBe("todo");
});

test("pets can be added on the other-family step and appear in the review", async () => {
  renderSurvey();
  fireEvent.click(await screen.findByRole("button", { name: /step 4: other family & pets/i }));
  fireEvent.click(screen.getAllByRole("button", { name: "Add" })[1]);
  fireEvent.change(screen.getByLabelText("Pet name"), { target: { value: "Rex" } });
  fireEvent.change(screen.getByLabelText(/^Type/), { target: { value: "dog" } });
  fireEvent.click(screen.getByLabelText(/needs a carrier/i));
  fireEvent.click(screen.getByRole("button", { name: /review my information/i }));
  expect(screen.getByText("Rex, dog, needs carrier")).toBeInTheDocument();
});

test("only steps with data are filled; empty ones stay white", async () => {
  renderSurvey();
  fireEvent.change(await screen.findByLabelText("Primary contact name"), { target: { value: "Ada" } });
  fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "5550100" } });
  const dots = screen.getAllByRole("button", { name: /^Step \d+:/ });
  expect(dots.filter((d) => d.className.includes("done"))).toHaveLength(0); // contact is the current step
  fireEvent.click(dots[3]);
  const after = screen.getAllByRole("button", { name: /^Step \d+:/ });
  expect(after[0].className).toMatch(/done/);
  expect(after.filter((d) => d.className.includes("done"))).toHaveLength(1);
});

test("the step title is marked sticky in the questionnaire", () => {
  renderSurvey();
  expect(screen.getByText(/Step 1 of/).closest("p")).toHaveClass("sticky-title");
});

test("a completed survey swaps Review my information for Back to dashboard", async () => {
  localStorage.setItem("evac_survey_reached", String(STEPS.length));
  localStorage.setItem("evac_household_token", "t");
  globalThis.fetch = vi.fn(async () => ({
    ok: true, status: 200,
    json: async () => ({
      id: 1, survey_completed: true, contact_name: "Ada", phone: "7805550100", email: "a@b.co",
      street_address: "1 Main", city: "Jasper", state: "AB", postal_code: "T0E0E0",
      members: [{ name: "Ada", age: 40 }], dependents: [], pets: [], vehicles: [], safety_plan: {},
    }),
  }));
  renderSurvey();
  expect(await screen.findByRole("link", { name: "Back to dashboard" })).toHaveAttribute("href", "/evacueeDashboard");
  expect(screen.queryByRole("button", { name: /review my information/i })).toBeNull();
});
