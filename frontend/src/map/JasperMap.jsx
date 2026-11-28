import React, { useEffect, useState } from "react";
import EventWorkspace from "./province/EventWorkspace.jsx";
import useCurrentAid, { DEMO_REFRESH_INTERVAL_MS } from "./emergency/useCurrentAid.js";

const JASPER = {
  query: "scenario=jasper-2024",
  bounds: [-119.4, 52.65, -117.3, 53.9],
  // Parks Canada agency record in the archived 2024 NBAC collection.
  perimeterId: "2024_451",
  perimeterLabel: "Jasper Wildfire Complex burned area",
};
const INCIDENT_SOURCE = "https://parks.canada.ca/pn-np/ab/jasper/visit/feu-alert-fire/feudeforet-jasper-wildfire";

function useScenarioContext() {
  const [scenario, setScenario] = useState(null);
  useEffect(() => {
    let active;
    const refresh = async () => {
      if (active || !navigator.onLine || document.hidden) return;
      const controller = new AbortController();
      active = controller;
      const timeout = setTimeout(() => controller.abort(), DEMO_REFRESH_INTERVAL_MS);
      try {
        const response = await fetch("/api/demo/jasper/scenario/", {
          credentials: "omit", cache: "no-store", redirect: "error", signal: controller.signal,
        });
        const metadata = response.ok ? await response.json() : null;
        if (!controller.signal.aborted) setScenario(metadata);
      } catch {
        if (!controller.signal.aborted) setScenario(null);
      } finally {
        clearTimeout(timeout);
        if (active === controller) active = null;
      }
    };
    const offline = () => {
      active?.abort();
      active = null;
      setScenario(null);
    };
    refresh();
    const interval = setInterval(refresh, DEMO_REFRESH_INTERVAL_MS);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", offline);
    return () => {
      clearInterval(interval);
      active?.abort();
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", offline);
    };
  }, []);
  return scenario;
}

export default function JasperMap({ switcher, aidId }) {
  const feed = useCurrentAid(true, true);
  const scenario = useScenarioContext();
  const notice = scenario?.notice;

  return (
    <div className="atlas province em-page jasper-map">
      <header className="atlas-heading">
        <div>
          <p className="eyebrow">Historical wildfire exercise</p>
          <h1>{scenario?.title || "Jasper 2024 demonstration"}</h1>
        </div>
        {switcher}
      </header>
      <aside className="alert jasper-exercise" aria-label="Jasper exercise notice">
        <strong>Simulation only · Do not use for emergency decisions</strong>
        <p>The map shows archived wildfire geography and community roles from 2024. Notices, requests and offers in this exercise are simulated.</p>
        {scenario?.incident && <p><b>{scenario.incident.title}</b>{scenario.incident.status && <> · {scenario.incident.status}</>}</p>}
        {notice && <p><b>{notice.title}</b><br />{notice.message}</p>}
        <div className="jasper-exercise-links">
          <a href={`/mutual-aid?${JASPER.query}`}>Open demonstration Mutual Aid</a>
          <a href={INCIDENT_SOURCE}>Parks Canada’s 2024 incident timeline ↗</a>
        </div>
      </aside>
      <EventWorkspace key={aidId || "jasper"} eventId="ab_2024_jasper"
        simulation={{ ...JASPER, aidId, feed }} />
    </div>
  );
}
