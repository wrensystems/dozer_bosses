import React, { useEffect, useState } from "react";
import { Link, useParams } from "../../utils/scenarioRouter.jsx";
import { petLine } from "../onboarding/surveyModel.js";
import SafetyPlanView from "../../components/SafetyPlanView.jsx";
import { getHousehold } from "../../api/client.js";

export default function HouseholdDetail() {
  const { id } = useParams();
  const [h, setH] = useState(null);

  useEffect(() => {
    getHousehold(id).then(setH);
  }, [id]);

  if (!h) return <div className="page">Loading...</div>;
  return (
    <div className="page">
      <Link to="/admin">&larr; All households</Link>
      <h1>{h.contact_name || "Household"} #{h.id}</h1>
      <p>{h.street_address}, {h.city} {h.state} {h.postal_code}</p>
      <p>{h.phone} {h.alternate_phone} {h.email}</p>
      <h2>Members</h2>
      <ul>{h.members.map((m) => <li key={m.id}>{m.name} ({m.age}) {m.relationship}</li>)}</ul>
      <h2>Registered dependents</h2>
      <ul>{h.dependents.map((d) => <li key={d.id}>{d.name} ({d.age ?? "?"}) - {d.category}. {d.needs}</li>)}</ul>
      <h2>Pets</h2>
      <ul>{(h.pets ?? []).map((p) => <li key={p.id}>{petLine(p)}</li>)}</ul>
      <h2>Vehicles</h2>
      <ul>{h.vehicles.map((v) => <li key={v.id}>{v.description} - {v.capacity} seats ({v.status})</li>)}</ul>
      <SafetyPlanView plan={h.safety_plan} pets={h.pets} />
    </div>
  );
}
