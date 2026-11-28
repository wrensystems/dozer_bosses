import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import LocationFields from "../src/pages/mutual-aid/LocationFields.jsx";

function setup({ permission = "prompt", supported = true } = {}) {
  const getCurrentPosition = vi.fn();
  const query = vi.fn(async () => ({ state: await permission }));
  vi.stubGlobal("navigator", Object.create(navigator, {
    geolocation: { value: supported ? { getCurrentPosition } : undefined },
    permissions: { value: { query } },
  }));
  const onChange = vi.fn();
  const { unmount } = render(<LocationFields onChange={onChange} />);
  return { onChange, getCurrentPosition, query, unmount };
}

const fix = { coords: { latitude: 53.546128392, longitude: -113.493822642 } };
const communitySelect = () => screen.getByRole("combobox", { name: "Community" });
const chooseCommunity = (value) => fireEvent.change(communitySelect(), { target: { value } });
const useDevice = () => fireEvent.click(screen.getByRole("button", { name: "Use device location" }));

afterEach(() => vi.unstubAllGlobals());

test("reuses granted permission and accepts a cached fix, passing only the rounded public point", async () => {
  const { onChange, getCurrentPosition, query } = setup({ permission: "granted" });
  await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledTimes(1));
  expect(query).toHaveBeenCalledWith({ name: "geolocation" });
  const [success, , options] = getCurrentPosition.mock.calls[0];
  expect(options.enableHighAccuracy).toBe(false);
  expect(options.maximumAge).toBeGreaterThan(0);
  act(() => success(fix));
  expect(onChange).toHaveBeenLastCalledWith({ latitude: 53.5, longitude: -113.5 });
  expect(screen.getByRole("status")).toHaveTextContent("Approx. 53.5° N, 113.5° W");
  expect(document.body).not.toHaveTextContent(/53\.546|113\.493/);
  fireEvent.click(screen.getByRole("button", { name: "Remove location" }));
  expect(onChange).toHaveBeenLastCalledWith({});
  expect(screen.queryByText(/53\.5°/)).toBeNull();
});

test("requests new permission only after a click and offers manual entry when it is denied", async () => {
  const { onChange, getCurrentPosition } = setup();
  await act(async () => {});
  expect(getCurrentPosition).not.toHaveBeenCalled();
  expect(onChange).toHaveBeenLastCalledWith({});
  useDevice();
  act(() => getCurrentPosition.mock.calls[0][1]({ code: 1 }));
  expect(screen.getByRole("status")).toHaveTextContent(/location access/i);
  chooseCommunity("Jasper");
  expect(onChange).toHaveBeenLastCalledWith({ community: "Jasper" });
  const other = screen.getByRole("option", { name: /other community/i });
  chooseCommunity(other.value);
  expect(onChange).toHaveBeenLastCalledWith({});
  const field = screen.getByRole("textbox", { name: "Community name" });
  fireEvent.change(field, { target: { value: "  Meadow Lake  " } });
  expect(onChange).toHaveBeenLastCalledWith({ community: "Meadow Lake" });
  fireEvent.change(field, { target: { value: " " } });
  expect(onChange).toHaveBeenLastCalledWith({});
  expect(field).toHaveAttribute("maxlength", "120");
});

test("a late permission check cannot replace a manual selection", async () => {
  let resolvePermission;
  const permission = new Promise((resolve) => { resolvePermission = resolve; });
  const { getCurrentPosition, onChange } = setup({ permission });
  chooseCommunity("Jasper");
  await act(() => { resolvePermission("granted"); });
  expect(getCurrentPosition).not.toHaveBeenCalled();
  expect(onChange).toHaveBeenLastCalledWith({ community: "Jasper" });
});

test("late location callbacks respect cancellation, community changes, and unmount", () => {
  const { getCurrentPosition, onChange, unmount } = setup();
  useDevice();
  fireEvent.click(screen.getByRole("button", { name: "Cancel location lookup" }));
  act(() => getCurrentPosition.mock.calls[0][0](fix));
  expect(onChange).toHaveBeenLastCalledWith({});
  useDevice();
  chooseCommunity("Jasper");
  act(() => getCurrentPosition.mock.calls[1][0](fix));
  expect(onChange).toHaveBeenLastCalledWith({ community: "Jasper" });
  useDevice();
  unmount();
  onChange.mockClear();
  act(() => getCurrentPosition.mock.calls[2][0](fix));
  expect(onChange).not.toHaveBeenCalled();
});

test("a browser without geolocation still supports community-only submissions and omission", () => {
  const { onChange, query } = setup({ supported: false });
  expect(query).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Use device location" })).toBeNull();
  chooseCommunity("Fort McMurray");
  expect(onChange).toHaveBeenLastCalledWith({ community: "Fort McMurray" });
  fireEvent.click(screen.getByRole("button", { name: "Remove location" }));
  expect(onChange).toHaveBeenLastCalledWith({});
});

test("an invalid device fix stays omitted and the lookup can be retried", () => {
  const { onChange, getCurrentPosition } = setup();
  useDevice();
  act(() => getCurrentPosition.mock.calls[0][0]({ coords: { latitude: 91, longitude: -113 } }));
  expect(screen.getByRole("status")).toHaveTextContent(/unavailable/i);
  expect(onChange).toHaveBeenLastCalledWith({});
  useDevice();
  act(() => getCurrentPosition.mock.calls[1][0](fix));
  expect(onChange).toHaveBeenLastCalledWith({ latitude: 53.5, longitude: -113.5 });
});
