import React, { useEffect, useRef, useState } from "react";
import { aidApi as api, observeAid } from "./scenario.js";
import MatchList from "./MatchList.jsx";
import OfferSummary, { availabilityLabels } from "./OfferSummary.jsx";
import { aidMapHref } from "./requests.js";

export default function OfferDetails({ id, onDetails, onGiveAid, onSaving, onSaved }) {
  const [offer, setOffer] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [availability, setAvailability] = useState("");
  const editBase = useRef(undefined);
  const [capacity, setCapacity] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const path = `/offers/${id}/`;

  useEffect(() => {
    let previous = null;
    const stop = observeAid(() => api(path), record => {
      if (record?.id !== id || record.is_demonstration !== false || record.status !== "submitted") throw new Error();
      const initial = previous === null;
      setLoadError(false);
      setOffer(record);
      {
        const last = previous?.availability;
        setAvailability(value => initial || value === last ? record.availability : value);
      }
      {
        const last = previous?.capacity;
        setCapacity(value => initial || value === String(last ?? "") ? String(record.capacity ?? "") : value);
      }
      previous = record;
    }, () => setLoadError(true));
    return () => { stop(); };
  }, [path, id, attempt]);

  if (loadError) return <div role="alert">Offer details could not be loaded. <button type="button" className="btn-secondary"
    onClick={() => setAttempt(n => n + 1)}>Try again</button></div>;
  if (!offer) return <p role="status">Loading offer details…</p>;

  const changes = {};
  const nextCapacity = capacity === "" ? null : Number(capacity);
  if (availability !== offer.availability) changes.availability = availability;
  if (nextCapacity !== offer.capacity) changes.capacity = nextCapacity;
  const hasChanges = Object.keys(changes).length > 0;
  const mapHref = aidMapHref("offer", offer);

  async function update(event) {
    event.preventDefault();
    if (saving || !hasChanges) return;
    setSaving(true);
    onSaving(true);
    setSaveError(false);
    try {
      const body = "capacity" in changes ? { ...changes, expected_capacity: editBase.current } : changes;
      const updated = await api(path, { method: "PATCH", body });
      if (updated?.id !== id || Object.entries(changes).some(([field, value]) => updated[field] !== value)) throw new Error();
      onSaved("Your offer availability was updated.");
    } catch {
      editBase.current = undefined;
      setAttempt(n => n + 1);
      setSaveError(true);
    } finally {
      onSaving(false);
      setSaving(false);
    }
  }

  return <>
    <OfferSummary offer={offer} />
    {mapHref && <div className="ma-card-action"><a className="btn btn-secondary" href={mapHref}>View on map</a></div>}
    {offer.aid_request != null &&
      <button type="button" className="btn-secondary" disabled={saving} onClick={() => onDetails(offer.aid_request)}>View linked request</button>}
    {offer.can_edit && offer.interested_request_ids?.length > 0 && <section className="ma-interest">
      <strong>Households asking about this offer</strong>
      <div className="ma-card-action">{offer.interested_request_ids.map(requestId =>
        <button type="button" key={requestId} className="btn-secondary" disabled={saving}
          onClick={() => onDetails(requestId)}>Review request #{requestId}</button>)}</div>
    </section>}
    <fieldset disabled={saving} className="ma-form-fields">
      <MatchList kind="offer" source={offer} onDetails={onDetails} onGiveAid={onGiveAid} />
    </fieldset>
    {offer.can_edit && <form className="ma-form" onSubmit={update}>
      <fieldset className="ma-form-fields" disabled={saving}>
        <legend>Manage your offer</legend>
        <label>Availability
          <select value={availability} onChange={event => setAvailability(event.target.value)}>
            {Object.entries(availabilityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>Households you can help
          <input type="number" min="0" max="2147483647" step="1" value={capacity} onChange={event => {
            if (editBase.current === undefined || capacity === String(offer.capacity ?? "")) editBase.current = offer.capacity;
            setCapacity(event.target.value);
          }} />
        </label>
      </fieldset>
      <button type="submit" disabled={saving || !hasChanges}>{saving ? "Saving…" : "Save availability"}</button>
      {saveError && <p role="alert">Availability could not be confirmed. Check your offer and try again.</p>}
    </form>}
  </>;
}
