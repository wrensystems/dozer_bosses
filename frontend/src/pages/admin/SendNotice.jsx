import React, { useEffect, useMemo, useState } from "react";
import { Link } from "../../utils/scenarioRouter.jsx";
import L from "leaflet";
import { CircleMarker, MapContainer, Marker, Polygon, TileLayer, Tooltip, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { getMapHouseholds, getSmsConfig, listSms, sendToArea } from "../../api/client.js";
import { pointInPolygon } from "../../lib/geo.js";

// Jasper, Alberta: the example incident (July 2024 wildfire) the demo residents are seeded around.
const JASPER = [52.8737, -118.0814];

function ClickToDraw({ drawing, onPoint }) {
  useMapEvents({ click: (e) => drawing && onPoint([e.latlng.lat, e.latlng.lng]) });
  return null;
}

const vertexIcon = L.divIcon({ className: "poly-vertex", iconSize: [16, 16] });
const midIcon = L.divIcon({ className: "poly-mid", iconSize: [12, 12] });

// Draggable corner handles (double-click or right-click removes one) and midpoint handles (click to insert a corner).
function VertexEditor({ points, setPoints, closed }) {
  const move = (i, ll) => setPoints((prev) => prev.map((p, j) => (j === i ? [ll.lat, ll.lng] : p)));
  const remove = (i) => setPoints((prev) => (prev.length > 3 || !closed ? prev.filter((_, j) => j !== i) : prev));
  const insert = (i, ll) => setPoints((prev) => [...prev.slice(0, i + 1), [ll.lat, ll.lng], ...prev.slice(i + 1)]);
  const edges = closed ? points.length : points.length - 1;
  return (
    <>
      {points.map((p, i) => (
        <Marker
          key={`v${i}`}
          position={p}
          icon={vertexIcon}
          draggable
          eventHandlers={{
            drag: (e) => move(i, e.target.getLatLng()),
            dblclick: (e) => { L.DomEvent.stop(e); remove(i); },
            contextmenu: (e) => { L.DomEvent.stop(e); remove(i); },
          }}
        />
      ))}
      {Array.from({ length: Math.max(edges, 0) }, (_, i) => {
        const a = points[i], b = points[(i + 1) % points.length];
        return (
          <Marker
            key={`m${i}-${points.length}`}
            position={[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]}
            icon={midIcon}
            eventHandlers={{ click: (e) => insert(i, e.target.getLatLng()) }}
          />
        );
      })}
    </>
  );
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
    getSmsConfig().then(setSmsConfig).catch(() => {});
  }, []);

  const inside = useMemo(
    () => (closed ? homes.filter((h) => pointInPolygon(h.latitude, h.longitude, points)) : []),
    [homes, points, closed],
  );
  const insideIds = new Set(inside.map((h) => h.id));

  const [smsConfig, setSmsConfig] = useState({ real: false, demo_phone: "" });
  const startDrawing = () => { setPoints([]); setClosed(false); setDrawing(true); setResult(null); setError(""); };
  const finish = () => { setDrawing(false); setClosed(true); };
  const undo = () => setPoints((prev) => prev.slice(0, -1));
  const clear = () => { setPoints([]); setDrawing(false); setClosed(false); };

  const send = async (action) => {
    setError("");
    const label = action === "notice"
      ? `Send an evacuation notice to ${inside.length} homes in this area?`
      : (smsConfig.real
        ? `Record this SMS for ${inside.length} homes and send ONE real text to your demo phone?`
        : `Send this mock SMS to ${inside.length} homes in this area?`);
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
        <button type="button" className="btn btn-secondary" onClick={undo} disabled={!drawing || !points.length}>Undo last point</button>
        <button type="button" className="btn btn-secondary" onClick={clear} disabled={!points.length}>Clear</button>
        <span className="map-count" role="status">
          {drawing ? `Click the map to add points (${points.length}); need at least 3. Drag points to adjust them.`
            : closed ? `${inside.length} of ${homes.length} homes inside the area. Drag a corner to move it, click a small midpoint to add one, double-click a corner to remove it.`
            : `${homes.length} registered homes. Press Draw area to begin.`}
        </span>
      </div>

      <div className="map-frame">
        <MapContainer center={JASPER} zoom={12} scrollWheelZoom style={{ height: "100%", width: "100%" }}>
          <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
          <ClickToDraw drawing={drawing} onPoint={(p) => setPoints((prev) => [...prev, p])} />
          {points.length > 0 && <Polygon positions={points} pathOptions={{ color: "#b3261e", weight: 2 }} />}
          <VertexEditor points={points} setPoints={setPoints} closed={closed} />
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
          {smsConfig.real
            ? <p className="demo-tag">Real SMS will be sent to your demo phone ({smsConfig.demo_phone}). Residents are only recorded, never texted.</p>
            : <p className="demo-tag">DEMO – mock SMS, nothing is actually sent</p>}
          <label>Message<textarea value={sms} onChange={(e) => setSms(e.target.value)} maxLength={480} required /></label>
          <button type="submit" className="btn btn-primary" disabled={!ready}>{smsConfig.real ? "Send SMS" : "Send mock SMS"}</button>
        </form>
      </div>

      {result && (
        <section className="send-result" role="status" aria-label="Send result">
          {result.action === "sms" && result.mock !== false && <p className="demo-tag">DEMO – mock SMS, nothing was actually sent</p>}
          {result.action === "sms" && result.delivery_status === "sent" && <p className="demo-tag">Real SMS delivered to your demo phone. {result.delivery_detail}</p>}
          {result.action === "sms" && result.delivery_status === "failed" && <p className="error" role="alert">Real SMS failed: {result.delivery_detail}. Residents were still recorded.</p>}
          <h2>
            {result.action === "notice"
              ? `Evacuation notice issued to ${result.recipient_count} homes`
              : `${result.sms_sent} ${result.mock === false ? "" : "mock "}SMS messages recorded`}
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
