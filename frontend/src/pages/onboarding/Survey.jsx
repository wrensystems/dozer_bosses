import { inDemo, storageKey } from "../../utils/scenario.js";
import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "../../utils/scenarioRouter.jsx";
import { getHouseholdToken, getMyHousehold, saveMyHousehold, setHouseholdToken } from "../../api/client.js";
import { buildPayload } from "./payload.js";
import {
  AddressStep, ContactStep, DEPENDENT_FIELDS, ListStep, MEMBER_FIELDS, PET_BLANK, PET_FIELDS,
  SafetyPlanSectionStep, VEHICLE_FIELDS,
} from "./steps.jsx";
import { PLAN_SOURCE, SAFETY_SECTIONS } from "./safetyPlanSections.js";
import { BASE_STEP_COUNT, STEPS, safetyPlanFilled, stepStatus } from "./surveyModel.js";
import Stepper from "../../components/Stepper.jsx";
import ReviewPanel from "../../components/ReviewPanel.jsx";

const BASE_STEPS = BASE_STEP_COUNT;
const STEP_COUNT = STEPS.length;
const REACHED_KEY = "evac_survey_reached";
const STEP_KEY = "evac_survey_step";
const EMPTY = () => ({ members: [], dependents: [], pets: [], vehicles: [], safety_plan: {} });

const savedStep = () => {
  const n = parseInt(localStorage.getItem(storageKey(STEP_KEY)), 10);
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

  const [reached, setReached] = useState(() => Math.max(savedStep(), parseInt(localStorage.getItem(storageKey(REACHED_KEY)), 10) || 0));
  const [reviewing, setReviewing] = useState(false);

  const setStep = (n) => {
    localStorage.setItem(storageKey(STEP_KEY), String(n));
    setStepState(n);
    if (n > reached) {
      localStorage.setItem(storageKey(REACHED_KEY), String(n));
      setReached(n);
    }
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
          localStorage.removeItem(storageKey(STEP_KEY));
          localStorage.removeItem(storageKey(REACHED_KEY));
          setReached(0);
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

  // Jump anywhere (stepper or review). Unsaved edits stay in memory and are saved if a household already exists.
  const goTo = async (i) => {
    if (data.id) await save(false);
    setReviewing(false);
    setStep(i);
  };

  const finish = async () => {
    if (!(await save(true))) return;
    localStorage.removeItem(storageKey(STEP_KEY));
    localStorage.removeItem(storageKey(REACHED_KEY));
    navigate("/evacueeDashboard");
  };
  const canFinish = STEPS.every((_, i) => stepStatus(i, data, reached) !== "todo");

  const next = async () => {
    if (!(await save(step === STEP_COUNT - 1))) return;
    if (step === STEP_COUNT - 1) {
      localStorage.removeItem(storageKey(STEP_KEY));
      localStorage.removeItem(storageKey(REACHED_KEY));
      navigate("/evacueeDashboard");
    }
    else setStep(step + 1);
  };

  const steps = [
    <ContactStep data={data} onChange={setData} />,
    <ListStep title="Who lives in your home? (names and contact info)" items={data.members ?? []}
      onChange={(members) => patch({ members })}
      blank={{ name: "", age: "", relationship: "", phone: "", email: "" }} fields={MEMBER_FIELDS} />,
    <AddressStep data={data} onChange={setData} />,
    <>
      <ListStep title="Register other family (elderly, children)" items={data.dependents ?? []}
      onChange={(dependents) => patch({ dependents })}
      blank={{ name: "", age: "", category: "other", location: "", needs: "" }} fields={DEPENDENT_FIELDS} />
      <ListStep title="Pets" items={data.pets ?? []} onChange={(pets) => patch({ pets })} blank={{ ...PET_BLANK }} fields={PET_FIELDS} />
    </>,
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
      {inDemo() && step === 0 && <p>Use fictional details. Your exercise household receives a simulated map point near Jasper for notice targeting.</p>}
      {step === 0 && !data.survey_completed && (
        <p>Let's build your evacuation plan. Your answers are saved as you go, so you can leave and come back.</p>
      )}
      <div className="review-bar">
        {data.survey_completed && canFinish && !reviewing
          ? <Link className="btn btn-secondary" to="/evacueeDashboard">Back to dashboard</Link>
          : (
            <button type="button" className="btn btn-secondary" aria-pressed={reviewing} onClick={() => setReviewing(!reviewing)}>
              {reviewing ? "Close review" : "Review my information"}
            </button>
          )}
        {safetyPlanFilled(data, reached) && <Link className="btn btn-primary" to="/safetyPlan">Review my safety plan</Link>}
      </div>
      <Stepper current={step} data={data} reached={reached} onSelect={goTo} stickyTitle={!reviewing} />
      {reviewing ? (
        <ReviewPanel data={data} reached={reached} onEdit={goTo} onBack={() => setReviewing(false)}
          onFinish={finish} canFinish={canFinish} error={error} />
      ) : (
      <div className="card">
      {steps[step]}
      {!reviewing && step >= BASE_STEPS && (
        <p><small>Safety plan structure adapted from <a href={PLAN_SOURCE.url} target="_blank" rel="noreferrer">{PLAN_SOURCE.label}</a>.</small></p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        {step > 0 && <button className="btn btn-secondary" onClick={() => setStep(step - 1)}>Back</button>}
        <button className="btn btn-primary" onClick={next}>{step === STEP_COUNT - 1 ? "Finish" : "Save & continue"}</button>
      </div>
      </div>
      )}
    </div>
  );
}
