import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { getActiveNotice, getHouseholdToken, getMyHousehold, saveMyHousehold } from "../api/client.js";
import { EVACUATION_SCENARIO } from "../config/evacuationScenario.js";
import { STEPS } from "./onboarding/surveyModel.js";

const STEP_KEY = "evac_survey_step";
const TABS = [
  { id: "profile", label: "Profile / Update Info" },
  { id: "status", label: "Status of Home / Area" },
  { id: "services", label: "Nearby Services / Supports Available" },
];

// Mock, clearly labelled placeholders until a real directory of supports is connected.
const MOCK_SERVICES = [
  { name: "Canadian Red Cross Alberta Wildfire Support", note: "Registration and emergency assistance for evacuees (call 1-800-863-6582).", url: "https://www.redcross.ca" },
  { name: "Alberta 211", note: "Dial 211 for local supports, shelters and community services.", url: "https://ab.211.ca" },
  { name: "Alberta 511", note: "Road closures and highway conditions.", url: "https://511.alberta.ca" },
  { name: "Municipality of Jasper", note: "Official updates for the Jasper community.", url: "https://www.jasper-alberta.com" },
];

const firstName = (h) => (h?.members?.find((m) => m.name)?.name || h?.contact_name || "").trim().split(/\s+/)[0];
const stepIndex = (id) => STEPS.findIndex((s) => s.id === id);

function Tile({ to, title, hint, disabled }) {
  const body = <><strong>{title}</strong><span>{hint}</span></>;
  return disabled
    ? <div className="evacuee-tile disabled" role="link" aria-disabled="true">{body}</div>
    : <Link className="evacuee-tile" to={to}>{body}</Link>;
}

function Family({ household }) {
  const navigate = useNavigate();
  const edit = (id) => { localStorage.setItem(STEP_KEY, String(stepIndex(id))); navigate("/initalSurvey"); };
  const members = (household.members || []).filter((m) => m.name);
  const dependents = (household.dependents || []).filter((d) => d.name);
  const pets = (household.pets || []).filter((p) => p.name);
  return (
    <section className="evacuee-panel" aria-label="Family and dependents">
      <h2>Family / Dependents</h2>
      <h3>Residents</h3>
      {members.length ? <ul>{members.map((m, i) => <li key={i}>{m.name}{m.age ? `, age ${m.age}` : ""}</li>)}</ul> : <p>None added yet.</p>}
      <button type="button" className="btn btn-secondary" onClick={() => edit("members")}>Edit residents</button>
      <h3>Other family</h3>
      {dependents.length ? <ul>{dependents.map((d, i) => <li key={i}>{d.name} ({d.category})</li>)}</ul> : <p>None registered.</p>}
      <h3>Pets</h3>
      {pets.length ? <ul>{pets.map((p, i) => <li key={i}>{p.name} ({p.species})</li>)}</ul> : <p>None registered.</p>}
      <button type="button" className="btn btn-secondary" onClick={() => edit("dependents")}>Edit family &amp; pets</button>
    </section>
  );
}

function Profile({ household, onSaved }) {
  const [form, setForm] = useState({
    contact_name: household.contact_name || "", phone: household.phone || "",
    alternate_phone: household.alternate_phone || "", email: household.email || "",
  });
  const [msg, setMsg] = useState("");
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    setMsg("");
    try {
      onSaved(await saveMyHousehold({ ...form, id: household.id }));
      setMsg("Saved.");
    } catch {
      setMsg("We could not save just yet. Please try again.");
    }
  };
  return (
    <form className="entry-form evacuee-panel" onSubmit={save} aria-label="Update my information">
      <h2>Profile / Update Info</h2>
      <label>Name<input value={form.contact_name} onChange={set("contact_name")} /></label>
      <label>Phone<input type="tel" value={form.phone} onChange={set("phone")} /></label>
      <label>Alternate phone<input type="tel" value={form.alternate_phone} onChange={set("alternate_phone")} /></label>
      <label>Email<input type="email" value={form.email} onChange={set("email")} /></label>
      <button type="submit" className="btn btn-primary">Save changes</button>
      {msg && <p role="status">{msg}</p>}
      <p><Link to="/initalSurvey">Review or edit my full questionnaire</Link></p>
    </form>
  );
}

