import React from "react";
import { SAFETY_SECTIONS } from "../pages/onboarding/safetyPlanSections.js";

// Read-only, print-friendly rendering of a stored safety plan (resident evacuation stage and admin).
export default function SafetyPlanView({ plan }) {
  if (!plan) return <p>No safety plan has been filled in yet.</p>;
  return (
    <div className="safety-plan">
      <h2>{plan.plan_title || "Safety plan"}</h2>
      {SAFETY_SECTIONS.map((section) => {
        const rows = section.fields.filter((f) => plan[f.key]);
        if (!rows.length) return null;
        return (
          <section key={section.title}>
            <h3>{section.title}</h3>
            <dl>
              {rows.map((f) => (
                <React.Fragment key={f.key}>
                  <dt>{f.label}</dt>
                  <dd>{f.kind === "checkbox" ? "Yes" : plan[f.key]}</dd>
                </React.Fragment>
              ))}
            </dl>
          </section>
        );
      })}
      {plan.notes && <p>Notes: {plan.notes}</p>}
      <button className="btn btn-secondary no-print" onClick={() => window.print()}>Print safety plan</button>
    </div>
  );
}
