import React, { useId } from "react";
import Icon from "./Icon.jsx";
import { aidMapHref, categoryName, emergencyMessage, locationLabel, needsEmergencyGuidance, priorityLabel, requestCategories, sourceName, timestampLabel } from "./requests.js";

export default function RequestCard({ request, onDetails, onGiveAid }) {
  const [primary, ...additional] = requestCategories(request);
  const historical = request.is_demonstration;
  const headingId = useId();
  const mapHref = aidMapHref("request", request);
  return (
    <article className="ma-card" aria-labelledby={headingId}>
      <div className="ma-card-top">
        <span className="ma-priority-label">{priorityLabel(request)}</span>
        {historical && <span className="ma-demo-label"><Icon name="archive" /> Historical demo</span>}
      </div>
      <h4 id={headingId}>{categoryName(primary)}</h4>
      {needsEmergencyGuidance(request) && <p className="ma-emergency"><strong>{emergencyMessage}</strong></p>}
      <p className="ma-description">{request.description || "No description provided."}</p>
      {additional.length > 0 && (
        <ul className="ma-categories" aria-label="Additional aid categories">
          {additional.map((code) => <li key={code}>{categoryName(code)}
            {!historical && request.classification?.inferred_aid_types?.includes(code) && " · detected"}</li>)}
        </ul>
      )}
      {request.confirmed_categories?.length > 0 && <p className="ma-receipt-summary">
        <strong>Confirmed received:</strong> {request.confirmed_categories.map(categoryName).join(", ")}<br />
        <strong>Outstanding:</strong> {request.remaining_categories.map(categoryName).join(", ") || "None"}
      </p>}
      <dl className="ma-meta">
        <div><dt><Icon name="pin" /><span className="ma-sr">Public location</span></dt><dd>{locationLabel(request.location)}</dd></div>
        <div><dt><Icon name="clock" /><span className="ma-sr">{historical ? "Source week" : "Submitted"}</span></dt>
          <dd>{historical ? timestampLabel(request) : <time dateTime={request.created_at}>{timestampLabel(request)}</time>}</dd></div>
        <div><dt className="ma-source"><Icon name={historical ? "archive" : "community"} />Source</dt><dd>{sourceName(request)}</dd></div>
      </dl>
      {(onDetails || (!historical && onGiveAid) || mapHref) && (
        <div className="ma-card-action">
          {onDetails && <button type="button" className="btn btn-secondary" onClick={() => onDetails(request.id)}>View details</button>}
          {mapHref && <a className="btn btn-secondary" href={mapHref}>View on map</a>}
          {!historical && onGiveAid && <button type="button" onClick={() => onGiveAid(request)}><Icon name="hand" />Give Aid</button>}
        </div>
      )}
    </article>
  );
}
