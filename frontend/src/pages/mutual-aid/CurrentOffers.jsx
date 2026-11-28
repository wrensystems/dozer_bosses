import React, { useEffect, useState } from "react";
import { categoryName, listCurrentOffers, locationLabel, timestampLabel } from "./requests.js";

export default function CurrentOffers({ initiallyOpen, onDetails }) {
  const [open, setOpen] = useState(initiallyOpen);
  const [offers, setOffers] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setError(false);
    setOffers(null);
    listCurrentOffers().then((rows) => {
      if (active) setOffers(rows);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [open, attempt]);
  return <section id="ma-offers" className="ma-offers" aria-labelledby="ma-offer-title">
    <h2 id="ma-offer-title"><button type="button" aria-expanded={open} aria-controls="ma-offer-list"
      onClick={() => setOpen(!open)}>Current offers <span aria-hidden="true">{open ? "−" : "+"}</span></button></h2>
    <div id="ma-offer-list" hidden={!open}>
      {error ? <div role="alert">Offers could not be loaded. <button type="button" className="btn btn-secondary"
        onClick={() => setAttempt(attempt + 1)}>Try again</button></div> :
        !offers ? <p role="status">Loading offers…</p> :
        !offers.length ? <p>No current offers.</p> :
        <ul>{offers.map((offer) => <li key={offer.id}>
          <strong>{categoryName(offer.primary_aid_type)}</strong>
          {offer.aid_request ? <button type="button" className="ma-link" onClick={() => onDetails(offer.aid_request)}>For request #{offer.aid_request}</button> : <span>General offer</span>}
          {offer.description && <p>{offer.description}</p>}
          <small>{locationLabel(offer.location)} · {timestampLabel(offer)}</small>
        </li>)}</ul>}
    </div>
  </section>;
}
