import React, { useSyncExternalStore } from "react";
import { demoBoard, demoMap, inDemo } from "../pages/mutual-aid/scenario.js";
import "./aid-header.css";

function watchMode(update) {
  window.addEventListener("popstate", update);
  window.addEventListener("iapgo-map-mode", update);
  return () => {
    window.removeEventListener("popstate", update);
    window.removeEventListener("iapgo-map-mode", update);
  };
}

export default function AidHeader({ current }) {
  const demo = useSyncExternalStore(watchMode, inDemo);
  return <header className="aid-masthead">
    <div className="aid-masthead-inner">
      <div className="entry-brand"><span className="entry-brand-mark" aria-hidden="true">+</span>IAPGo</div>
      {demo && <strong className="aid-mode">Demo mode · Jasper 2024</strong>}
      <nav aria-label="Mutual aid workspace">
        <a aria-current={current === "dashboard" ? "page" : undefined} href={demo ? demoBoard : "/mutual-aid"}>Dashboard</a>
        <a aria-current={current === "map" ? "page" : undefined} href={demo ? demoMap : "/map/"}>Map</a>
      </nav>
      {demo && <details className="aid-exercise-menu"><summary>Exercise menu</summary>
        <div>{[["/initalSurvey","Register household"],["/safetyPlan","Safety plan"],["/evacuation","Evacuation check-in"],["/admin/login","Staff sign-in"]].map(([url,label]) =>
          <a key={url} href={url+"?scenario=jasper-2024"}>{label}</a>)}<a href="/welcomeScreen">Exit exercise</a></div>
      </details>}
    </div>
  </header>;
}
