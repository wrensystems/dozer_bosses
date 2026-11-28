import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import Icon from "./Icon.jsx";
import RequestBoard from "./RequestBoard.jsx";
import AidForm from "./AidForm.jsx";
import CurrentOffers from "./CurrentOffers.jsx";
import RequestDetails from "./RequestDetails.jsx";
import OfferDetails from "./OfferDetails.jsx";
import { emergencyMessage, needsEmergencyGuidance, priorityLabel } from "./requests.js";
import "./dashboard.css";

export default function MutualAidDashboard() {
  const [historical, setHistorical] = useState(false);
  const [panel, setPanel] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [revision, setRevision] = useState(0);
  const [showOffers, setShowOffers] = useState(false);
  const [saving, setSaving] = useState(false);
  const opener = useRef(null);
  const title = useRef(null);
  const result = useRef(null);
  useEffect(() => {
    const previous = document.title;
    document.title = "Mutual aid dashboard | IAPGo";
    return () => { document.title = previous; };
  }, []);
  useEffect(() => {
    if (panel) title.current?.focus();
    else if (confirmation) result.current?.focus();
    else opener.current?.focus();
  }, [panel, confirmation]);

  function openPanel(next) {
    if (!panel) opener.current = document.activeElement;
    setConfirmation(null);
    setPanel(next);
  }
  const openDetails = (id) => openPanel({ kind: "details", id });
  const openOffer = (id) => openPanel({ kind: "offerDetails", id });
  const giveAid = (target, sourceOffer) => {
    if (!historical && target.status === "submitted" && !target.is_demonstration) openPanel({ kind: "offer", target, sourceOffer });
  };
  function saved(message, request) {
    setSaving(false);
    setShowOffers(panel.kind === "offer" || panel.kind === "offerDetails");
    setRevision((previous) => previous + 1);
    setHistorical(false);
    setConfirmation({ message, request });
    setPanel(null);
  }
  function switchMode(value) {
    setConfirmation(null);
    setShowOffers(false);
    setHistorical(value);
  }

  const emergency = needsEmergencyGuidance(confirmation?.request);
  return (
    <div className="ma-dashboard">
      <nav className="ma-crumb" aria-label="Breadcrumb"><Link to="/welcomeScreen">Home</Link><span aria-hidden="true">/</span><span aria-current="page">Mutual aid</span></nav>
      {panel && <section className="ma-panel">
        <button type="button" className="ma-back" disabled={saving} onClick={() => setPanel(null)}>← Back to dashboard</button>
        <h1 ref={title} tabIndex={-1}>{panel.kind === "request" ? "Make a Request" :
          panel.kind === "details" ? "Request details" : panel.kind === "offerDetails" ? "Offer details" : panel.target ? "Give Aid" : "Offer Aid"}</h1>
        {panel.kind === "details" ? <RequestDetails id={panel.id} historical={historical} onGiveAid={giveAid} onOffer={openOffer} onSaved={saved} onSaving={setSaving} /> :
          panel.kind === "offerDetails" ? <OfferDetails key={panel.id} id={panel.id} onDetails={openDetails} onGiveAid={giveAid} onSaved={saved} onSaving={setSaving} /> :
          <AidForm key={panel.kind} kind={panel.kind} target={panel.target} sourceOffer={panel.sourceOffer} onSaved={saved} onSaving={setSaving} />}
      </section>}
      <div hidden={Boolean(panel)}>
        <header className="ma-hero">
          <div className="ma-hero-copy">
            <h1>Mutual aid dashboard</h1>
            <p>Find help or share resources with households affected by a wildfire.</p>
            {!historical && <div className="ma-request-action">
              <button type="button" onClick={() => openPanel({ kind: "request" })}><Icon name="plus" />Make a Request</button>
              <button type="button" className="btn btn-secondary" onClick={() => openPanel({ kind: "offer" })}><Icon name="hand" />Offer Aid</button>
            </div>}
          </div>
        </header>
        <section className="ma-workspace" aria-labelledby="ma-board-title">
          <div className="ma-board-bar">
            <h2 id="ma-board-title">Request board</h2>
            <div className="ma-modes" role="group" aria-label="Request data">
              <button type="button" aria-pressed={!historical} onClick={() => switchMode(false)}><Icon name="board" />Current requests</button>
              <button type="button" aria-pressed={historical} onClick={() => switchMode(true)}><Icon name="archive" />Historical demo</button>
            </div>
          </div>
          {historical && <div className="ma-archive-note" role="note">
            <Icon name="archive" />
            <div><strong>Historical demonstration</strong><p>These read-only requests describe past wildfires. Priorities reflect conditions at the time.</p></div>
          </div>}
          {confirmation && <div role={emergency ? "alert" : "status"} ref={result} tabIndex={-1}
            className={emergency ? "ma-emergency" : "ma-confirmation"}>
            {emergency && <strong>{emergencyMessage}</strong>}
            <p>{confirmation.message}{showOffers && <> <a href="#ma-offers">View offers</a></>}</p>
            {confirmation.request?.priority && <p>{priorityLabel(confirmation.request)}</p>}
          </div>}
          <RequestBoard key={`${historical}-${revision}`} historical={historical} onDetails={openDetails} onGiveAid={giveAid} />
        </section>
        {!historical && <CurrentOffers key={revision} initiallyOpen={showOffers} onDetails={openDetails} onOffer={openOffer} />}
      </div>
    </div>
  );
}
