import React, { Suspense, lazy, useEffect, useState } from "react";
import { startOfficialFeedSync } from "./emergency/useEmergencyData.js";
import Icon from "./emergency/Icon.jsx";
import EmergencyPage from "./emergency/EmergencyPage.jsx";
import "./province/province.css";

const MapPage = lazy(() => import("./MapPage.jsx"));
const ProvincePage = lazy(() => import("./province/ProvincePage.jsx"));
function currentView() {
  const params = new URLSearchParams(window.location.search);
  if (params.get("scenario") === "fort-mcmurray") return "fort-mcmurray";
  return params.get("view") === "history" ? "history" : "emergency";
}
const links = {
  emergency: "/map/",
  history: "/map/?view=history",
  "fort-mcmurray": "/map/?scenario=fort-mcmurray",
};
export default function AtlasWorkspace() {
  const [view, setView] = useState(currentView);
  useEffect(() => startOfficialFeedSync(), []);
  useEffect(() => {
    const sync = () => setView(currentView());
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  function link(key, name, icon) {
    return (
      <a
        href={links[key]}
        aria-current={view === key ? "page" : undefined}
        onClick={(e) => {
          if (
            e.button !== 0 ||
            e.metaKey ||
            e.ctrlKey ||
            e.shiftKey ||
            e.altKey
          )
            return;
          e.preventDefault();
          window.history.pushState({}, "", links[key]);
          setView(key);
        }}
      >
        <Icon name={icon} size={15} />
        {name}
      </a>
    );
  }
  const switcher = (
    <nav className="em-views" aria-label="Map mode">
      {link("emergency", "Emergency response", "map")}
      {link("history", "Preparedness & history", "time")}
      {view !== "emergency" &&
        link("fort-mcmurray", "Fort McMurray demo", "pin")}
    </nav>
  );
  if (view === "emergency") return <EmergencyPage switcher={switcher} />;
  return (
    <Suspense fallback={<p role="status">Loading historical map…</p>}>
      {view === "history" ? (
        <ProvincePage switcher={switcher} />
      ) : (
        <MapPage switcher={switcher} />
      )}
    </Suspense>
  );
}
