import React, { useEffect, useState } from "react";
import { demoBoard } from "./scenario.js";

export default function HistoricalArchive() {
  const [events, setEvents] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/map-data/alberta/research/context.json", { signal: controller.signal })
      .then(response => response.ok ? response.json() : Promise.reject())
      .then(data => setEvents(Object.values(data.events)))
      .catch(() => { if (!controller.signal.aborted) setEvents([]); });
    return () => controller.abort();
  }, []);
  return <section className="ma-archive-summary">
    <h3>Historical mutual aid</h3>
    <p>The public archive summarizes sampled reports by wildfire. Individual household posts are withheld.</p>
    {events?.length > 0 && <table>
      <caption>Hackathon research sample · source-coded directions</caption>
      <thead><tr><th scope="col">Wildfire</th><th scope="col">Requests</th><th scope="col">Offers</th></tr></thead>
      <tbody>{events.map(event => <tr key={event.eventId}><th scope="row">{event.name} · {event.year}</th>
        <td>{event.directionCounts.request ?? 0}</td><td>{event.directionCounts.offer ?? 0}</td>
      </tr>)}</tbody>
    </table>}
    {events?.length === 0 && <p role="status">Historical totals are unavailable.</p>}
    <a className="btn btn-secondary" href={demoBoard}>Open Jasper 2024 replay →</a>
  </section>;
}
