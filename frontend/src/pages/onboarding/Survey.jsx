import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getMyHousehold, saveMyHousehold } from "../../api/client.js";
import {
  AddressStep, ContactStep, DEPENDENT_FIELDS, ListStep, MEMBER_FIELDS,
  SafetyPlanStep, VEHICLE_FIELDS,
} from "./steps.jsx";

const STEP_COUNT = 6;

export default function Survey() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    getMyHousehold().then(setData).catch(() => setError("Could not load your survey."));
  }, []);

  if (!data) return <div className="container">{error || "Loading..."}</div>;

  const patch = (changes) => setData({ ...data, ...changes });

  const save = async (done) => {
    try {
      await saveMyHousehold({ ...data, survey_completed: done || data.survey_completed });
      return true;
    } catch {
      setError("Could not save. Please try again.");
      return false;
    }
  };

  const next = async () => {
    if (!(await save(step === STEP_COUNT - 1))) return;
    if (step === STEP_COUNT - 1) navigate("/");
    else setStep(step + 1);
  };

  const steps = [
    <ContactStep data={data} onChange={setData} />,
    <AddressStep data={data} onChange={setData} />,
    <ListStep title="Household members" items={data.members ?? []} onChange={(members) => patch({ members })}
      blank={{ name: "", age: "", relationship: "" }} fields={MEMBER_FIELDS} />,
    <ListStep title="Register other family (elderly, children)" items={data.dependents ?? []}
      onChange={(dependents) => patch({ dependents })}
      blank={{ name: "", age: "", category: "other", location: "", needs: "" }} fields={DEPENDENT_FIELDS} />,
    <ListStep title="Vehicles" items={data.vehicles ?? []} onChange={(vehicles) => patch({ vehicles })}
      blank={{ description: "", license_plate: "", capacity: 1, status: "have" }} fields={VEHICLE_FIELDS} />,
    <SafetyPlanStep data={data.safety_plan ?? {}} onChange={(safety_plan) => patch({ safety_plan })} />,
  ];

  return (
    <div className="container">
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
