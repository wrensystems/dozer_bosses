import React, { useState } from "react";
import { saveMyLocation } from "../api/client.js";

const BENEFITS = [
  "Responders can find and reach you faster.",
  "Shelters, transport and supplies can be routed to where you are.",
  "Staff can do welfare checks, especially if you cannot call for help.",
];

// Asks for explicit consent; the browser location is only read, and only sent, after "Share my location".
export default function LocationShareDialog({ onClose }) {
  const [state, setState] = useState("ask"); // ask | locating | shared | denied | unavailable | failed

  const share = () => {
    if (!navigator.geolocation) {
      setState("unavailable");
      return;
    }
    setState("locating");
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          await saveMyLocation({
            latitude: coords.latitude, longitude: coords.longitude, accuracy_m: coords.accuracy ?? null, consent: true,
          });
          setState("shared");
        } catch {
          setState("failed");
        }
      },
      (err) => setState(err?.code === 1 ? "denied" : "unavailable"),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  };

  const done = state !== "ask" && state !== "locating";
  return (
    <div className="help-backdrop no-print">
      <div className="help-panel" role="dialog" aria-modal="true" aria-labelledby="location-title">
        <h2 id="location-title">Share your location to help us reach you?</h2>
        {state === "shared" && <p className="location-note">Thank you. Your location was shared, and you can stay calm: help knows where to find you.</p>}
        {state === "denied" && <p className="location-note">No problem. Your browser did not allow location access, so nothing was shared. Your answers were still sent. You can change this in your browser settings if you change your mind.</p>}
        {state === "unavailable" && <p className="location-note">We could not get your location right now. Nothing was shared, and your answers were still sent. Stay somewhere safe and keep your phone with you.</p>}
        {state === "failed" && <p className="location-note">We could not send your location just yet. Your answers were still sent. You can try again from this screen.</p>}
        {!done && (
          <>
            <p>This app requests access to your location so local governments and emergency responders can support you.</p>
            <ul>{BENEFITS.map((b) => <li key={b}>{b}</li>)}</ul>
            <p><small>
              What is shared: your device's current coordinates, how accurate they are, and when they were taken, together with your check-in answers and contact details.
              Who sees it: local governments and emergency responders only. It is optional, and your answers stay submitted if you choose not to share.
            </small></p>
          </>
        )}
        <div className="actions">
          {!done && (
            <>
              <button type="button" className="btn btn-primary" onClick={share} disabled={state === "locating"}>
                {state === "locating" ? "Finding your location\u2026" : "Share my location"}
              </button>
              <button type="button" className="btn btn-secondary" onClick={onClose} disabled={state === "locating"}>Not now</button>
            </>
          )}
          {done && state !== "shared" && state !== "denied" && state !== "unavailable" && (
            <button type="button" className="btn btn-primary" onClick={share}>Try again</button>
          )}
          {done && <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>}
        </div>
      </div>
    </div>
  );
}
