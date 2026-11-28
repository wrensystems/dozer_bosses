import React from "react";

const field = (data, onChange, key, label, props = {}) => (
  <label key={key}>
    {label}
    <input value={data[key] ?? ""} onChange={(e) => onChange({ ...data, [key]: e.target.value })} {...props} />
  </label>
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
          {fields.map(({ key, label, type = "text", options }) => (
            <label key={key}>
              {label}
              {options ? (
                <select value={item[key] ?? ""} onChange={(e) => update(i, key, e.target.value)}>
                  {options.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              ) : (
                <input type={type} value={item[key] ?? ""} onChange={(e) => update(i, key, e.target.value)} />
              )}
            </label>
          ))}
          <button type="button" onClick={() => onChange(items.filter((_, idx) => idx !== i))}>Remove</button>
        </fieldset>
      ))}
      <button type="button" onClick={() => onChange([...items, { ...blank }])}>Add</button>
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
          <label key={f.key}>
            {f.label}
            {f.help && <small> {f.help}</small>}
            {f.kind === "textarea" ? (
              <textarea value={data[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} />
            ) : (
              <input type={f.kind === "tel" ? "tel" : "text"} value={data[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} />
            )}
          </label>
        )
      )}
    </>
  );
}
