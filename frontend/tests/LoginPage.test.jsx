import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../src/auth/AuthContext.jsx";
import App from "../src/App.jsx";
import * as client from "../src/api/client.js";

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

test("app opens on the welcome screen with no login, and Get started leads to the questionnaire", async () => {
  renderAt("/");
  expect(await screen.findByRole("heading", { name: /leave a wildfire safely/i })).toBeInTheDocument();
  expect(screen.queryByText(/sign in/i)).toBeNull();
  fireEvent.click(screen.getByRole("link", { name: /get started/i }));
  expect(await screen.findByRole("heading", { name: /contact information/i })).toBeInTheDocument();
});

test("/welcomeScreen shows the welcome screen", async () => {
  renderAt("/welcomeScreen");
  expect(await screen.findByRole("heading", { name: /stay up to date/i })).toBeInTheDocument();
});

test("admin area requires staff sign in", () => {
  renderAt("/admin");
  expect(screen.getByRole("heading", { name: /admin sign in/i })).toBeInTheDocument();
  expect(document.querySelector(".entry-page")).not.toBeNull();
});

test.each([
  ["incident", "Employee/unit ID", true],
  ["government", "ID", false],
  ["community", "Name", false],
])("staff sign in with %s controls send notice visibility across reloads", async (role, idLabel, showsNotice) => {
  const login = vi.spyOn(client, "login").mockResolvedValue({
    token: "test-token",
    user: { username: "admin", is_staff: true, is_incident_commander: showsNotice },
  });
  try {
    const { unmount } = renderAt("/admin/login");
    fireEvent.change(screen.getByRole("combobox", { name: "Role" }), { target: { value: role } });
    fireEvent.change(screen.getByLabelText(idLabel), { target: { value: "admin" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "password" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { name: "Admin Dashboard" })).toBeInTheDocument();
    expect(Boolean(screen.queryByRole("link", { name: "Send Notice" }))).toBe(showsNotice);
    if (showsNotice) expect(screen.getByRole("link", { name: "Send Notice" })).toHaveAttribute("href", "/admin/send-notice");
    for (const [name, href] of Object.entries({
      Requests: "/mutual-aid", Users: "/admin", Announcements: "/admin/notices",
      Documentation: "https://github.com/hackathon-white-crab-70/dozer_bosses#readme",
    })) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", href);
    }
    unmount();
    renderAt("/admin/dashboard");
    expect(Boolean(screen.queryByRole("link", { name: "Send Notice" }))).toBe(showsNotice);
  } finally {
    login.mockRestore();
  }
});

test("staff who are not incident commanders never see send notice, whatever role they pick", () => {
  localStorage.setItem("evac_user", JSON.stringify({ username: "admin", is_staff: true, role: "incident" }));
  renderAt("/admin/dashboard");
  expect(screen.queryByRole("link", { name: "Send Notice" })).not.toBeInTheDocument();
});

test("non-commanders are redirected away from /admin/send-notice", async () => {
  localStorage.setItem("evac_user", JSON.stringify({ username: "admin", is_staff: true }));
  renderAt("/admin/send-notice");
  expect(await screen.findByRole("heading", { name: "Admin Dashboard" })).toBeInTheDocument();
});

test("admin role determines the identification fields", () => {
  renderAt("/admin/login");
  const role = screen.getByRole("combobox", { name: "Role" });
  fireEvent.change(role, { target: { value: "government" } });
  fireEvent.change(screen.getByLabelText("ID"), { target: { value: "123" } });
  fireEvent.change(role, { target: { value: "incident" } });
  expect(screen.getByLabelText("Employee/unit ID")).toHaveValue("");
  expect(screen.queryByLabelText("ID")).toBeNull();
  fireEvent.change(role, { target: { value: "community" } });
  expect(screen.getByLabelText("Name")).toBeInTheDocument();
  expect(screen.getByLabelText("Identification Card")).toHaveAttribute("type", "file");
  fireEvent.change(role, { target: { value: "government" } });
  expect(screen.queryByLabelText("Identification Card")).toBeNull();
});

test.each(["/initalSurvey", "/initialSurvey"])("%s shows the questionnaire", async (path) => {
  renderAt(path);
  expect(await screen.findByRole("heading", { name: /contact information/i })).toBeInTheDocument();
});

test("welcome screen lists four numbered items", async () => {
  renderAt("/welcomeScreen");
  const items = await screen.findAllByRole("listitem");
  expect(items).toHaveLength(4);
  expect(items.map((li) => li.querySelector(".benefit-num").textContent)).toEqual(["1", "2", "3", "4"]);
});

test("help button is available on any page and opens a closable summary", async () => {
  renderAt("/admin/login");
  fireEvent.click(screen.getByRole("button", { name: /help/i }));
  const dialog = screen.getByRole("dialog", { name: /how IAPGo helps/i });
  expect(dialog.querySelectorAll("li")).toHaveLength(4);
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("welcome screen offers only Get started", async () => {
  renderAt("/welcomeScreen");
  await screen.findByRole("link", { name: "Get started" });
  expect(screen.queryByRole("link", { name: /mutual aid/i })).toBeNull();
  expect(screen.queryByRole("link", { name: /demonstration/i })).toBeNull();
});
