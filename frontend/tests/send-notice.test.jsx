import React from "react";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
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
  Marker: ({ position, icon, eventHandlers }) => {
    const mid = icon.options.className === "poly-mid";
    return (
      <div data-testid={mid ? "mid" : "vertex"}>
        {mid
          ? <button onClick={() => eventHandlers.click({ target: { getLatLng: () => ({ lat: position[0], lng: position[1] }) } })}>mid</button>
          : <>
              <button onClick={() => eventHandlers.drag({ target: { getLatLng: () => ({ lat: 52.99, lng: -118.0 }) } })}>drag</button>
              <button onClick={() => eventHandlers.dblclick({ originalEvent: new MouseEvent("dblclick") })}>del</button>
            </>}
      </div>
    );
  },
  useMapEvents: (h) => { handlers.click = h.click; return null; },
}));
vi.mock("leaflet/dist/leaflet.css", () => ({}));
vi.mock("leaflet", async (orig) => ({ default: { divIcon: (o) => ({ options: o }), DomEvent: { stop: () => {} } } }));

const HOMES = [
  { id: 1, name: "A", address: "1 Patricia St", latitude: 52.87, longitude: -118.08, phone: "780-555-0001" },
  { id: 2, name: "B", address: "2 Hazel Ave", latitude: 52.95, longitude: -118.08, phone: "" },
];
const click = (lat, lng) => act(() => handlers.click({ latlng: { lat, lng } }));

beforeEach(() => {
  localStorage.setItem("evac_user", JSON.stringify({ username: "commander", is_staff: true, is_incident_commander: true }));
  vi.spyOn(client, "getMapHouseholds").mockResolvedValue(HOMES);
  vi.spyOn(client, "listSms").mockResolvedValue([]);
  vi.spyOn(client, "getSmsConfig").mockResolvedValue({ real: false, demo_phone: "" });
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); window.history.replaceState({}, "", "/"); });

function open(path = "/admin/send-notice") {
  return render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>);
}

test("pointInPolygon", () => {
  const sq = [[0, 0], [0, 2], [2, 2], [2, 0]];
  expect(pointInPolygon(1, 1, sq)).toBe(true);
  expect(pointInPolygon(3, 1, sq)).toBe(false);
});

test("the dashboard link keeps the Jasper scenario when leaving Send notice", async () => {
  const path = "/admin/send-notice?scenario=jasper-2024";
  window.history.replaceState({}, "", path);
  localStorage.setItem("jasper_demo_evac_user", localStorage.getItem("evac_user"));
  open(path);
  await screen.findAllByTestId("marker");
  expect(screen.getByRole("link", { name: "← Dashboard" })).toHaveAttribute("href", "/admin/dashboard?scenario=jasper-2024");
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
  expect(await screen.findByText(/^1 of 2 homes inside the area/)).toBeInTheDocument();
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

test("vertices can be dragged, inserted and removed with live counts", async () => {
  open();
  await screen.findAllByTestId("marker");
  fireEvent.click(screen.getByRole("button", { name: "Draw area" }));
  [[52.86, -118.09], [52.86, -118.07], [52.88, -118.07], [52.88, -118.09]].forEach(([a, b]) => click(a, b));
  fireEvent.click(await screen.findByRole("button", { name: "Finish area" }));
  expect(await screen.findByText(/^1 of 2 homes inside/)).toBeInTheDocument();
  expect(screen.getAllByTestId("mid")).toHaveLength(4);
  fireEvent.click(screen.getAllByText("mid")[0]);
  expect(screen.getByTestId("polygon")).toHaveTextContent("5");
  fireEvent.click(screen.getAllByText("drag")[3]);
  fireEvent.click(screen.getAllByText("del")[0]);
  expect(screen.getByTestId("polygon")).toHaveTextContent("4");
  fireEvent.click(screen.getAllByText("del")[0]);
  fireEvent.click(screen.getAllByText("del")[0]);
  expect(screen.getByTestId("polygon")).toHaveTextContent("3");
});

test("undo removes the last point while drawing", async () => {
  open();
  await screen.findAllByTestId("marker");
  fireEvent.click(screen.getByRole("button", { name: "Draw area" }));
  click(52.86, -118.09);
  click(52.86, -118.07);
  fireEvent.click(screen.getByRole("button", { name: "Undo last point" }));
  expect(screen.getByTestId("polygon")).toHaveTextContent("1");
});

async function drawAndSms() {
  open();
  await screen.findAllByTestId("marker");
  fireEvent.click(screen.getByRole("button", { name: "Draw area" }));
  [[52.86, -118.09], [52.86, -118.07], [52.88, -118.07]].forEach(([a, b]) => click(a, b));
  fireEvent.click(await screen.findByRole("button", { name: "Finish area" }));
  fireEvent.change(screen.getByLabelText("Message"), { target: { value: "Leave now" } });
  fireEvent.click(screen.getByRole("button", { name: "Send SMS" }));
}

test("real SMS mode is labelled and shows delivery", async () => {
  vi.spyOn(client, "getSmsConfig").mockResolvedValue({ real: true, demo_phone: "***9864" });
  vi.spyOn(client, "sendToArea").mockResolvedValue({
    action: "sms", mock: false, delivery_status: "sent", delivery_detail: "Twilio status: queued",
    recipient_count: 1, sms_sent: 1, skipped_no_phone: 0, households: [HOMES[0]],
  });
  await drawAndSms();
  expect(screen.getAllByText(/Real SMS will be sent to your demo phone/).length).toBeGreaterThan(0);
  expect(await screen.findByText(/Real SMS delivered to your demo phone/)).toBeInTheDocument();
  expect(screen.queryByText(/DEMO – mock SMS, nothing was actually sent/)).toBeNull();
});

test("real SMS provider error is shown", async () => {
  vi.spyOn(client, "getSmsConfig").mockResolvedValue({ real: true, demo_phone: "***9864" });
  vi.spyOn(client, "sendToArea").mockResolvedValue({
    action: "sms", mock: false, delivery_status: "failed", delivery_detail: "Twilio error: Unverified number",
    recipient_count: 1, sms_sent: 1, skipped_no_phone: 0, households: [HOMES[0]],
  });
  await drawAndSms();
  expect(await screen.findByText(/Real SMS failed: Twilio error: Unverified number/)).toBeInTheDocument();
});
