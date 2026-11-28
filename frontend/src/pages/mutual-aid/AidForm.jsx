import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import LocationFields from "./LocationFields.jsx";
import { categoryName, submissionCategories, submitAid } from "./requests.js";

export default function AidForm({ kind, target, onSaved, onSaving }) {
  const isRequest = kind === "request";
  const [categories, setCategories] = useState(target ? [target.primary_aid_type] : []);
  const [description, setDescription] = useState("");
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
  if (target && !choices.some(([code]) => code === target.primary_aid_type)) {
    choices.push([target.primary_aid_type, categoryName(target.primary_aid_type)]);
  }
  function toggle(code) {
    setError("");
    setCategories((selected) => {
      if (!isRequest) return [code];
      return selected.includes(code) ? selected.filter((item) => item !== code) : [...selected, code];
    });
  }
  async function submit(event) {
    event.preventDefault();
    if (pending.current || locating) return;
    setHouseholdMissing(false);
    const details = description.trim();
    if (!categories.length) {
      setError("Choose an aid category.");
      firstCategory.current?.focus();
      return;
    }
    if (categories.includes("other") && !details) {
      setError("Describe the help you mean by Other.");
      descriptionInput.current?.focus();
      return;
    }
    const body = { primary_aid_type: categories[0], description: details, ...location };
    if (isRequest) body.aid_types = categories;
    else body.aid_request = target?.id ?? null;
    pending.current = true;
    setSaving(true);
    onSaving(true);
    setError("");
    try {
      await submitAid(kind, body);
    } catch (failure) {
      if (!mounted.current) return;
      const missing = failure.status === 404 && failure.data?.detail === "Household not found.";
      setHouseholdMissing(missing);
      if (missing) setError("Your saved household could not be verified. Review your household setup before submitting again.");
      else if (failure.status === 400) {
        const messages = Object.values(failure.data || {}).flat().filter((value) => typeof value === "string");
        setError(messages.join(" ") || "Review your submission and try again.");
      } else setError("Could not confirm your submission. Check the board before trying again.");
      pending.current = false;
      setSaving(false);
      onSaving(false);
      return;
    }
    if (mounted.current) onSaved(isRequest ? "Your request was submitted for assessment." :
      target ? `Your offer was linked to request #${target.id}.` : "Your general offer was submitted.");
  }

  return (
    <form className="ma-form" onSubmit={submit}>
      {target && <div className="ma-target"><strong>For request #{target.id} · {categoryName(target.primary_aid_type)}</strong>
        {target.description && <p>{target.description}</p>}</div>}
      {!target && !isRequest && <p>This offer will be available to households browsing the board.</p>}
      <fieldset className="ma-form-fields" disabled={saving}>
        <fieldset className="ma-choice-group">
          <legend>{isRequest ? "What do you need?" : "What can you offer?"}</legend>
          <p>{isRequest ? "Choose one or more. The first category you select is the primary need." : "Choose one category for this offer."}</p>
          <div className="ma-choices">
            {choices.map(([code, label], index) => (
              <label key={code}><input ref={index === 0 ? firstCategory : undefined} name="aid-category"
                type={isRequest ? "checkbox" : "radio"} checked={categories.includes(code)} onChange={() => toggle(code)} />{label}</label>
            ))}
          </div>
        </fieldset>
        <label htmlFor="ma-description">Public description {categories.includes("other") ? "(required for Other)" : "(optional)"}</label>
        <p id="ma-description-help" className="ma-hint">Leave out names, contact details, addresses and exact coordinates.</p>
        <textarea id="ma-description" ref={descriptionInput} aria-describedby="ma-description-help" maxLength={2000} rows={3}
          value={description} onChange={(event) => setDescription(event.target.value)} />
        <LocationFields onChange={setLocation} onPendingChange={setLocating} />
      </fieldset>
      {error && <p className="error" role="alert">{error} {householdMissing && <Link to="/initalSurvey">Review household setup</Link>}</p>}
      <button type="submit" className="btn btn-primary" disabled={saving || locating}>
        {saving ? "Submitting…" : isRequest ? "Submit request" : "Submit offer"}
      </button>
    </form>
  );
}
