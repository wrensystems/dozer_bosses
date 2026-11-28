import React, { useEffect, useState } from "react";
import MutualAidDashboard from "./MutualAidDashboard.jsx";
import { aidApi, demoBoard, demoTokenKey, observeAid } from "./scenario.js";
import { categoryName } from "./requests.js";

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
  const history = scenario?.historical_mutual_aid;
  return <div className="jasper-dashboard">
    <section className="jasper-intro" aria-label="Jasper demonstration">
      <div className="jasper-toolbar"><strong>Jasper 2024 · Shared demonstration</strong>
        <a href="/mutual-aid">Exit to live dashboard</a></div>
      {scenario && <>
        <h2>{scenario.incident.title}</h2>
        <p><b>Simulated incident</b> · {scenario.incident.status}</p>
        <p><b>Exercise notice</b> · {scenario.notice.title}. {scenario.notice.message || scenario.notice.reason}</p>
        <p>All interactive requests, offers, locations and availability in this exercise are simulated. Changes are shared across participating devices.</p>
        {history && <details><summary>Historical foundation · Jasper 2024</summary>
          <p>{history.source} · {history.sampled_records} sampled records, including {history.directions.request} requests and {history.directions.offer} offers.</p>
          <p>Historical aid categories include {Object.keys(history.aid_types).map(categoryName).join(", ")}. The sample describes reported activity during the wildfire. It supplies no verified residential locations or present-day availability.</p>
        </details>}
        <button className="ma-link" type="button" disabled={resetting} onClick={reset}>Reset shared exercise</button>
      </>}
      {error && <p role="alert">{error}</p>}
    </section>
    {scenario && <div hidden={Boolean(error)}><MutualAidDashboard key={scenario.generation} /></div>}
  </div>;
}
