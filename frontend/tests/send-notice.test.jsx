import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../src/auth/AuthContext.jsx";
import App from "../src/App.jsx";
import * as client from "../src/api/client.js";
import { pointInPolygon } from "../src/lib/geo.js";

// Leaflet needs a real browser; stub the map and expose a button that simulates a click at a position.
const handlers = {};
vi.mock("react-leaflet", () => ({
  MapContainer: ({ children }) => <div data-testid="map">{children}</div>,
  TileLayer: () => null,
  Tooltip: () => null,
  Polygon: ({ positions }) => <div data-testid="polygon">{positions.length}</div>,
  CircleMarker: ({ center }) => <div data-testid="marker">{center.join(",")}</div>,
  useMapEvents: (h) => { handlers.click = h.click; return null; },
}));
vi.mock("leaflet/dist/leaflet.css", () => ({}));

const HOMES = [
  { id: 1, name: "A", address: "1 Patricia St", latitude: 52.87, longitude: -118.08, phone: "780-555-0001" },
  { id: 2, name: "B", address: "2 Hazel Ave", latitude: 52.95, longitude: -118.08, phone: "" },
];
const click = (lat, lng) => handlers.click({ latlng: { lat, lng } });

beforeEach(() => {
  localStorage.setItem("evac_user", JSON.stringify({ username: "commander", is_staff: true, is_incident_commander: true }));
  vi.spyOn(client, "getMapHouseholds").mockResolvedValue(HOMES);
  vi.spyOn(client, "listSms").mockResolvedValue([]);
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

function open() {
  return render(<MemoryRouter initialEntries={["/admin/send-notice"]}><AuthProvider><App /></AuthProvider></MemoryRouter>);
}

test("pointInPolygon", () => {
  const sq = [[0, 0], [0, 2], [2, 2], [2, 0]];
  expect(pointInPolygon(1, 1, sq)).toBe(true);
  expect(pointInPolygon(3, 1, sq)).toBe(false);
});

test("drawing a polygon counts homes inside and sends a mock SMS to them", async () => {
  const send = vi.spyOn(client, "sendToArea").mockResolvedValue({
    action: "sms", mock: true, recipient_count: 1, sms_sent: 1, skipped_no_phone: 0, households: [HOMES[0]],
  });
  open();
  await screen.findAllByTestId("marker");
  expect(screen.getByRole("button", { name: "Send mock SMS" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Draw area" }));
  [[52.86, -118.09], [52.86, -118.07], [52.88, -118.07], [52.88, -118.09]].forEach(([a, b]) => click(a, b));
  fireEvent.click(await screen.findByRole("button", { name: "Finish area" }));
  expect(await screen.findByText("1 of 2 homes inside the area")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Message"), { target: { value: "Leave now via Hwy 16 west." } });
  fireEvent.click(screen.getByRole("button", { name: "Send mock SMS" }));
  expect(await screen.findByText(/DEMO – mock SMS/)).toBeInTheDocument();
  expect(send.mock.calls[0][0]).toMatchObject({ action: "sms", message: "Leave now via Hwy 16 west." });
  expect(send.mock.calls[0][0].polygon).toHaveLength(4);
  await waitFor(() => expect(screen.getByText(/1 mock SMS messages recorded/)).toBeInTheDocument());
});

test("sending an evacuation notice posts the polygon and reason", async () => {
  const send = vi.spyOn(client, "sendToArea").mockResolvedValue({ action: "notice", recipient_count: 1, households: [HOMES[0]] });
  open();
  await screen.findAllByTestId("marker");
  fireEvent.click(screen.getByRole("button", { name: "Draw area" }));
  [[52.86, -118.09], [52.86, -118.07], [52.88, -118.07]].forEach(([a, b]) => click(a, b));
  fireEvent.click(await screen.findByRole("button", { name: "Finish area" }));
  fireEvent.change(screen.getByLabelText("Why are residents being evacuated?"), { target: { value: "Wildfire" } });
  fireEvent.click(screen.getByRole("button", { name: "Send evacuation notice" }));
  expect(await screen.findByText("Evacuation notice issued to 1 homes")).toBeInTheDocument();
  expect(send.mock.calls[0][0]).toMatchObject({ action: "notice", reason: "Wildfire", title: "Evacuation order" });
});
