import React, { useEffect, useId, useState } from "react";
import { aidApi as api, inDemo, observeAid } from "./scenario.js";
import { categoryName, emergencyMessage, needsEmergencyGuidance, priorityLabel } from "./requests.js";
import OfferSummary from "./OfferSummary.jsx";

function AskAboutOffer({ requestId, offerId, alreadyAsked }) {
  const [state, setState] = useState("idle");
  async function ask() {
    setState("sending");
    try {
      const receipt = await api(`/requests/${requestId}/offers/${offerId}/interest/`, { method: "POST", body: {} });
      if (receipt?.request_id !== requestId || receipt?.offer_id !== offerId) throw new Error();
      setState("sent");
    } catch { setState("failed"); }
  }
  if (alreadyAsked || state === "sent") return <p role="status">Your request is visible to this provider as interested.</p>;
  return <>
    <button type="button" disabled={state === "sending"} onClick={ask}>Ask about this offer</button>
    {state === "failed" && <p role="alert">Interest could not be confirmed. Reopen the request to check availability and your access.</p>}
  </>;
}

function ConfirmReceipt({ requestId, offerId, categories, onReceipt }) {
  const [selected, setSelected] = useState([]);
  const [state, setState] = useState("idle");
  const checked = selected.filter(category => categories.includes(category));
  async function confirm(event) {
    event.preventDefault();
    if (!checked.length || state === "sending") return;
    setState("sending");
    try {
      await api(`/requests/${requestId}/fulfill/`, { method: "POST", body: { offer_id: offerId, categories: checked } });
      setSelected([]);
      setState("saved");
      onReceipt();
    } catch { setState("error"); }
  }
  return <form onSubmit={confirm}><fieldset disabled={state === "sending"}>
    <legend>Assistance received from this offer</legend>
    {categories.map(category => <label key={category}><input type="checkbox" checked={checked.includes(category)}
      onChange={event => setSelected(event.target.checked ? [...checked, category] : checked.filter(c => c !== category))} />
      {categoryName(category)}</label>)}
    <button type="submit" disabled={!checked.length}>Confirm assistance received</button>
  </fieldset>
    {state === "error" && <p role="alert">Receipt could not be confirmed. Review the available matches.</p>}
  </form>;
}

export default function MatchList({ source, kind, onDetails, onOffer, onGiveAid, onReceipt }) {
  const forward = kind === "request";
  const noun = forward ? "offers" : "requests";
  const [open, setOpen] = useState(inDemo());
  const [coverage, setCoverage] = useState(null);
  const [matches, setMatches] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const listId = useId();
  const path = `/${forward ? "requests" : "offers"}/${source.id}/matches/`;
  useEffect(() => {
    if (!open) return;
    const summary = forward && (inDemo() || Array.isArray(source.confirmed_categories));
    return observeAid(() => api(path + (summary ? "?coverage=1" : "")), data => {
      const entries = summary ? data.matches : data;
      if (!Array.isArray(entries)) throw new Error();
      setError(false);
      setCoverage(summary ? data.coverage : null);
      setMatches(entries.filter(({ entry, reasons }) =>
        entry?.is_demonstration === false && entry.status === "submitted" && Array.isArray(reasons)));
    }, () => setError(true));
  }, [path, open, attempt, source.confirmed_categories?.join(",")]);

  return <section className="ma-match-section">
    <h2><button className="ma-match-toggle" type="button" aria-expanded={open} aria-controls={listId}
      onClick={() => setOpen(!open)}>Matching {noun}<span aria-hidden="true">{open ? "−" : "+"}</span></button></h2>
    <div id={listId} hidden={!open}>
      {coverage && !error && <div className="ma-assessment">
        <strong>Potential coverage</strong>
        <p>Compatible offers: {coverage.covered.map(categoryName).join(", ") || "None yet"}</p>
        <p>Still unmatched: {coverage.unmatched.map(categoryName).join(", ") || "None"}</p>
        <small>Matches indicate potential coverage. Your household can confirm what it receives.</small>
      </div>}
      {error ? <div role="alert">Matches could not be loaded. <button type="button" className="btn-secondary"
        onClick={() => setAttempt(n => n + 1)}>Try again</button></div> :
        matches === null ? <p role="status">Checking current {noun}…</p> :
        matches.length === 0 ? <p>No available matches right now.</p> :
        <ol className="ma-matches">{matches.map(({ entry, reasons, compatible_categories }) =>
          <li key={entry.id}>
            {forward ? <OfferSummary offer={entry} /> : <>
              <strong>Request #{entry.id} · {categoryName(entry.primary_aid_type)}</strong>
              <p className={`ma-priority-label ma-${entry.priority}`}>{priorityLabel(entry)}</p>
              {needsEmergencyGuidance(entry) && <p className="ma-emergency"><strong>{emergencyMessage}</strong></p>}
              <p>{entry.description}</p>
              {source.interested_request_ids?.includes(entry.id) && <strong className="ma-interest">This household asked about your offer</strong>}
            </>}
            <p className="ma-match-reasons">{reasons.join(" · ")}</p>
            <div className="ma-card-action">
              {forward ? <>
                <button type="button" className="btn-secondary" onClick={() => onOffer(entry.id)}>View offer</button>
                {entry.aid_request == null && source.can_edit && <AskAboutOffer requestId={source.id} offerId={entry.id}
                  alreadyAsked={source.asked_offer_ids?.includes(entry.id)} />}
              </> : <>
                <button type="button" className="btn-secondary" onClick={() => onDetails(entry.id)}>View request</button>
                {source.can_edit && source.aid_request == null &&
                  <button type="button" onClick={() => onGiveAid(entry, source)}>Give Aid to this request</button>}
              </>}
            </div>
            {forward && source.can_edit && compatible_categories?.length > 0 && <ConfirmReceipt
              requestId={source.id} offerId={entry.id} categories={compatible_categories}
              onReceipt={() => { setAttempt(n => n + 1); onReceipt?.(); }} />}
          </li>
        )}</ol>}
    </div>
  </section>;
}
