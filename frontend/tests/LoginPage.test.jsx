import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../src/auth/AuthContext.jsx";
import App from "../src/App.jsx";

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>
  );
}

beforeEach(() => localStorage.clear());

test("app opens on the questionnaire with no login", async () => {
  renderAt("/");
  expect(await screen.findByRole("heading", { name: /contact information/i })).toBeInTheDocument();
  expect(screen.queryByText(/sign in/i)).toBeNull();
});

test("admin area requires staff sign in", () => {
  renderAt("/admin");
  expect(screen.getByRole("heading", { name: /admin sign in/i })).toBeInTheDocument();
  expect(document.querySelector(".entry-page")).not.toBeNull();
});

test.each(["/initalSurvey", "/initialSurvey", "/"])("%s shows the questionnaire", async (path) => {
  renderAt(path);
  expect(await screen.findByRole("heading", { name: /contact information/i })).toBeInTheDocument();
});
