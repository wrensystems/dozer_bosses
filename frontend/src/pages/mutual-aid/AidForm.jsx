import React, { useEffect, useRef, useState } from "react";
import { Link } from "../../utils/scenarioRouter.jsx";
import { inDemo } from "./scenario.js";
import LocationFields from "./LocationFields.jsx";
import ProviderFields from "./ProviderFields.jsx";
import { categoryName, emergencyMessage, requestCategories, submissionCategories, submitAid } from "./requests.js";

export default function AidForm({ kind, prefill, target, sourceOffer, onSaved, onSaving }) {
  const isRequest = kind === "request";
  const providerOffer = !isRequest && target && sourceOffer?.can_edit === true ? sourceOffer : null;
  const targetCategories = target ? requestCategories(target) : [];
  const targetResource = targetCategories.find(code => code !== "other") ?? target?.primary_aid_type;
  const offeredCategories = providerOffer
    ? [...new Set([providerOffer.primary_aid_type, ...(providerOffer.aid_types ?? [])])] : [];
  const [categories, setCategories] = useState(providerOffer ? offeredCategories : targetResource ? [targetResource] : prefill || []);
  const [description, setDescription] = useState(providerOffer?.description ?? "");
  const [location, setLocation] = useState({});
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");
  const [householdMissing, setHouseholdMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const mounted = useRef(false);
  const firstCategory = useRef(null);
  const descriptionInput = useRef(null);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const choices = [...submissionCategories];
  for (const code of [...offeredCategories, ...targetCategories]) {
    if (!choices.some(([value]) => value === code)) choices.push([code, categoryName(code)]);
  }
  function toggle(code) {
    setError("");
    setCategories((selected) => {
      return selected.includes(code) ? selected.filter((item) => item !== code) : [...selected, code];
    });
  }
  async function submit(event) {
    event.preventDefault();
    if (pending.current || locating) return;
    setHouseholdMissing(false);
    const details = description.trim();
    if (!categories.length && (!isRequest || !details)) {
      setError(isRequest ? "Choose an aid category or describe what you need." : "Choose an aid category.");
      firstCategory.current?.focus();
      return;
    }
    if (categories.includes("other") && !details) {
      setError("Describe the help you mean by Other.");
      descriptionInput.current?.focus();
      return;
    }
    const body = { primary_aid_type: categories[0] ?? "other", aid_types: categories, description: details, ...location };
    if (!isRequest) {
      const fields = new FormData(event.currentTarget);
      body.aid_request = target?.id ?? null;
      if (providerOffer) body.source_offer = providerOffer.id;
      body.provider_type = fields.get("provider_type");
      body.availability = fields.get("availability");
      if (body.provider_type !== "individual") body.provider_name = fields.get("provider_name").trim();
      if (fields.get("capacity") !== "") body.capacity = Number(fields.get("capacity"));
      const limitations = fields.get("limitations").trim();
      if (limitations) body.limitations = limitations;
    }
    pending.current = true;
    setSaving(true);
    onSaving(true);
    setError("");
    let record;
    try {
      record = await submitAid(kind, body);
    } catch (failure) {
      if (!mounted.current) return;
      const missing = failure.status === 404 && failure.data?.detail === "Household not found.";
      setHouseholdMissing(missing && !inDemo());
      if (missing && inDemo()) setError("The exercise was reset. Return to the Jasper dashboard and try again.");
      else if (missing) setError("Your saved household could not be verified. Review your household setup before submitting again.");
      else if (failure.status === 400) {
        const messages = Object.values(failure.data || {}).flat().filter((value) => typeof value === "string");
        setError(messages.join(" ") || "Review your submission and try again.");
      } else setError("Could not confirm your submission. Check the board before trying again.");
      pending.current = false;
      setSaving(false);
      onSaving(false);
      return;
    }
    if (!mounted.current) return;
    if (isRequest) onSaved("Your request was submitted.", record);
    else onSaved(target ? `Your offer was linked to request #${target.id}.` : "Your general offer was submitted.");
  }

  return (
    <form className="ma-form" onSubmit={submit}>
      {prefill && <p>These categories come from your check-in. Review them and choose Submit request to publish. Household details stay private.</p>}
      {isRequest && <p>{emergencyMessage}</p>}
      {target && <div className="ma-target"><strong>For request #{target.id} · {categoryName(target.primary_aid_type)}</strong>
        {target.description && <p>{target.description}</p>}</div>}
      {!target && !isRequest && <p>This offer will be available to households browsing the board.</p>}
      <fieldset className="ma-form-fields" disabled={saving}>
        <fieldset className="ma-choice-group">
          <legend>{isRequest ? "What do you need?" : "What can you offer?"}</legend>
          <p>{isRequest ? "Choose your main need first, or describe it below. We can detect categories from your description." :
            "Choose one or more. The first category you select is the primary resource."}</p>
          <div className="ma-choices">
            {choices.map(([code, label], index) => (
              <label key={code}><input ref={index === 0 ? firstCategory : undefined} name="aid-category"
                type="checkbox" checked={categories.includes(code)} onChange={() => toggle(code)} />{label}</label>
            ))}
          </div>
        </fieldset>
        <label htmlFor="ma-description">{isRequest ? "Public description" : "Available resources"} {categories.includes("other") ? "(required for Other)" : "(optional)"}</label>
        <p id="ma-description-help" className="ma-hint">Leave out names, contact details, addresses and exact coordinates.</p>
        <textarea id="ma-description" ref={descriptionInput} aria-describedby="ma-description-help" maxLength={2000} rows={3}
          value={description} onChange={(event) => setDescription(event.target.value)} />
        {!isRequest && <ProviderFields sourceOffer={providerOffer} />}
        {inDemo() ? <label>Simulated map location
          <select defaultValue="" onChange={e => setLocation(e.target.value === "jasper" ? { latitude: 52.9, longitude: -118.1 }
            : e.target.value === "hinton" ? { latitude: 53.4, longitude: -117.6 } : {})}>
            <option value="">Unlocated</option><option value="jasper">Jasper exercise area</option><option value="hinton">Hinton exercise area</option>
          </select>
        </label> : <LocationFields onChange={setLocation} onPendingChange={setLocating} />}
      </fieldset>
      {error && <p className="error" role="alert">{error} {householdMissing && <Link to="/initalSurvey">Review household setup</Link>}</p>}
      <button type="submit" className="btn btn-primary" disabled={saving || locating}>
        {saving ? "Submitting…" : isRequest ? "Submit request" : "Submit offer"}
      </button>
    </form>
  );
}
