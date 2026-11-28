import React, { useEffect, useMemo, useState } from "react";
import { Link } from "../../utils/scenarioRouter.jsx";
import { CircleMarker, MapContainer, Polygon, TileLayer, Tooltip, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { getMapHouseholds, listSms, sendToArea } from "../../api/client.js";
import { pointInPolygon } from "../../lib/geo.js";

// Jasper, Alberta: the example incident (July 2024 wildfire) the demo residents are seeded around.
const JASPER = [52.8737, -118.0814];

function ClickToDraw({ drawing, onPoint }) {
  useMapEvents({ click: (e) => drawing && onPoint([e.latlng.lat, e.latlng.lng]) });
  return null;
}

export default function SendNotice() {
  const [homes, setHomes] = useState([]);
  const [points, setPoints] = useState([]);
  const [drawing, setDrawing] = useState(false);
  const [closed, setClosed] = useState(false);
  const [title, setTitle] = useState("Evacuation order");
  const [reason, setReason] = useState("");
  const [noticeMessage, setNoticeMessage] = useState("");
  const [sms, setSms] = useState("");
  const [result, setResult] = useState(null);
  const [log, setLog] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    getMapHouseholds().then(setHomes).catch(() => setError("Could not load resident addresses."));
    listSms().then(setLog).catch(() => {});
  }, []);

  const inside = useMemo(
    () => (closed ? homes.filter((h) => pointInPolygon(h.latitude, h.longitude, points)) : []),
    [homes, points, closed],
  );
  const insideIds = new Set(inside.map((h) => h.id));

  const startDrawing = () => { setPoints([]); setClosed(false); setDrawing(true); setResult(null); setError(""); };
  const finish = () => { setDrawing(false); setClosed(true); };
  const clear = () => { setPoints([]); setDrawing(false); setClosed(false); };

  const send = async (action) => {
    setError("");
    const label = action === "notice"
      ? `Send an evacuation notice to ${inside.length} homes in this area?`
      : `Send this mock SMS to ${inside.length} homes in this area?`;
    if (!window.confirm(label)) return;
    try {
      const body = action === "notice"
        ? { polygon: points, action, title, reason, message: noticeMessage }
        : { polygon: points, action, message: sms };
      setResult(await sendToArea(body));
      if (action === "sms") listSms().then(setLog).catch(() => {});
    } catch (e) {
      const detail = e.data && (e.data.detail || Object.values(e.data).flat().join(" "));
      setError(detail || "Could not send. Check the details and try again.");
    }
  };

  const ready = closed && inside.length > 0;
  return (
    <div className="page send-notice">
      <Link to="/admin/dashboard">&larr; Dashboard</Link>
      <div className="entry-intro">
        <span className="entry-eyebrow">Incident Commander</span>
        <h1>Send notice</h1>
        <p>Jasper wildfire example (demo data). Draw an area around the affected homes, then send an evacuation notice or a mock SMS to the residents inside it.</p>
      </div>
      {error && <p className="error" role="alert">{error}</p>}

      <div className="map-toolbar">
        <button type="button" className="btn btn-primary" onClick={startDrawing}>{drawing || closed ? "Redraw area" : "Draw area"}</button>
        <button type="button" className="btn btn-secondary" onClick={finish} disabled={!drawing || points.length < 3}>Finish area</button>
        <button type="button" className="btn btn-secondary" onClick={clear} disabled={!points.length}>Clear</button>
        <span className="map-count" role="status">
          {drawing ? `Click the map to add points (${points.length}); need at least 3.`
            : closed ? `${inside.length} of ${homes.length} homes inside the area`
            : `${homes.length} registered homes. Press Draw area to begin.`}
        </span>
      </div>

      <div className="map-frame">
        <MapContainer center={JASPER} zoom={12} scrollWheelZoom style={{ height: "100%", width: "100%" }}>
          <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
          <ClickToDraw drawing={drawing} onPoint={(p) => setPoints((prev) => [...prev, p])} />
          {points.length > 0 && <Polygon positions={points} pathOptions={{ color: "#b3261e", weight: 2 }} />}
          {homes.map((h) => (
            <CircleMarker
              key={h.id}
              center={[h.latitude, h.longitude]}
              radius={insideIds.has(h.id) ? 7 : 5}
              pathOptions={{ color: insideIds.has(h.id) ? "#b3261e" : "#2f5d58", fillOpacity: 0.85 }}
            >
              <Tooltip>{h.name}: {h.address}</Tooltip>
            </CircleMarker>
          ))}
        </MapContainer>
      </div>

      <div className="send-panels">
        <form className="entry-form" onSubmit={(e) => { e.preventDefault(); send("notice"); }}>
          <h2>Evacuation notice</h2>
          <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} required /></label>
          <label>Why are residents being evacuated?<textarea value={reason} onChange={(e) => setReason(e.target.value)} required /></label>
          <label>Instructions (optional)<textarea value={noticeMessage} onChange={(e) => setNoticeMessage(e.target.value)} /></label>
          <button type="submit" className="btn btn-primary" disabled={!ready}>Send evacuation notice</button>
        </form>
        <form className="entry-form" onSubmit={(e) => { e.preventDefault(); send("sms"); }}>
          <h2>SMS message (demo)</h2>
          <label>Message<textarea value={sms} onChange={(e) => setSms(e.target.value)} maxLength={480} required /></label>
          <button type="submit" className="btn btn-primary" disabled={!ready}>Send mock SMS</button>
        </form>
      </div>

      {result && (
        <section className="send-result" role="status" aria-label="Send result">
          {result.action === "sms" && <p className="demo-tag">DEMO – mock SMS, nothing was actually sent</p>}
          <h2>
            {result.action === "notice"
              ? `Evacuation notice issued to ${result.recipient_count} homes`
              : `${result.sms_sent} mock SMS messages recorded`}
          </h2>
          {result.action === "sms" && result.skipped_no_phone > 0 && <p>{result.skipped_no_phone} homes had no phone number.</p>}
          <ul>{result.households.map((h) => <li key={h.id}>{h.name} – {h.address}{result.action === "sms" && h.phone ? ` – ${h.phone}` : ""}</li>)}</ul>
        </section>
      )}

      {log.length > 0 && (
        <section className="sms-log" aria-label="Mock SMS log">
          <h2>Mock SMS log</h2>
          <ul>{log.map((m) => <li key={m.id}>“{m.body}” to {m.recipient_count} recipients ({new Date(m.created_at).toLocaleString()})</li>)}</ul>
        </section>
      )}
    </div>
  );
}
