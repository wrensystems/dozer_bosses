import React, { useEffect, useMemo, useRef, useState } from "react";
import { anchorPlaces, BOUNDS, EMPTY, searchIndex } from "../province/data.js";
import Icon from "./Icon.jsx";

export default function OriginControl({ places, origin, choose, retry }) {
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState(""),
    [message, setMessage] = useState("");
  const [locating, setLocating] = useState(false);
  const ticket = useRef(0),
    host = useRef(null);
  useEffect(
    () => () => {
      ticket.current++;
    },
    [],
  );
  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (!host.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  const matches = useMemo(() => {
    const all = places.value || EMPTY;
    return query.trim()
      ? searchIndex(all, query).slice(0, 8)
      : anchorPlaces(all).slice(0, 6);
  }, [places.value, query]);
  function pick(value) {
    ticket.current++;
    setLocating(false);
    setOpen(false);
    setQuery("");
    setMessage("");
    choose(value);
  }
  function locate() {
    if (!navigator.geolocation) {
      setMessage("Device location unavailable. Choose a community below.");
      return;
    }
    setLocating(true);
    setMessage("");
    const id = ++ticket.current;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (ticket.current !== id) return;
        const [lng, lat] = [coords.longitude, coords.latitude];
        setLocating(false);
        if (
          lat < BOUNDS[0][0] ||
          lat > BOUNDS[1][0] ||
          lng < BOUNDS[0][1] ||
          lng > BOUNDS[1][1]
        ) {
          setMessage(
            "Your device is outside the Alberta map extent. Choose a community.",
          );
          return;
        }
        pick({
          name: "My location",
          coords: [lng, lat],
          device: { lat, lng, accuracy: coords.accuracy },
        });
      },
      (err) => {
        if (ticket.current !== id) return;
        if (origin?.device) choose(null);
        setLocating(false);
        setMessage(
          err.code === 1
            ? "Location permission denied. Choose a community below."
            : "Device location unavailable. Choose a community below.",
        );
      },
      { maximumAge: 0, timeout: 12000 },
    );
  }
  return (
    <div
      className="em-origin"
      ref={host}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setOpen(false);
          host.current?.querySelector("button")?.focus();
        }
      }}
    >
      <button
        className="em-origin-toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name="pin" size={16} />
        {origin ? "Change location" : "Choose location"} <span>▾</span>
      </button>
      {open && (
        <div className="em-origin-menu">
          <button className="em-geolocate" onClick={locate} disabled={locating}>
            <Icon name="locate" size={17} />
            {locating ? "Locating…" : "Use my device location"}
          </button>
          {message && <p role="status">{message}</p>}
          <label>
            Search for a community
            <input
              autoFocus
              type="search"
              data-testid="em-community"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Community name"
            />
          </label>
          <div className="em-place-list">
            {matches.map((f) => (
              <button
                key={f.id}
                onClick={() =>
                  pick({
                    name: f.properties.name,
                    coords: f.geometry.coordinates,
                    feature: f,
                  })
                }
              >
                <Icon name="pin" size={14} />
                {f.properties.name}
                <small>{f.properties.classification}</small>
              </button>
            ))}
          </div>
          {!matches.length && (
            <p>
              {places.state === "loading"
                ? "Loading communities…"
                : places.state === "unavailable"
                  ? "Community directory unavailable."
                  : "No community matches."}{" "}
              {places.state === "unavailable" && (
                <button onClick={retry}>Retry</button>
              )}
            </p>
          )}
          {origin && (
            <button className="em-clear" onClick={() => pick(null)}>
              Clear location · show Alberta
            </button>
          )}
        </div>
      )}
    </div>
  );
}
