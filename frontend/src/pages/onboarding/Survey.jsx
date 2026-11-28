import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getHouseholdToken, getMyHousehold, saveMyHousehold } from "../../api/client.js";
import { buildPayload } from "./payload.js";
import {
  AddressStep, ContactStep, DEPENDENT_FIELDS, ListStep, MEMBER_FIELDS,
  SafetyPlanStep, VEHICLE_FIELDS,
} from "./steps.jsx";

const STEP_COUNT = 6;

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
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!getHouseholdToken()) {
      setData({ members: [], dependents: [], vehicles: [], safety_plan: {} });
      return;
    }
    getMyHousehold()
      .then(setData)
      .catch((e) =>
        e.status === 404
          ? setData({ members: [], dependents: [], vehicles: [], safety_plan: {} })
          : setError("Could not load your survey.")
      );
  }, []);

  if (!data) return <div className="container">{error || "Loading..."}</div>;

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
    if (step === STEP_COUNT - 1) navigate("/done");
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
    <SafetyPlanStep data={data.safety_plan ?? {}} onChange={(safety_plan) => patch({ safety_plan })} />,
  ];

  return (
    <div className="container">
      {step === 0 && !data.survey_completed && (
        <p>Let's build your evacuation plan. Your answers are saved as you go, so you can leave and come back.</p>
      )}
      <p>Step {step + 1} of {STEP_COUNT}</p>
      {steps[step]}
      {error && <p className="error">{error}</p>}
      <div>
        {step > 0 && <button onClick={() => setStep(step - 1)}>Back</button>}
        <button onClick={next}>{step === STEP_COUNT - 1 ? "Finish" : "Save & continue"}</button>
      </div>
    </div>
  );
}
