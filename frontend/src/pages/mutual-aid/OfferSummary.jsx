import React from "react";
import { categoryName, locationLabel, requestCategories, timestampLabel } from "./requests.js";

export const availabilityLabels = {
  available_now: "Available now",
  by_arrangement: "By arrangement",
  unavailable: "Unavailable",
};

export const providerLabels = {
  individual: "Individual",
  business: "Local business",
  organization: "Community organization",
};

export default function OfferSummary({ offer, compact = false }) {
  const capacity = offer.capacity;
  if (compact) return <div className="ma-offer-preview">
    <div className="ma-offer-kicker"><span>{providerLabels[offer.provider_type] || "Individual"}</span>
      <span className={'ma-availability ma-' + offer.availability}>{availabilityLabels[offer.availability] || "By arrangement"}</span></div>
    <h3>{offer.provider_name || categoryName(offer.primary_aid_type)}</h3>
    <p>{requestCategories(offer).map(categoryName).join(" · ")}</p>
    {offer.description && <p className="ma-offer-description">{offer.description}</p>}
    <small>{locationLabel(offer.location)}{capacity != null && ` · ${capacity} ${capacity === 1 ? "household" : "households"}`}</small>
  </div>;
  return <div className="ma-offer-summary">
    <div className="ma-provider-line">
      <span className="ma-provider-type">{providerLabels[offer.provider_type] || "Individual"}</span>
      {offer.provider_type !== "individual" && offer.provider_name && <strong>{offer.provider_name}</strong>}
    </div>
    <strong>{requestCategories(offer).map(categoryName).join(" · ")}</strong>
    {offer.description && <p>{offer.description}</p>}
    <dl className="ma-offer-facts">
      <div><dt>Availability</dt><dd>{availabilityLabels[offer.availability] || "By arrangement"}</dd></div>
      {capacity != null && <div><dt>Capacity</dt><dd>{capacity} {capacity === 1 ? "household" : "households"}</dd></div>}
      {offer.limitations && <div><dt>Limitations</dt><dd>{offer.limitations}</dd></div>}
    </dl>
    <small>{locationLabel(offer.location)} · {timestampLabel(offer)}{offer.replay_source && " · Jasper 2024 simulated replay"}</small>
  </div>;
}
