import React, { useCallback, useEffect, useRef, useState } from "react";
import { locationLabel } from "./requests.js";
import "./location-fields.css";

const communities = ["Calgary", "Edmonton", "Fort McMurray", "Jasper", "Lytton", "Summerland"];
const otherCommunity = "other";
const deviceMessages = {
  pending: "Finding your approximate location…",
  denied: "Location access is off. You can choose a community or leave this blank.",
  unavailable: "Device location is unavailable. Try again or choose a community.",
  timeout: "The location lookup timed out. Try again or choose a community.",
};

function publicPoint({ latitude, longitude }) {
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90
      || !Number.isFinite(longitude) || Math.abs(longitude) > 180) return null;
  return { latitude: Number(latitude.toFixed(1)), longitude: Number(longitude.toFixed(1)) };
}

export default function LocationFields({ onChange, onPendingChange }) {
  const [choice, setChoice] = useState("");
  const [customName, setCustomName] = useState("");
  const [device, setDevice] = useState({ state: "idle" });
  const generation = useRef(0);
  const supportsLocation = typeof navigator.geolocation?.getCurrentPosition === "function";
  useEffect(() => {
    onPendingChange?.(device.state === "pending");
  }, [device.state, onPendingChange]);

  const locate = useCallback(() => {
    const lookup = ++generation.current;
    setChoice("");
    setCustomName("");
    setDevice({ state: "pending" });
    onChange({});

    function receive(position) {
      if (lookup !== generation.current) return;
      const point = publicPoint(position.coords);
      if (point) {
        setDevice({ state: "found", label: locationLabel(point) });
        onChange(point);
      } else {
        setDevice({ state: "unavailable" });
      }
    }

    function fail(error) {
      if (lookup !== generation.current) return;
      const state = { 1: "denied", 3: "timeout" }[error?.code] || "unavailable";
      setDevice({ state });
    }

    try {
      navigator.geolocation.getCurrentPosition(receive, fail, {
        enableHighAccuracy: false, maximumAge: 5 * 60 * 1000, timeout: 10000,
      });
    } catch {
      fail();
    }
  }, [onChange]);

  useEffect(() => {
    const check = generation.current;
    onChange({});
    async function reusePermission() {
      try {
        const permission = await navigator.permissions?.query({ name: "geolocation" });
        if (check !== generation.current) return;
        if (permission?.state === "granted") locate();
        if (permission?.state === "denied") setDevice({ state: "denied" });
      } catch {
        // Some browsers support location but cannot query this permission.
      }
    }
    if (supportsLocation) reusePermission();
    // Permission checks and one-shot position callbacks can outlive the form.
    return () => { generation.current++; };
  }, [locate, onChange, supportsLocation]);

  function chooseCommunity(value) {
    generation.current++;
    setChoice(value);
    setCustomName("");
    setDevice({ state: "idle" });
    onChange(value && value !== otherCommunity ? { community: value } : {});
  }

  function editName(value) {
    setCustomName(value);
    const community = value.trim();
    onChange(community ? { community } : {});
  }

  const pending = device.state === "pending";
  const found = device.state === "found";
  return (
    <fieldset className="ma-location-fields">
      <legend>Location <small>(optional)</small></legend>
      <p>Device locations are rounded to the nearest 0.1° for the board. Community names stay private.</p>
      <label>Community
        <select value={choice} onChange={(event) => chooseCommunity(event.target.value)}>
          <option value="">Choose a community</option>
          {communities.map((name) => <option key={name} value={name}>{name}</option>)}
          <option value={otherCommunity}>Other community…</option>
        </select>
      </label>
      {choice === otherCommunity && <label>Community name
        <input type="text" value={customName} maxLength={120} required pattern=".*\S.*" autoComplete="off"
          placeholder="Town or municipality" onChange={(event) => editName(event.target.value)} />
      </label>}
      <div className="ma-location-actions">
        {supportsLocation && !pending && !found && (
          <button type="button" className="btn-secondary" onClick={locate}>Use device location</button>
        )}
        {(pending || found || choice) && (
          <button type="button" className="btn-secondary" onClick={() => chooseCommunity("")}>
            {pending ? "Cancel location lookup" : "Remove location"}
          </button>
        )}
      </div>
      <p role="status">{found ? device.label : deviceMessages[device.state]}</p>
    </fieldset>
  );
}
