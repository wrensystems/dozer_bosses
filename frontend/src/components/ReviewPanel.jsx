import React from "react";
import { STEPS, stepStatus } from "../pages/onboarding/surveyModel.js";

const LABEL = { done: "Complete", todo: "Needs info", empty: "Optional, nothing added", skipped: "Skipped, nothing added" };

// Summary of every answer so far (including unsaved edits), with an Edit jump per section.
export default function ReviewPanel({ data, reached, onEdit, onBack, onFinish, canFinish, error }) {
  return (
    <section className="card review" aria-labelledby="review-title">
      <span className="eyebrow">Review</span>
      <h2 id="review-title">Your information</h2>
      <p>Check everything below. Use Edit to change a section; your place in the questionnaire is kept.</p>
      {STEPS.map((s, i) => {
        const status = stepStatus(i, data, reached);
        const rows = s.rows(data).filter((r) => r.value);
        return (
          <div className="review-section" key={s.id}>
            <div className="review-head">
              <h3>{s.group ? `${s.group}: ` : ""}{s.title}</h3>
              <span className={`badge badge-${status}`}>{LABEL[status]}</span>
              <button type="button" className="btn btn-secondary" aria-label={`Edit ${s.title}`} onClick={() => onEdit(i)}>Edit</button>
            </div>
            {rows.length ? (
              <dl>{rows.map((r, k) => <React.Fragment key={k}><dt>{r.label}</dt><dd>{r.value}</dd></React.Fragment>)}</dl>
            ) : (
              <p className="muted">Nothing entered yet.</p>
            )}
          </div>
        );
      })}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button type="button" className="btn btn-secondary" onClick={onBack}>Back to questionnaire</button>
        <button type="button" className="btn btn-primary" onClick={onFinish} disabled={!canFinish}>Save &amp; finish</button>
      </div>
      {!canFinish && <p className="muted">Complete the sections marked "Needs info" to finish.</p>}
    </section>
  );
}
