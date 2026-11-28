import React from "react";
import { Link } from "../utils/scenarioRouter.jsx";

export default function Done() {
  return (
    <div className="page">
      <span className="eyebrow">All set</span>
      <h1>Your evacuation plan is saved</h1>
      <p>Thank you. You can come back to this device at any time to review or update your answers.</p>
      <Link className="btn btn-primary" to="/safetyPlan">Review my safety plan</Link>{" "}
      <Link className="btn btn-secondary" to="/initalSurvey">Review or edit my plan</Link>
    </div>
  );
}
