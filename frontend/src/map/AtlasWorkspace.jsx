import React, { Suspense, lazy, useEffect, useState } from "react";
import { formatAidSelection, readAidSelection } from "../utils/aidSelection.js";
import { startOfficialFeedSync } from "./emergency/useEmergencyData.js";
import Icon from "./emergency/Icon.jsx";
import EmergencyPage from "./emergency/EmergencyPage.jsx";
import "./province/province.css";

const MapPage = lazy(() => import("./MapPage.jsx"));
const ProvincePage = lazy(() => import("./province/ProvincePage.jsx"));
const JasperMap = lazy(() => import("./JasperMap.jsx"));
function currentView(search) {
  const params = new URLSearchParams(search);
  if (params.get("scenario") === "jasper-2024") return "jasper-2024";
  if (params.get("scenario") === "fort-mcmurray") return "fort-mcmurray";
  return params.get("view") === "history" ? "history" : "emergency";
}
const links = {
  emergency: "/map/",
  history: "/map/?view=history",
  "fort-mcmurray": "/map/?scenario=fort-mcmurray",
  "jasper-2024": "/map/?scenario=jasper-2024",
};
export default function AtlasWorkspace() {
  const [search, setSearch] = useState(() => window.location.search);
  const view = currentView(search);
  const aid = readAidSelection(search);
  const aidId = aid && formatAidSelection(aid.kind, aid.id);
  const jasper = view === "jasper-2024";
  useEffect(() => jasper ? undefined : startOfficialFeedSync(), [jasper]);
  useEffect(() => {
    const sync = () => setSearch(window.location.search);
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
          window.dispatchEvent(new Event("iapgo-map-mode"));
          setSearch(window.location.search);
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
      {link("jasper-2024", "Jasper 2024 demo", "pin")}
      {view !== "emergency" && !jasper &&
        link("fort-mcmurray", "Fort McMurray demo", "pin")}
    </nav>
  );
  if (view === "emergency") {
    return <EmergencyPage switcher={switcher} aidId={aidId} />;
  }
  return (
    <Suspense fallback={<p role="status">Loading historical map…</p>}>
      {jasper ? (
        <JasperMap switcher={switcher} aidId={aidId} />
      ) : view === "history" ? (
        <ProvincePage switcher={switcher} />
      ) : (
        <MapPage switcher={switcher} />
      )}
    </Suspense>
  );
}
