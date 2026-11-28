import { storageKey } from "../utils/scenario.js";
import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "../utils/scenarioRouter.jsx";
import { getHouseholdToken, getMyHousehold } from "../api/client.js";
import SafetyPlanView from "../components/SafetyPlanView.jsx";
import { BASE_STEP_COUNT } from "./onboarding/surveyModel.js";

const STEP_KEY = "evac_survey_step";

// Read-only view of the resident's saved safety plan, with Edit links back to each section.
export default function SafetyPlanReview() {
  const navigate = useNavigate();
  const [h, setH] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!getHouseholdToken()) { setH({}); return; }
    getMyHousehold().then(setH).catch(() => setError("Could not load your safety plan."));
  }, []);
  const edit = (sectionIndex) => {
    localStorage.setItem(storageKey(STEP_KEY), String(BASE_STEP_COUNT + sectionIndex));
    navigate("/initalSurvey");
  };
  const backLink = (
    <p className="no-print">
      {h?.survey_completed
        ? <Link className="btn btn-secondary" to="/evacueeDashboard">Back to dashboard</Link>
        : <Link className="btn btn-secondary" to="/initalSurvey">Back to questionnaire</Link>}
    </p>
  );
  return (
    <div className="page">
      <span className="eyebrow">Safety plan</span>
      <h1>Review my safety plan</h1>
      {backLink}
      {error && <p className="error" role="alert">{error}</p>}
      {h && <SafetyPlanView plan={h.safety_plan} pets={h.pets} onEdit={edit} checklist />}
      {backLink}
    </div>
  );
}
