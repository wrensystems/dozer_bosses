import React, { useEffect, useRef, useState } from "react";
import { aidApi as api, inDemo, observeAid, ensureAidHousehold } from "./scenario.js";
import Icon from "./Icon.jsx";
import RequestCard from "./RequestCard.jsx";
import MatchList from "./MatchList.jsx";

const priorities = ["high", "medium", "low", "unclassified"];

function matchesSelection(record, id, historical) {
  return record?.id === Number(id)
    && record.is_demonstration === historical
    && (historical ? record.status === "historical_demonstration" : ["submitted", "resolved"].includes(record.status))
    && typeof record.description === "string"
    && typeof record.primary_aid_type === "string"
    && Array.isArray(record.aid_types)
    && record.aid_types.every(code => typeof code === "string")
    && priorities.includes(record.priority);
}

function RequestPanelContent({ id, historical, onGiveAid, onOffer, onSaved, onSaving }) {
  const [record, setRecord] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState("");
  const mounted = useRef(false);
  const path = `/requests/${id}/`;

  useEffect(() => {
    let previous = null;
    mounted.current = true;
    const stop = observeAid(() => api(path), record => {
      if (!matchesSelection(record, id, historical)) throw new Error();
      const initial = previous === null;
      setLoadError(false);
      setRecord(record);
      {
        const last = previous?.description;
        setDescription(value => initial || value === last ? record.description : value);
      }
      {
        const last = previous?.priority;
        setPriority(value => initial || value === last ? record.priority : value);
      }
      previous = record;
    }, () => setLoadError(true));
    return () => { mounted.current = false; stop(); };
  }, [path, id, historical, attempt]);

  async function save(event, field, value) {
    event.preventDefault();
    if (saving) return;
    if (field === "description" && !value && record.aid_types.includes("other")) {
      setSaveError("Describe the help you mean by Other.");
      return;
    }
    setSaving(field);
    onSaving?.(true);
    setSaveError("");
    try {
      if (inDemo() && field === "priority") await ensureAidHousehold();
      const updated = await api(path, { method: "PATCH", body: { [field]: value } });
      if (!mounted.current) return;
      if (!matchesSelection(updated, id, historical) || updated[field] !== value
          || (field === "priority" && updated.priority_source !== "staff")) {
        setSaveError("The server could not confirm the change. Reopen this request to check its details.");
        return;
      }
      onSaved(`Request ${field} updated.`, updated);
    } catch (error) {
      if (!mounted.current) return;
      if ([401, 403, 404].includes(error.status)) {
        setRecord(null);
        setLoadError(true);
      } else if (error.status === 400 && field === "description") {
        setSaveError("Check the public description. Leave out contact details, addresses and exact coordinates.");
      } else {
        setSaveError("The update could not be confirmed. Check your connection and try again.");
      }
    } finally {
      if (mounted.current) {
        setSaving("");
        onSaving?.(false);
      }
    }
  }

  async function resolve() {
    if (saving || !window.confirm("Confirm this request is complete and remove it from active assistance?")) return;
    setSaving("resolution");
    onSaving?.(true);
    try {
      const updated = await api(path + "resolve/", { method: "POST", body: {} });
      if (updated.status !== "resolved") throw new Error();
      onSaved("Your request is resolved.", updated);
    } catch {
      setSaveError("Resolution could not be confirmed. Check the request and try again.");
    } finally {
      setSaving("");
      onSaving?.(false);
    }
  }

  if (loadError) return (
    <div className="ma-feedback" role="alert">
      <p>Request details are unavailable. Reload to check this request and your access.</p>
      <button type="button" className="btn-secondary" onClick={() => {
        setLoadError(false);
        setAttempt(n => n + 1);
      }}>Try again</button>
    </div>
  );
  if (!record) return <p role="status">Loading request details…</p>;
  if (record.status === "resolved") return <p role="status">This request has been resolved by its household.</p>;
  const samePriority = priority === record.priority;

  return (
    <div className={`ma-detail ma-${record.priority}`}>
      <RequestCard request={record} />
      <dl className="ma-meta">
        <div><dt>Status</dt><dd>{historical ? "Historical demonstration" : "Submitted"}</dd></div>
      </dl>
      {!historical && record.classification?.suggested_priority && <aside className="ma-assessment">
        <strong>Automatic assessment · {record.classification.suggested_priority}</strong>
        <p>{record.classification.priority_explanation}</p>
      </aside>}
      {!historical && <fieldset className="ma-form-fields" disabled={Boolean(saving)}>
        <MatchList kind="request" source={record} onOffer={onOffer} onReceipt={() => setAttempt(n => n + 1)} />
      </fieldset>}
      {!historical && onGiveAid && <div className="ma-card-action">
        <button type="button" disabled={Boolean(saving)} onClick={() => onGiveAid(record)}><Icon name="hand" />Give Aid</button>
      </div>}
      {!historical && record.can_edit === true && (
        <form className="ma-form" onSubmit={event => save(event, "description", description.trim())}>
          <label>Public description
            <textarea value={description} maxLength={2000} disabled={Boolean(saving)}
              aria-describedby="ma-detail-description-hint" onChange={event => setDescription(event.target.value)} />
          </label>
          <p id="ma-detail-description-hint">Leave out contact details, addresses and exact locations.</p>
          <button type="submit" className="btn-secondary" disabled={Boolean(saving) || description.trim() === record.description}>
            {saving === "description" ? "Saving description…" : "Save description"}
          </button>
        </form>
      )}
      {!historical && record.can_set_priority === true && (
        <form className="ma-form" onSubmit={event => save(event, "priority", priority)}>
          <label>Priority
            <select value={priority} disabled={Boolean(saving)} onChange={event => setPriority(event.target.value)}>
              {priorities.map(value => <option key={value} value={value}>{value.charAt(0).toUpperCase() + value.slice(1)}</option>)}
            </select>
          </label>
          <button type="submit" className="btn-secondary" disabled={Boolean(saving) || (samePriority && record.priority_source === "staff")}>
            {saving === "priority" ? "Saving priority…" : samePriority && record.priority_source !== "staff" ? "Confirm priority" : "Save priority"}
          </button>
        </form>
      )}
      {record.can_edit && !historical && <button className="btn-secondary" type="button" onClick={resolve} disabled={Boolean(saving)}>Resolve completed request</button>}
      {saveError && <p className="error" role="alert">{saveError}</p>}
    </div>
  );
}

export default function RequestDetails(props) {
  return <RequestPanelContent key={`${props.id}-${props.historical}`} {...props} />;
}
