import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import RequestStatus from "../src/pages/admin/RequestStatus.jsx";
import RequestDetails from "../src/pages/admin/RequestDetails.jsx";

test("priority is displayed on approved and in-progress requests and done on resolved requests", () => {
  render(<RequestStatus />);

  const cards = () => screen.getAllByRole("listitem");
  expect(cards().every((card) => card.querySelector(".priority-box"))).toBe(true);

  fireEvent.click(screen.getByRole("button", { name: "In progress" }));
  expect(cards().map((card) => within(card).getByText(/^(low|medium|high)$/i).textContent)).toEqual([
    "Low", "Medium", "High",
  ]);
  expect(cards().every((card) => card.querySelector(".priority-box"))).toBe(true);

  fireEvent.click(screen.getByRole("button", { name: "Resolved" }));
  for (const card of cards()) {
    expect(within(card).getByText("Done")).toHaveClass("status-done");
    expect(card.querySelector(".priority-box")).toContainElement(within(card).getByText("Done"));
  }
});

test("resolved requests show done instead of their priority", () => {
  render(<RequestDetails request={{ status: "Resolved", priority: "high" }} />);
  expect(screen.getByText("Done")).toHaveClass("status-done");
  expect(screen.queryByText("High")).not.toBeInTheDocument();
});
