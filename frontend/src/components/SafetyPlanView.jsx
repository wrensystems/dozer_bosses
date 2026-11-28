import React from "react";
import { petLine } from "../pages/onboarding/surveyModel.js";
import { SAFETY_SECTIONS } from "../pages/onboarding/safetyPlanSections.js";

// Read-only, print-friendly rendering of a stored safety plan (resident evacuation stage and admin).
export default function SafetyPlanView({ plan, pets = [], onEdit }) {
  if (!plan && !pets.length) return <p>No safety plan has been filled in yet.</p>;
  return (
    <div className="safety-plan">
      <h2>{plan?.plan_title || "Safety plan"}</h2>
      {SAFETY_SECTIONS.map((section, si) => {
        const rows = section.fields.filter((f) => plan?.[f.key]);
        if (!rows.length) return null;
        return (
          <section key={section.title}>
            <h3>{section.title}</h3>
            {onEdit && <button type="button" className="btn btn-secondary no-print" aria-label={`Edit ${section.title}`} onClick={() => onEdit(si)}>Edit</button>}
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
      {pets.length > 0 && (
        <section>
          <h3>Pets</h3>
          <ul>{pets.map((p, i) => <li key={p.id ?? i}>{petLine(p)}</li>)}</ul>
        </section>
      )}
      {plan?.notes && <p>Notes: {plan.notes}</p>}
      <button className="btn btn-secondary no-print" onClick={() => window.print()}>Print safety plan</button>
    </div>
  );
}
