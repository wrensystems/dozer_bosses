import { inDemo } from "../utils/scenario.js";
import React, { useEffect, useRef, useState } from "react";
import {
  getHouseholdToken, getMyCheckIn, getMyEvacuationResponse, getMyHousehold, saveMyCheckIn, saveMyEvacuationResponse,
} from "../api/client.js";
import BoxBreathing from "../components/BoxBreathing.jsx";
import LocationShareDialog from "../components/LocationShareDialog.jsx";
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

const SAMPLE_ROSTER = ["Alex (sample)", "Sam (sample)", "Biscuit the dog (sample)"];
const named = (list) => (list ?? []).filter((x) => x.name && x.name.trim());
// Everyone from the initial survey: members, registered dependents and pets, by name.
const rosterFrom = (h) => [
  ...named(h.members).map((m) => m.name.trim()),
  ...named(h.dependents).map((d) => d.name.trim()),
  ...named(h.pets).map((p) => `${p.name.trim()}${p.species ? ` (${p.species})` : ""}`),
];

function PhoneIcon({ ringing }) {
  return (
    <svg className={`phone-icon${ringing ? " ringing" : ""}`} viewBox="0 0 24 24" width="40" height="40" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.6a1 1 0 0 1-.25 1z" />
    </svg>
  );
}