function Status({ notice, household }) {
  const address = [household?.street_address, household?.city].filter(Boolean).join(", ");
  return (
    <section className="evacuee-panel" aria-label="Status of home and area">
      <h2>Status of Home / Area</h2>
      {address && <p>Your home: {address}</p>}
      {notice
        ? <p role="alert"><strong>Active evacuation notice: {notice.title}.</strong> {notice.reason} <Link to="/evacuation">Open my check-in</Link></p>
        : <p role="status">No active evacuation notice for your area right now. We will take you to the evacuation page if one is issued.</p>}
    </section>
  );
}

function Services() {
  return (
    <section className="evacuee-panel" aria-label="Nearby services and supports">
      <h2>Nearby Services / Supports Available</h2>
      <p className="demo-tag">Example list – links to public services; not live, location-based results</p>
      <ul>{MOCK_SERVICES.map((s) => <li key={s.name}><a href={s.url} target="_blank" rel="noreferrer">{s.name}</a>: {s.note}</li>)}</ul>
    </section>
  );
}

export default function EvacueeDashboard() {
  const [params, setParams] = useSearchParams();
  const tab = [...TABS, { id: "family" }].some((t) => t.id === params.get("tab")) ? params.get("tab") : null;
  const [household, setHousehold] = useState(getHouseholdToken() ? undefined : null);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (getHouseholdToken()) getMyHousehold().then(setHousehold).catch(() => { setHousehold(null); setError("Could not load your information."); });
    getActiveNotice().then((n) => setNotice(n?.id ? n : null)).catch(() => {});
  }, []);

  if (household === undefined) return <p role="status">Loading your dashboard…</p>;
  const name = firstName(household);
  const go = (id) => setParams(id ? { tab: id } : {});
  const view = tab === "profile" ? (household ? <Profile household={household} onSaved={setHousehold} /> : <p>Complete the questionnaire first. <Link to="/initalSurvey">Get started</Link></p>)
    : tab === "family" ? (household ? <Family household={household} /> : <p>Complete the questionnaire first. <Link to="/initalSurvey">Get started</Link></p>)
    : tab === "status" ? <Status notice={notice} household={household} />
    : tab === "services" ? <Services />
    : null;

  return (
    <div className="page evacuee-dashboard">
      <span className="eyebrow">My dashboard</span>
      <h1>Hi {name || "there"}!</h1>
      {error && <p className="error" role="alert">{error}</p>}
      {view ? (
        <>
          <button type="button" className="btn btn-secondary" onClick={() => go(null)}>&larr; Dashboard</button>
          {view}
        </>
      ) : (
        <>
          <div className="evacuee-grid">
            <Tile to="/evacuation" title="Requests" disabled={!notice}
              hint={notice ? "Open my evacuation check-in" : "Only available during an evacuation or emergency"} />
            <Tile to="/safetyPlan" title="Safety Plan" hint="Review my plan" />
            <Tile to="/evacueeDashboard?tab=family" title="Family/Dependents" hint="People and pets I registered" />
            <Tile to="/evacuation" title="Info on Fire/Updates" hint="Official updates from authorities" />
          </div>
          <section className="evacuee-bar" aria-label="Additional Services"><strong>Additional Services</strong><span>More supports coming soon.</span><Link className="btn btn-secondary" to="/mutual-aid">Open the mutual aid dashboard</Link></section>
          <section className="evacuee-panel" aria-label="Latest official update">
            <h2>Latest official update</h2>
            {notice ? <p>{notice.title}: {notice.reason}</p> : <p>{EVACUATION_SCENARIO.title}: {EVACUATION_SCENARIO.reason} <small>(example scenario; {EVACUATION_SCENARIO.source.as_of})</small></p>}
          </section>
        </>
      )}
      <nav className="evacuee-tabs" aria-label="Dashboard sections">
        {TABS.map((t) => (
          <button key={t.id} type="button" className={t.id === tab ? "active" : ""} aria-current={t.id === tab ? "page" : undefined} onClick={() => go(t.id === tab ? null : t.id)}>{t.label}</button>
        ))}
      </nav>
    </div>
  );
}
