import React, { useState } from "react";
import { getHouseholdToken } from "../api/client.js";
import { petLine } from "../pages/onboarding/surveyModel.js";
import { SAFETY_SECTIONS } from "../pages/onboarding/safetyPlanSections.js";

// Read-only, print-friendly rendering of a stored safety plan (resident evacuation stage and admin).
const checkedKey = () => `evac_plan_checked_${getHouseholdToken() || "device"}`;
const loadChecked = () => {
  try { return JSON.parse(localStorage.getItem(checkedKey())) || {}; } catch { return {}; }
};

// With `checklist`, every item gets a checkbox; ticks are remembered on this device per household.
export default function SafetyPlanView({ plan, pets = [], onEdit, checklist = false }) {
  const [checked, setChecked] = useState(loadChecked);
  if (!plan && !pets.length) return <p>No safety plan has been filled in yet.</p>;
  const toggle = (id) => {
    const next = { ...checked, [id]: !checked[id] };
    setChecked(next);
    localStorage.setItem(checkedKey(), JSON.stringify(next));
  };
  const box = (id, label) => (
    checklist ? (
      <label className="check-item">
        <input type="checkbox" checked={!!checked[id]} onChange={() => toggle(id)} />
        <span>{label}</span>
      </label>
    ) : label
  );
  const ids = [
    ...SAFETY_SECTIONS.flatMap((s) => s.fields.filter((f) => plan?.[f.key]).map((f) => `f:${f.key}`)),
    ...pets.map((p, i) => `p:${p.id ?? i}`),
  ];
  const done = ids.filter((id) => checked[id]).length;
  return (
    <div className="safety-plan">
      {checklist && ids.length > 0 && (
        <p className="plan-progress" data-testid="plan-progress" aria-live="polite">{done} of {ids.length} done</p>
      )}
      <h2 className="plan-title">{plan?.plan_title || "Safety plan"}</h2>
      {SAFETY_SECTIONS.map((section, si) => {
        const rows = section.fields.filter((f) => plan?.[f.key]);
        if (!rows.length) return null;
        return (
          <section key={section.title}>
            <div className="plan-head">
              <h3>{section.title}</h3>
              {onEdit && <button type="button" className="btn btn-secondary no-print" aria-label={`Edit ${section.title}`} onClick={() => onEdit(si)}>Edit</button>}
            </div>
            <dl>
              {rows.map((f) => (
                <React.Fragment key={f.key}>
                  <dt>{box(`f:${f.key}`, f.label)}</dt>
                  <dd>{f.kind === "checkbox" ? "Yes" : plan[f.key]}</dd>
                </React.Fragment>
              ))}
            </dl>
          </section>
        );
      })}
      {pets.length > 0 && (
        <section>
          <div className="plan-head"><h3>Pets</h3></div>
          <ul>{pets.map((p, i) => <li key={p.id ?? i}>{box(`p:${p.id ?? i}`, petLine(p))}</li>)}</ul>
        </section>
      )}
      {plan?.notes && <p className="plan-notes"><strong>Notes:</strong> {plan.notes}</p>}
      <button type="button" className="btn btn-primary no-print" onClick={() => window.print()}>Print safety plan</button>
    </div>
  );
}
