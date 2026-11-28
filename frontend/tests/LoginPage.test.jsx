import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../src/auth/AuthContext.jsx";
import LoginPage from "../src/pages/LoginPage.jsx";

test("renders sign in form", () => {
  render(
    <MemoryRouter>
      <AuthProvider>
        <LoginPage />
      </AuthProvider>
    </MemoryRouter>
  );
  expect(screen.getByRole("heading", { name: /sign in/i })).toBeInTheDocument();
});
