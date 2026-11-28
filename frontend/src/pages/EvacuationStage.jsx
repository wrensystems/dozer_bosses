import React, { useEffect, useState } from "react";
import {
  getMyEvacuationResponse, getMyHousehold, saveMyEvacuationResponse,
} from "../api/client.js";
import SafetyPlanView from "../components/SafetyPlanView.jsx";

const yesNo = (v) => (v === null ? "" : v ? "yes" : "no");

function YesNo({ legend, name, value, onChange }) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      {["yes", "no"].map((opt) => (
        <label key={opt}>
          <input type="radio" name={name} checked={yesNo(value) === opt} onChange={() => onChange(opt === "yes")} />
          {opt === "yes" ? "Yes" : "No"}
        </label>
      ))}
    </fieldset>
  );
}

export default function EvacuationStage({ notice, preview = false }) {
  const [form, setForm] = useState({ is_safe: null, has_food: false, has_water: false, needs_medical: null, has_transportation: null });
  const [submitted, setSubmitted] = useState(false);
  const [plan, setPlan] = useState(null);
  const [pets, setPets] = useState([]);
  const [error, setError] = useState("");
  const [planOpen, setPlanOpen] = useState(false);

  useEffect(() => {
    if (!preview) {
      getMyEvacuationResponse()
        .then((r) => {
          if (r) {
            setForm(r);
            setSubmitted(true);
          }
        })
        .catch(() => {});
    }
    getMyHousehold().then((h) => { setPlan(h.safety_plan); setPets(h.pets ?? []); }).catch(() => {});
  }, [notice.id, preview]);

  const none = !form.has_food && !form.has_water;
  const set = (changes) => {
    setSubmitted(false);
    setForm({ ...form, ...changes });
  };
  const complete = form.is_safe !== null && form.needs_medical !== null && form.has_transportation !== null;

  const submit = async (e) => {
    e.preventDefault();
    if (preview) return;
    setError("");
    try {
      setForm(await saveMyEvacuationResponse(form));
      setSubmitted(true);
    } catch {
      setError("We could not send your answers just yet. Please try again.");
    }
  };

  return (
    <div className="page">
      {preview && (
        <p className="preview-banner" role="status">
          <strong>No active evacuation notice.</strong> This is a read-only preview of what you will see if one is issued.
        </p>
      )}
      <div className="alert" role="alert">
        <span className="eyebrow">Evacuation alert</span>
        <h1>{notice.title}</h1>
        {notice.reason && <p className="alert-reason"><strong>Why you are being asked to leave:</strong> {notice.reason}</p>}
        {notice.message && <p>{notice.message}</p>}
      </div>
      <section className="calm-card" aria-label="A moment to breathe">
        <h2>Stay calm. Take a deep breath.</h2>
        <p>You have a plan, and you are not alone. Breathe in slowly, breathe out, then focus on your safety plan one step at a time.</p>
        <button type="button" className="btn btn-primary" onClick={() => setPlanOpen(true)}>Open my safety plan</button>
      </section>
      <details className="plan-toggle" open={planOpen} onToggle={(e) => setPlanOpen(e.currentTarget.open)}>
        <summary>View my safety plan</summary>
        <SafetyPlanView plan={plan} pets={pets} />
      </details>
      <h2>Let us know how you are</h2>
      <p className="muted">Answer what you can. It helps us get help to the people who need it most.</p>
      <form onSubmit={submit}>
        <fieldset className="plain" disabled={preview}>
        <YesNo legend="Are you in a safe location?" name="safe" value={form.is_safe} onChange={(v) => set({ is_safe: v })} />
        <fieldset>
          <legend>What do you have?</legend>
          <label><input type="checkbox" checked={form.has_food} onChange={(e) => set({ has_food: e.target.checked })} />Food</label>
          <label><input type="checkbox" checked={form.has_water} onChange={(e) => set({ has_water: e.target.checked })} />Water</label>
          <label>
            <input type="checkbox" checked={none} onChange={() => set({ has_food: false, has_water: false })} />
            None of the above
          </label>
        </fieldset>
        <YesNo legend="Do you need medical attention?" name="medical" value={form.needs_medical} onChange={(v) => set({ needs_medical: v })} />
        <YesNo legend="Do you have transportation?" name="transport" value={form.has_transportation} onChange={(v) => set({ has_transportation: v })} />
        {error && <p className="error" role="alert">{error}</p>}
        {submitted && <p role="status">Thank you. Your answers were sent, and you can update them at any time.</p>}
        <button className="btn btn-primary" type="submit" disabled={preview || !complete}>Submit</button>
        </fieldset>
      </form>
    </div>
  );
}
