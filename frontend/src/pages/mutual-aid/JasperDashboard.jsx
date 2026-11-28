import React, { useContext, useState } from "react";
import MutualAidDashboard from "./MutualAidDashboard.jsx";
import { JasperContext } from "../../components/JasperSession.jsx";
import { aidApi, demoBoard } from "./scenario.js";

export default function JasperDashboard() {
  const scenario = useContext(JasperContext);
  const [error, setError] = useState("");
  const [resetting, setResetting] = useState(false);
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
