import React, { useEffect, useState } from "react";
import { Link } from "../../utils/scenarioRouter.jsx";
import {
  createNotice, deactivateNotice, listNoticeResponses, listNotices,
} from "../../api/client.js";

export default function Notices() {
  const [notices, setNotices] = useState([]);
  const [responses, setResponses] = useState([]);
  const [title, setTitle] = useState("");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const active = notices.find((n) => n.is_active);

  const refresh = () =>
    listNotices()
      .then(setNotices)
      .catch(() => setError("Could not load notices."));
  useEffect(() => { refresh(); }, []);
  useEffect(() => {
    if (!active) return undefined;
    const load = () => listNoticeResponses(active.id).then(setResponses).catch(() => {});
    load();
    const timer = setInterval(load, 10000);
    return () => clearInterval(timer);
  }, [active?.id]);

  const issue = async (e) => {
    e.preventDefault();
    if (!window.confirm("Send this evacuation alert to every resident now?")) return;
    try {
      await createNotice(title, reason, message);
      setTitle("");
      setReason("");
      setMessage("");
      refresh();
    } catch {
      setError("Could not issue notice.");
    }
  };
  const end = async () => {
    await deactivateNotice(active.id);
    setResponses([]);
    refresh();
  };

  return (
    <div className="page">
      <Link to="/admin">&larr; All households</Link>
      <h1>Evacuation notices</h1>
      {error && <p className="error">{error}</p>}
      {active ? (
        <div className="alert">
          <span className="eyebrow">Active evacuation</span>
          <h2>{active.title}</h2>
          <p>{active.reason}</p>
          {active.message && <p>{active.message}</p>}
          <button className="btn btn-danger" onClick={end}>End evacuation</button>
        </div>
      ) : (
        <form onSubmit={issue}>
          <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} required /></label>
          <label>Why are residents being evacuated?<textarea value={reason} onChange={(e) => setReason(e.target.value)} required /></label>
          <label>Additional instructions (optional)<textarea value={message} onChange={(e) => setMessage(e.target.value)} /></label>
          <button className="btn btn-danger" type="submit">Issue evacuation notice</button>
        </form>
      )}
      {active && (
        <>
          <h2>Responses ({responses.length})</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>Household</th><th>Phone</th><th>Address</th><th>Emergency services</th><th>Ate recently</th><th>Drank recently</th><th>Transport</th><th>Using route</th><th>Family &amp; pets accounted</th><th>Location</th></tr></thead>
            <tbody>
              {responses.map((r) => (
                <tr key={r.id} className={r.needs_attention ? "flag" : ""}>
                  <td><Link to={`/admin/households/${r.household_id}`}>{r.contact_name || `#${r.household_id}`}</Link></td>
                  <td>{r.phone}</td><td>{r.street_address}</td>
                  <td>{r.needs_emergency_services ? (r.mock_911_at ? "YES (demo 911 call)" : "YES") : "No"}</td>
                  <td>{r.has_food ? "Yes" : "No"}</td>
                  <td>{r.has_water ? "Yes" : "No"}</td>
                  <td>{r.has_transportation ? "Yes" : "NO"}</td>
                  <td>{r.using_evacuation_route === null || r.using_evacuation_route === undefined ? "Not answered" : r.using_evacuation_route ? "Yes" : "NO"}</td>
                  <td>{r.accounted_summary ? <>{r.accounted_summary}{r.not_accounted.length > 0 && <><br />Missing: {r.not_accounted.join(", ")}</>}</> : "Not answered"}</td>
                  <td>{r.location ? `${r.location.latitude.toFixed(5)}, ${r.location.longitude.toFixed(5)}` : "Not shared"}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </>
      )}
      <h2>History</h2>
      <ul>{notices.map((n) => <li key={n.id}>{n.title} - {n.is_active ? "active" : "ended"} ({n.response_count} responses)</li>)}</ul>
    </div>
  );
}
