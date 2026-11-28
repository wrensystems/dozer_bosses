import React from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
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

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
});

afterAll(() => {
  delete HTMLDialogElement.prototype.showModal;
});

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

test("sample requests link opens the staff requests page", () => {
  localStorage.setItem("evac_user", JSON.stringify({ username: "admin", is_staff: true }));
  const { unmount } = renderAt("/admin/dashboard");
  const link = screen.getByRole("link", { name: "Sample requests" });
  expect(link).toHaveAttribute("href", "/admin/requests");
  fireEvent.click(link);
  expect(screen.getByRole("heading", { name: "Requests" })).toBeInTheDocument();
  const main = within(screen.getByRole("main"));
  const incoming = main.getByRole("link", { name: "Incoming" });
  expect(incoming).toHaveAttribute("href", "/admin/requests/incoming");
  expect(main.getByRole("link", { name: "Status" })).toHaveAttribute("href", "/admin/status");
  fireEvent.click(incoming);
  expect(screen.getByRole("heading", { name: "Incoming Requests" })).toBeInTheDocument();
  expect(screen.getByText("Sample requests")).toBeInTheDocument();
  const cards = within(screen.getByRole("main")).getAllByRole("listitem");
  expect(cards.length).toBeGreaterThan(0);
  const categories = [
    "Food", "Water", "Bathroom access", "Internet access", "Shelter",
    "Gas", "Transportation", "Medication", "Other",
  ];
  for (const card of cards) {
    expect(card.querySelectorAll(".request-details-wrapper > span")).toHaveLength(3);
    for (const label of ["Category:", "Location:", "Description:"]) {
      const field = within(card).getByText(label).parentElement;
      expect(field.textContent.slice(label.length).trim()).not.toBe("");
    }
    const category = within(card).getByText("Category:").parentElement.textContent.slice("Category:".length).trim();
    expect(categories).toContain(category);
  }
  unmount();
  renderAt("/admin/requests/incoming");
  expect(screen.getByRole("heading", { name: "Incoming Requests" })).toBeInTheDocument();
});

test.each(["Approve", "Reject"])("%s requires a priority and removes only the selected request", (action) => {
  localStorage.setItem("evac_user", JSON.stringify({ username: "admin", is_staff: true }));
  renderAt("/admin/requests/incoming");
  const cards = within(screen.getByRole("main")).getAllByRole("listitem");
  const selectedDetails = cards[0].textContent;
  const remainingDetails = cards[1].textContent;
  fireEvent.click(within(cards[0]).getByRole("button"));
  const dialog = within(screen.getByRole("dialog", { name: "Request details" }));
  expect(dialog.getByText("Category:").parentElement.parentElement.textContent).toBe(selectedDetails);
  const priority = dialog.getByLabelText("Priority");
  expect(within(priority).getAllByRole("option").map((option) => option.textContent)).toEqual([
    "Select a priority", "High", "Medium", "Low",
  ]);
  fireEvent.click(dialog.getByRole("button", { name: action }));
  expect(dialog.getByRole("alert")).toHaveTextContent("Select a priority");
  expect(within(screen.getByRole("main")).getAllByRole("listitem")).toHaveLength(cards.length);
  fireEvent.change(priority, { target: { value: "medium" } });
  expect(dialog.queryByRole("alert")).toBeNull();
  fireEvent.click(dialog.getByRole("button", { name: action }));
  expect(screen.queryByRole("dialog", { name: "Request details" })).toBeNull();
  const remaining = within(screen.getByRole("main")).getAllByRole("listitem");
  expect(remaining).toHaveLength(cards.length - 1);
  expect(remaining[0]).toHaveTextContent(remainingDetails);
});

test("cancelling request details keeps the card and resets priority", () => {
  localStorage.setItem("evac_user", JSON.stringify({ username: "admin", is_staff: true }));
  renderAt("/admin/requests/incoming");
  const card = within(screen.getByRole("main")).getAllByRole("listitem")[0];
  const button = within(card).getByRole("button");
  fireEvent.click(button);
  let dialog = within(screen.getByRole("dialog", { name: "Request details" }));
  fireEvent.change(dialog.getByLabelText("Priority"), { target: { value: "high" } });
  fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
  expect(card).toBeInTheDocument();
  fireEvent.click(button);
  dialog = within(screen.getByRole("dialog", { name: "Request details" }));
  expect(dialog.getByLabelText("Priority")).toHaveValue("");
  fireEvent(screen.getByRole("dialog", { name: "Request details" }), new Event("cancel", { cancelable: true }));
  expect(screen.queryByRole("dialog", { name: "Request details" })).toBeNull();
  expect(card).toBeInTheDocument();
});

test("status link opens the staff status page", () => {
  localStorage.setItem("evac_user", JSON.stringify({ username: "admin", is_staff: true }));
  const { unmount } = renderAt("/admin/requests");
  fireEvent.click(screen.getByRole("link", { name: "Status" }));
  expect(screen.getByRole("heading", { name: "Status of Requests" })).toBeInTheDocument();
  const filters = within(screen.getByRole("group", { name: "Filter by status" }));
  const names = ["Approved", "In progress", "Resolved"];
  expect(filters.getAllByRole("button").map((button) => button.textContent)).toEqual(names);
  expect(filters.getByRole("button", { name: "Approved" })).toHaveAttribute("aria-pressed", "true");
  const contents = [];
  for (const name of names) {
    fireEvent.click(filters.getByRole("button", { name }));
    for (const other of names) {
      expect(filters.getByRole("button", { name: other })).toHaveAttribute("aria-pressed", String(other === name));
    }
    const cards = within(screen.getByRole("main")).getAllByRole("listitem");
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) {
      expect(card.querySelectorAll(".request-details-wrapper > span")).toHaveLength(3);
      for (const label of ["Category:", "Location:", "Description:"]) {
        const field = within(card).getByText(label).parentElement;
        expect(field.textContent.slice(label.length).trim()).not.toBe("");
      }
    }
    contents.push(cards.map((card) => card.textContent).join("|"));
  }
  expect(new Set(contents).size).toBe(3);
  fireEvent.click(filters.getByRole("button", { name: "Resolved" }));
  expect(filters.getByRole("button", { name: "Resolved" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(filters.getByRole("button", { name: "Approved" }));
  expect(within(screen.getByRole("main")).getAllByRole("listitem").map((card) => card.textContent).join("|")).toBe(contents[0]);
  unmount();
  renderAt("/admin/status");
  expect(screen.getByRole("heading", { name: "Status of Requests" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Approved" })).toHaveAttribute("aria-pressed", "true");
});

test.each(["/admin/requests", "/admin/requests/incoming", "/admin/status"])("%s requires staff sign in", (path) => {
  renderAt(path);
  expect(screen.getByRole("heading", { name: /admin sign in/i })).toBeInTheDocument();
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
