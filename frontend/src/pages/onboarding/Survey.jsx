import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getHouseholdToken, getMyHousehold, saveMyHousehold, setHouseholdToken } from "../../api/client.js";
import { buildPayload } from "./payload.js";
import {
  AddressStep, ContactStep, DEPENDENT_FIELDS, ListStep, MEMBER_FIELDS,
  SafetyPlanSectionStep, VEHICLE_FIELDS,
} from "./steps.jsx";
import { PLAN_SOURCE, SAFETY_SECTIONS } from "./safetyPlanSections.js";

const BASE_STEPS = 5;
const STEP_COUNT = BASE_STEPS + SAFETY_SECTIONS.length;
const STEP_KEY = "evac_survey_step";
const EMPTY = () => ({ members: [], dependents: [], vehicles: [], safety_plan: {} });

const savedStep = () => {
  const n = parseInt(localStorage.getItem(STEP_KEY), 10);
  return n >= 0 && n < STEP_COUNT ? n : 0;
};

export function describeError(e) {
  const base = "Could not save. Please try again.";
  if (!e?.status) return `${base} (cannot reach the server)`;
  const data = e.data;
  if (data && typeof data === "object") {
    const detail = Object.entries(data)
      .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
      .join("; ");
    return `${base} (${e.status}: ${detail})`;
  }
  return `${base} (server error ${e.status})`;
}

export default function Survey() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [step, setStepState] = useState(savedStep);
  const [notice, setNotice] = useState("");

  const setStep = (n) => {
    localStorage.setItem(STEP_KEY, String(n));
    setStepState(n);
  };
  const [error, setError] = useState("");

  useEffect(() => {
    if (!getHouseholdToken()) {
      setData(EMPTY());
      return;
    }
    getMyHousehold()
      .then(setData)
      .catch((e) => {
        if (e.status === 404) {
          // The stored token no longer matches a household (e.g. the database was reset).
          setHouseholdToken(null);
          setStepState(0);
          localStorage.removeItem(STEP_KEY);
          setNotice("We couldn't find your previously saved plan, so you're starting a new one.");
          setData(EMPTY());
        } else {
          setError(describeError(e).replace("save", "load your survey"));
        }
      });
  }, []);

  if (!data) return <div className="page">{error || "Loading..."}</div>;

  const patch = (changes) => setData({ ...data, ...changes });

  const save = async (done) => {
    try {
      const saved = await saveMyHousehold(buildPayload(data, done));
      setData(saved);
      return true;
    } catch (e) {
      setError(describeError(e));
      return false;
    }
  };

  const next = async () => {
    if (!(await save(step === STEP_COUNT - 1))) return;
    if (step === STEP_COUNT - 1) {
      localStorage.removeItem(STEP_KEY);
      navigate("/done");
    }
    else setStep(step + 1);
  };

  const steps = [
    <ContactStep data={data} onChange={setData} />,
    <ListStep title="Who lives in your home? (names and contact info)" items={data.members ?? []}
      onChange={(members) => patch({ members })}
      blank={{ name: "", age: "", relationship: "", phone: "", email: "" }} fields={MEMBER_FIELDS} />,
    <AddressStep data={data} onChange={setData} />,
    <ListStep title="Register other family (elderly, children)" items={data.dependents ?? []}
      onChange={(dependents) => patch({ dependents })}
      blank={{ name: "", age: "", category: "other", location: "", needs: "" }} fields={DEPENDENT_FIELDS} />,
    <ListStep title="Vehicles" items={data.vehicles ?? []} onChange={(vehicles) => patch({ vehicles })}
      blank={{ description: "", license_plate: "", capacity: 1, status: "have" }} fields={VEHICLE_FIELDS} />,
    ...SAFETY_SECTIONS.map((section, i) => (
      <SafetyPlanSectionStep key={section.title} section={section} number={i + 1} total={SAFETY_SECTIONS.length}
        data={data.safety_plan ?? {}} onChange={(safety_plan) => patch({ safety_plan })} />
    )),
  ];

  return (
    <div className="page">
      {notice && <p className="notice" role="status">{notice}</p>}
      {step === 0 && !data.survey_completed && (
        <p>Let's build your evacuation plan. Your answers are saved as you go, so you can leave and come back.</p>
      )}
      <div className="progress" role="progressbar" aria-valuemin={1} aria-valuemax={STEP_COUNT} aria-valuenow={step + 1}>
        <span className="eyebrow">Step {step + 1} of {STEP_COUNT}</span>
        <div className="progress-track"><div className="progress-fill" style={{ width: `${((step + 1) / STEP_COUNT) * 100}%` }} /></div>
      </div>
      {steps[step]}
      {step >= BASE_STEPS && (
        <p><small>Safety plan structure adapted from <a href={PLAN_SOURCE.url} target="_blank" rel="noreferrer">{PLAN_SOURCE.label}</a>.</small></p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        {step > 0 && <button className="btn btn-secondary" onClick={() => setStep(step - 1)}>Back</button>}
        <button className="btn btn-primary" onClick={next}>{step === STEP_COUNT - 1 ? "Finish" : "Save & continue"}</button>
      </div>
    </div>
  );
}
