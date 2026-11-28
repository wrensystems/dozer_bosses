import React from "react";
import { render, screen } from "@testing-library/react";
import LoginPage from "../src/pages/LoginPage.jsx";

test("renders the three entry options", () => {
  render(<LoginPage />);

  expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual([
    "I'm in an emergency",
    "I'm an admin",
    "Login/Signup",
  ]);
});
