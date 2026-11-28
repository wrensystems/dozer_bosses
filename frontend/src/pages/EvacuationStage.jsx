import React, { useEffect, useRef, useState } from "react";
import {
  getHouseholdToken, getMyEvacuationResponse, getMyHousehold, saveMyEvacuationResponse,
} from "../api/client.js";
import EvacuationNotice from "../components/EvacuationNotice.jsx";
import SafetyPlanView from "../components/SafetyPlanView.jsx";

const yesNo = (v) => (v === null ? "" : v ? "yes" : "no");
const noticeChanged = "The active notice changed. Review the new notice when it appears, then check in again.";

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

export default function EvacuationStage({ notice, preview = false, household, onHouseholdChange, onOpenMutualAid }) {
  const [form, setForm] = useState({ is_safe: null, has_food: false, has_water: false, needs_medical: null, has_transportation: null });
  const [submitted, setSubmitted] = useState(false);
  const [plan, setPlan] = useState(null);
  const [pets, setPets] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const revision = useRef(0);

  useEffect(() => {
    let live = true;
    const initialRevision = revision.current;
    if (!preview) {
      getMyEvacuationResponse()
        .then((r) => {
          if (live && r?.notice === notice.id && revision.current === initialRevision) {
            setForm(r);
            setSubmitted(true);
          }
        })
        .catch(() => {});
    }
    if (getHouseholdToken()) {
      getMyHousehold().then((h) => {
        if (live) { setPlan(h.safety_plan); setPets(h.pets ?? []); }
      }).catch(() => {});
    }
    return () => { live = false; };
  }, [notice.id, preview]);

  const none = !form.has_food && !form.has_water;
  const set = (changes) => {
    revision.current++;
    setSubmitted(false);
    setForm({ ...form, ...changes });
  };
  const complete = [form.is_safe, form.needs_medical, form.has_transportation].every((answer) => typeof answer === "boolean");

  const submit = async (e) => {
    e.preventDefault();
    if (preview) return;
    const submittedRevision = ++revision.current;
    setSaving(true);
    setSubmitted(false);
    setError("");
    try {
      const response = await saveMyEvacuationResponse({ ...form, notice: notice.id });
      if (getHouseholdToken() !== household) {
        onHouseholdChange(); // A first check-in can register the household. Reload its saved response.
        return;
      }
      if (revision.current !== submittedRevision) return;
      if (!response || (response.notice != null && response.notice !== notice.id)) {
        setError(noticeChanged);
        return;
      }
      setForm(response);
      setSubmitted(true);
    } catch (cause) {
      setError(cause.status === 409 ? noticeChanged : "Could not send your status. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page">
      {preview && (
        <p className="preview-banner" role="status">
          <strong>No active evacuation notice.</strong> This is a read-only preview of what you will see if one is issued.
        </p>
      )}
      <EvacuationNotice notice={notice} />
      <details className="plan-toggle">
        <summary>View my safety plan</summary>
        <SafetyPlanView plan={plan} pets={pets} />
      </details>
      <h2>Check in</h2>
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
          {submitted && <p role="status">Your status was sent. You can update it at any time.</p>}
          <button className="btn btn-primary" type="submit" disabled={preview || !complete || saving}>Submit</button>
        </fieldset>
      </form>
      {!preview && submitted && complete && household && form.notice === notice.id && (
        <button type="button" className="btn btn-secondary" onClick={onOpenMutualAid}>Open mutual aid</button>
      )}
    </div>
  );
}