export default function EvacuationStage({ notice, preview = false, household, onHouseholdChange, onOpenMutualAid }) {
  const [form, setForm] = useState({ needs_emergency_services: null, has_food: false, has_water: false, needs_medical: false, has_transportation: null, using_evacuation_route: null, family_accounted: [], family_roster: [] });
  const [submitted, setSubmitted] = useState(false);
  const [noneChosen, setNoneChosen] = useState(false);
  // DEMO ONLY: a simulated 911 call. Nothing is dialed and no telephony or API call is made.
  const [countdown, setCountdown] = useState(null);
  const [mockCalled, setMockCalled] = useState(false);
  const [askLocation, setAskLocation] = useState(false);

  useEffect(() => {
    if (countdown === null) return undefined;
    if (countdown === 0) {
      setCountdown(null);
      setMockCalled(true);
      return undefined;
    }
    const t = setTimeout(() => setCountdown(countdown - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown]);

  const answerEmergency = (yes) => {
    set({ needs_emergency_services: yes });
    setMockCalled(false);
    setCountdown(yes ? 5 : null);
  };
  const [plan, setPlan] = useState(null);
  const [pets, setPets] = useState([]);
  const [people, setPeople] = useState([]);
  const [error, setError] = useState("");

  const revision = useRef(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    const initialRevision = revision.current;
    (preview ? getMyCheckIn() : getMyEvacuationResponse())
      .then((r) => {
        if (live && revision.current === initialRevision && r && (preview || r.notice === notice.id)) {
          setForm({ ...r, family_accounted: r.family_accounted ?? [] });
          setNoneChosen(!r.has_food && !r.has_water);
          setMockCalled(Boolean(r.mock_911_at));
          setSubmitted(true);
        }
      })
      .catch(() => {});
    if (getHouseholdToken()) {
      getMyHousehold().then((h) => {
        if (live) {
          setPlan(h.safety_plan);
          setPets(h.pets ?? []);
          setPeople(rosterFrom(h));
        }
      }).catch(() => {});
    }
    return () => { live = false; };
  }, [notice.id, preview]);

  const none = noneChosen && !form.has_food && !form.has_water;
  const set = (changes) => {
    revision.current++;
    setSubmitted(false);
    setForm({ ...form, ...changes });
  };
  const roster = people.length ? people : preview ? SAMPLE_ROSTER : ["Everyone in my family and pets"];
  const noneRegistered = !people.length && !preview;
  const toggleAccounted = (name) => {
    const has = form.family_accounted.includes(name);
    set({ family_accounted: has ? form.family_accounted.filter((n) => n !== name) : [...form.family_accounted, name] });
  };
  const complete = [form.needs_emergency_services, form.has_transportation, form.using_evacuation_route].every(answer => typeof answer === "boolean");

  const submit = async (e) => {
    e.preventDefault();
    const submittedRevision = ++revision.current;
    setSaving(true);
    setSubmitted(false);
    setError("");
    try {
      const payload = { ...form, family_roster: roster, mock_911_requested: mockCalled };
      const response = preview ? await saveMyCheckIn(payload)
        : await saveMyEvacuationResponse({ ...payload, notice: notice.id });
      if (revision.current !== submittedRevision) return;
      if (!preview && response?.notice !== notice.id) {
        setError(noticeChanged);
        return;
      }
      setForm({ ...response, family_accounted: response.family_accounted ?? [] });
      setSubmitted(true);
      if (inDemo() && !preview && getHouseholdToken() !== household) onHouseholdChange?.();
      setAskLocation(!inDemo());
    } catch (cause) {
      setError(cause.status === 409 ? noticeChanged : "We could not send your answers just yet. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const suggested = [...(none ? ["food", "water"] : []), ...(form.has_transportation === false ? ["transportation"] : [])];
  return (
    <div className="page">
      {preview && (
        <p className="preview-banner" role="status">
          <strong>No active evacuation notice.</strong> This is a sample of what you will see if one is issued. You can try the questions now; your answers are saved to this device for your admin.
        </p>
      )}
      <div className="alert" role="alert">
        <span className="eyebrow">Evacuation alert</span>
        <h1>{notice.title}</h1>
        {notice.reason && <p className="alert-reason">{notice.reason}</p>}
        {notice.message && <p>{notice.message}</p>}
        {[["orders", "Evacuation order area"], ["road_closures", "Road closures"], ["reception_centres", "Where to register"]].map(([key, label]) =>
          notice[key]?.length ? (
            <div className="alert-details" key={key}>
              <h2>{label}</h2>
              <ul>{notice[key].map((line) => <li key={line}>{line}</li>)}</ul>
            </div>
          ) : null)}
        {notice.source && (
          <p className="alert-source"><small>Source: <a href={notice.source.url} target="_blank" rel="noreferrer">{notice.source.label}</a>. Last updated: {notice.source.as_of}.</small></p>
        )}
      </div>
      <section className="calm-card" aria-label="A moment to breathe">
        <h2>Stay calm. Take a deep breath.</h2>
        <p>You have a plan, and you are not alone. Breathe in slowly, breathe out, then focus on your safety plan one step at a time.</p>
        <BoxBreathing />
        <details className="plan-toggle">
          <summary>Open my safety plan</summary>
          <SafetyPlanView plan={plan} pets={pets} checklist showPrint={false} />
        </details>
      </section>
      <form onSubmit={submit} aria-label="Check-in questions">
        <fieldset className="plain">
        <YesNo legend="Do you need emergency services?" name="emergency" value={form.needs_emergency_services} onChange={answerEmergency} />
        {countdown !== null && (
          <div className="mock-call" role="alert">
            <PhoneIcon ringing />
            <p className="mock-call-demo"><strong>DEMO – this is a mock call. No one is being called.</strong></p>
            <p>Simulating a call to 911 in <strong>{countdown}</strong> second{countdown === 1 ? "" : "s"}…</p>
            <button type="button" className="btn btn-secondary" onClick={() => setCountdown(null)}>Cancel mock call</button>
          </div>
        )}
        {mockCalled && form.needs_emergency_services && (
          <div className="mock-call mock-call-done">
            <PhoneIcon />
            <p className="mock-call-demo"><strong>DEMO – this is a mock call. No one was called.</strong></p>
            <p>Simulated 911 call connected. In a real emergency, call 911 yourself.</p>
          </div>
        )}
        <fieldset>
          <legend>Have you had something to eat/drink recently?</legend>
          <label><input type="checkbox" checked={form.has_food} onChange={(e) => { setNoneChosen(false); set({ has_food: e.target.checked }); }} />Yes, I've eaten</label>
          <label><input type="checkbox" checked={form.has_water} onChange={(e) => { setNoneChosen(false); set({ has_water: e.target.checked }); }} />Yes, I've had water or drinks</label>
          <label>
            <input type="checkbox" checked={none} onChange={() => { setNoneChosen(true); set({ has_food: false, has_water: false }); }} />
            No, nothing recently
          </label>
        </fieldset>
        <YesNo legend="Do you have transportation?" name="transport" value={form.has_transportation} onChange={(v) => set({ has_transportation: v })} />
        <fieldset>
          <legend>Is your family and pets accounted for?</legend>
          {noneRegistered && <p className="muted">You have not registered family or pets yet, so tick this once everyone is with you.</p>}
          {roster.map((name) => (
            <label key={name}><input type="checkbox" checked={form.family_accounted.includes(name)} onChange={() => toggleAccounted(name)} />{name}</label>
          ))}
        </fieldset>
        <YesNo legend="Are you using your evacuation route?" name="route" value={form.using_evacuation_route ?? null} onChange={(v) => set({ using_evacuation_route: v })} />
        {error && <p className="error" role="alert">{error}</p>}
        {submitted && <p role="status">Thank you. Your answers were sent, and you can update them at any time.</p>}
        <button className="btn btn-primary" type="submit" disabled={!complete || saving}>Submit</button>
        </fieldset>
      </form>
      {!preview && submitted && complete && household && form.notice === notice.id && (
        <div className="actions">
          <button type="button" className="btn btn-secondary" onClick={() => onOpenMutualAid()}>Open mutual aid</button>
          {suggested.length > 0 && <button type="button" onClick={() => onOpenMutualAid(suggested)}>Review suggested aid request</button>}
        </div>
      )}
      {askLocation && <LocationShareDialog onClose={() => {
        setAskLocation(false);
        if (!preview && getHouseholdToken() !== household) onHouseholdChange();
      }} />}
    </div>
  );
}
