import React, { useEffect, useState } from "react";
import { observeAid } from "./scenario.js";
import { aidMapHref, listCurrentOffers } from "./requests.js";
import OfferSummary, { providerLabels } from "./OfferSummary.jsx";
import Icon from "./Icon.jsx";

function available(offer) {
  return offer.aid_request == null && ["available_now", "by_arrangement"].includes(offer.availability) && offer.capacity !== 0;
}

export default function CurrentOffers({ initiallyOpen, onDetails, onOffer }) {
  const [showAll, setShowAll] = useState(initiallyOpen);
  const [type, setType] = useState("");
  const [offers, setOffers] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => observeAid(() => listCurrentOffers(), data => {
    setError(false);
    setOffers(data);
  }, () => setError(true)), [attempt]);

  const availableOffers = offers?.filter(available) ?? [];
  const filtered = (showAll ? offers ?? [] : availableOffers).filter(offer => !type || offer.provider_type === type);
  // In the compact directory, give each participating provider type a place.
  const representatives = [...new Set(filtered.map(offer => offer.provider_type))].map(
    provider => filtered.find(offer => offer.provider_type === provider));
  const visible = showAll ? filtered : [...representatives, ...filtered.filter(offer => !representatives.includes(offer))].slice(0, 3);

  return <section id="ma-offers" className="ma-offers" aria-labelledby="ma-offer-title">
    <div className="ma-offer-head"><Icon name="hand" /><h2 id="ma-offer-title">Available assistance</h2>
      {offers && !error && <span className="ma-offer-total" aria-label={availableOffers.length + " available offers"}>{availableOffers.length}</span>}
    </div>
    <div id="ma-offer-list">
      {error ? <div role="alert">Offers could not be loaded. <button type="button" className="btn btn-secondary"
        onClick={() => setAttempt(attempt + 1)}>Try again</button></div> :
        !offers ? <p>Loading offers…</p> : <>
          {offers.length > 0 && <label className="ma-provider-filter">Provider
            <select value={type} onChange={event => setType(event.target.value)}>
              <option value="">All providers</option>
              {Object.entries(providerLabels).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
            </select>
          </label>}
          {visible.length === 0 ? <p className="ma-offer-empty">{offers.length ? "No offers match this view." : "No current offers."}</p> :
            <ul>{visible.map(offer => {
              const mapHref = aidMapHref("offer", offer);
              return <li key={offer.id}>
                <OfferSummary offer={offer} compact />
                <div className="ma-offer-links">
                  <button type="button" onClick={() => onOffer(offer.id)}>View offer</button>
                  {mapHref && <a href={mapHref}>View on map</a>}
                  {showAll && offer.aid_request == null && <small>General offer</small>}
                  {offer.aid_request != null && <button type="button" onClick={() => onDetails(offer.aid_request)}>For request #{offer.aid_request}</button>}
                </div>
              </li>;
            })}</ul>}
          {offers.length > 0 && <button type="button" className="ma-directory-switch" aria-expanded={showAll}
            onClick={() => setShowAll(!showAll)}>{showAll ? "Show available offers" : "Browse all offers"} <span aria-hidden="true">{showAll ? "↑" : "→"}</span></button>}
        </>}
    </div>
  </section>;
}
