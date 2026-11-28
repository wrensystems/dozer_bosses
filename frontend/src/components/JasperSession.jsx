import React, { createContext, useEffect, useState } from "react";
import { aidApi, observeAid } from "../pages/mutual-aid/scenario.js";

export const JasperContext = createContext(null);

export default function JasperSession({ children }) {
  const [scenario, setScenario] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => observeAid(() => aidApi("/scenario/"), next => {
    const generation = String(next.generation);
    const previous = localStorage.getItem("jasper_demo_generation");
    if (previous && generation !== previous) {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith("jasper_demo_")) localStorage.removeItem(key);
      }
    }
    localStorage.setItem("jasper_demo_generation", generation);
    setScenario(next);
    setFailed(false);
  }, () => setFailed(true)), []);
  if (!scenario) return <p role="status">{failed ? "Jasper is unavailable. Reconnecting…" : "Opening the Jasper exercise…"}</p>;
  return <JasperContext.Provider key={scenario.generation} value={scenario}>{children}</JasperContext.Provider>;
}
