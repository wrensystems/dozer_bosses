import React, { useEffect, useState } from "react";
import MutualAidDashboard from "./MutualAidDashboard.jsx";
import { aidApi, demoBoard, demoTokenKey, observeAid } from "./scenario.js";

export default function JasperDashboard() {
  const [scenario, setScenario] = useState(null);
  const [error, setError] = useState("");
  const [resetting, setResetting] = useState(false);
  useEffect(() => observeAid(() => aidApi("/scenario/"), next => {
    const generation = String(next.generation);
    if (localStorage.getItem("jasper_demo_generation") !== generation) {
      localStorage.removeItem(demoTokenKey);
      localStorage.setItem("jasper_demo_generation", generation);
    }
    setScenario(next);
    setError("");
  }, () => setError("The shared exercise is unavailable. Reconnecting…")), []);

  async function reset() {
    if (!window.confirm("Reset Jasper for every participant? This removes exercise submissions and restores the starting scenario.")) return;
    setResetting(true);
    try {
      await aidApi("/reset/", { method: "POST", body: { confirm: "jasper" } });
      window.location.replace(demoBoard);
    } catch {
      setError("Reset could not be confirmed. Check the exercise before trying again.");
      setResetting(false);
    }
  }
  return <>
    {error && <p role="alert" className="ma-feedback">{error}</p>}
    {scenario ? <div hidden={Boolean(error)}>
      <MutualAidDashboard key={scenario.generation} scenario={scenario} reset={reset} resetting={resetting} />
    </div> : !error && <p role="status">Loading the shared exercise…</p>}
  </>;
}
