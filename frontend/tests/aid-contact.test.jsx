import React from "react";
import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { ContactLink } from "../src/map/emergency/CurrentAid.jsx";

test("shows the contact name and a tappable tel link labelled as simulated", () => {
  render(<ContactLink p={{ contact_name: "Exercise Pantry", contact_phone: "780-555-0150" }} />);
  expect(screen.getByRole("link", { name: /780-555-0150/ })).toHaveAttribute("href", "tel:7805550150");
  expect(screen.getByText("Exercise Pantry")).toBeInTheDocument();
  expect(screen.getByText(/Simulated contact/)).toBeInTheDocument();
});

test("renders nothing without a phone (live data)", () => {
  const { container } = render(<ContactLink p={{ provider_name: "Live" }} />);
  expect(container).toBeEmptyDOMElement();
});
