import React from "react";
import { validateValue } from "./surveyModel.js";

// Wraps an input with inline validation: a green check when valid, a message when not.
function Field({ label, type = "text", value, onChange, help, children }) {
  const msg = validateValue(type, value);
  const valid = !msg && String(value ?? "").trim() !== "";
  return (
    <>
      <label className={valid ? "valid" : ""}>
        {label}
        {help && <small> {help}</small>}
        {children || (
          <input type={type} value={value ?? ""} aria-invalid={msg ? "true" : undefined} onChange={(e) => onChange(e.target.value)} />
        )}
      </label>
      {msg && <p className="field-error" role="alert">{msg}</p>}
    </>
  );
}

const field = (data, onChange, key, label, props = {}) => (
  <Field key={key} label={label} type={props.type} value={data[key]} onChange={(v) => onChange({ ...data, [key]: v })} />
);

export function ContactStep({ data, onChange }) {
  return (
    <>
      <h2>Contact information</h2>
      {field(data, onChange, "contact_name", "Primary contact name")}
      {field(data, onChange, "phone", "Phone", { type: "tel" })}
      {field(data, onChange, "alternate_phone", "Alternate phone", { type: "tel" })}
      {field(data, onChange, "email", "Email", { type: "email" })}
    </>
  );
}

export function AddressStep({ data, onChange }) {
  return (
    <>
      <h2>Home address</h2>
      {field(data, onChange, "street_address", "Street address")}
      {field(data, onChange, "city", "City")}
      {field(data, onChange, "state", "State")}
      {field(data, onChange, "postal_code", "Postal code")}
    </>
  );
}

// Generic editable list used for members, dependents and vehicles.
export function ListStep({ title, items, onChange, blank, fields }) {
  const update = (i, key, value) =>
    onChange(items.map((it, idx) => (idx === i ? { ...it, [key]: value } : it)));
  return (
    <>
      <h2>{title}</h2>
      {items.map((item, i) => (
        <fieldset key={i}>
          {fields.map(({ key, label, type = "text", options }) => type === "checkbox" ? (
            <label key={key}>
              <input type="checkbox" checked={Boolean(item[key])} onChange={(e) => update(i, key, e.target.checked)} /> {label}
            </label>
          ) : (
            <Field key={key} label={label} type={type} value={item[key]} onChange={(v) => update(i, key, v)}>
              {options && (
                <select value={item[key] ?? ""} onChange={(e) => update(i, key, e.target.value)}>
                  {options.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              )}
            </Field>
          ))}
          <button type="button" className="btn btn-secondary" onClick={() => onChange(items.filter((_, idx) => idx !== i))}>Remove</button>
        </fieldset>
      ))}
      <button type="button" className="btn btn-secondary" onClick={() => onChange([...items, { ...blank }])}>Add</button>
    </>
  );
}

export const MEMBER_FIELDS = [
  { key: "name", label: "Name" },
  { key: "age", label: "Age", type: "number" },
  { key: "relationship", label: "Relationship" },
  { key: "phone", label: "Phone", type: "tel" },
  { key: "email", label: "Email", type: "email" },
];
export const DEPENDENT_FIELDS = [
  { key: "name", label: "Name" },
  { key: "age", label: "Age", type: "number" },
  { key: "category", label: "Category", options: ["child", "elderly", "other"] },
  { key: "location", label: "Where do they live/stay?" },
  { key: "needs", label: "Needs (mobility, medical...)" },
];
export const PET_FIELDS = [
  { key: "name", label: "Pet name" },
  { key: "species", label: "Type (dog, cat, bird...)" },
  { key: "breed", label: "Breed (optional)" },
  { key: "count", label: "How many?", type: "number" },
  { key: "special_needs", label: "Special needs / medication" },
  { key: "needs_carrier", label: "Needs a carrier or crate to travel", type: "checkbox" },
  { key: "vet_name", label: "Vet name (optional)" },
  { key: "vet_phone", label: "Vet phone", type: "tel" },
];
export const PET_BLANK = { name: "", species: "", breed: "", count: 1, special_needs: "", needs_carrier: false, vet_name: "", vet_phone: "" };
export const VEHICLE_FIELDS = [
  { key: "description", label: "Vehicle (e.g. Blue Ford F-150)" },
  { key: "license_plate", label: "License plate" },
  { key: "capacity", label: "Seats", type: "number" },
  { key: "status", label: "Status", options: ["have", "will_take"] },
];

export function SafetyPlanSectionStep({ section, number, total, data, onChange }) {
  const set = (key, value) => onChange({ ...data, [key]: value });
  return (
    <>
      <h2>Safety plan {number}/{total}: {section.title}</h2>
      <p>{section.intro}</p>
      {section.fields.map((f) =>
        f.kind === "checkbox" ? (
          <label key={f.key}>
            <input type="checkbox" checked={Boolean(data[f.key])} onChange={(e) => set(f.key, e.target.checked)} /> {f.label}
          </label>
        ) : (
          <Field key={f.key} label={f.label} help={f.help} type={f.kind === "tel" ? "tel" : "text"}
            value={data[f.key]} onChange={(v) => set(f.key, v)}>
            {f.kind === "textarea" && <textarea value={data[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} />}
          </Field>
        )
      )}
    </>
  );
}
