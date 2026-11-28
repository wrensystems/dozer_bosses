import React, { useMemo } from "react";
import {
  availabilityLabels,
  providerLabels,
} from "../../pages/mutual-aid/OfferSummary.jsx";
import { categoryName } from "../../pages/mutual-aid/requests.js";
import {
  aidKindLabel,
  aidMarkerTone,
  aidPriorityLabel,
  canLocateAid,
  REQUEST_PRIORITIES,
} from "./currentAid.js";
import Icon from "./Icon.jsx";

const feedStatus = {
  loading: "Checking current assistance…",
  offline: "Current assistance is unavailable offline.",
  unavailable: "Current assistance could not be loaded.",
};
const simulatedFeedStatus = {
  loading: "Checking simulated assistance…",
  offline: "Simulated assistance is unavailable offline.",
  unavailable: "Simulated assistance could not be loaded.",
};
const tones = {
  high: "High priority",
  medium: "Medium priority",
  low: "Low priority",
  unclassified: "Unclassified priority",
  offer: "Assistance offer",
};

function Tone({ value }) {
  return <i className={`em-aid-dot em-aid-${value}`} aria-hidden="true" />;
}

export function CurrentAidLegend({ features }) {
  const visible = new Set(features.map((f) => aidMarkerTone(f.properties)));
  return [...REQUEST_PRIORITIES, "offer"].filter((value) => visible.has(value))
    .map((value) => <span key={value}><Tone value={value} />{tones[value]}</span>);
}

export function CurrentAidPanel({ feed, matches, categories, setCategories, select, removed, simulated = false }) {
  const availableCategories = useMemo(
    () => [...new Set([
      ...categories,
      ...feed.features.flatMap((f) => f.properties.aid_types),
    ])].sort((a, b) => categoryName(a).localeCompare(categoryName(b))),
    [categories, feed.features],
  );
  const heading = simulated ? "Simulated assistance" : "Current assistance";
  const status = (simulated ? simulatedFeedStatus : feedStatus)[feed.state] ||
    (!feed.features.length
      ? `No ${simulated ? "simulated" : "current"} requests or offers with map locations.`
      : matches.length
        ? `${matches.length} ${matches.length === 1 ? "listing" : "listings"}`
        : "No listings match these categories.");
  function toggle(category) {
    setCategories((old) => old.includes(category)
      ? old.filter((code) => code !== category)
      : [...old, category]);
  }
  return (
    <section className="em-assistance-panel em-current-aid" aria-labelledby="em-current-aid-title">
      <div className="em-current-aid-heading">
        <h2 id="em-current-aid-title">{heading}</h2>
        <button
          type="button"
          className="em-back"
          onClick={feed.refresh}
          disabled={feed.state === "loading" || feed.state === "offline"}
          aria-label={`Refresh ${heading.toLowerCase()}`}
        >
          Refresh
        </button>
      </div>
      <p className="em-current-aid-note">{simulated
        ? "Exercise requests and offers · Approximate community locations"
        : "Submitted requests and offers · Unverified · Approximate locations"}</p>
      <p className="em-current-aid-status" role="status">{status}</p>
      {removed && (
        <p className="em-current-aid-status" role="status">
          This assistance listing is no longer available on the map.
        </p>
      )}
      {availableCategories.length > 0 && (
        <details className="em-assistance-filters">
          <summary>
            Filter {heading.toLowerCase()}
            {categories.length > 0 && <small>{categories.length} selected</small>}
          </summary>
          <div role="group" aria-label={`${heading} categories`}>
            {availableCategories.map((code) => (
              <button key={code} type="button" aria-pressed={categories.includes(code)} onClick={() => toggle(code)}>
                <span aria-hidden="true">{categories.includes(code) ? "✓" : ""}</span>
                {categoryName(code)}
              </button>
            ))}
          </div>
        </details>
      )}
      {matches.length > 0 && (
        <ul className="em-results">
          {matches.map((feature) => {
            const p = feature.properties;
            const priority = aidPriorityLabel(p);
            return (
              <li key={feature.id}>
                <button type="button" onClick={() => select(feature)}>
                  <span className="em-list-icon"><Tone value={aidMarkerTone(p)} /></span>
                  <span>
                    <strong>{p.provider_name || aidKindLabel(p)}</strong>
                    <small>{p.provider_name ? `${aidKindLabel(p)} · ` : ""}{providerLabels[p.provider_type]}</small>
                    <small>{p.aid_types.map(categoryName).join(" · ")}</small>
                    {p.availability && <small>{availabilityLabels[p.availability]}</small>}
                    {priority && <small>{priority}</small>}
                  </span>
                  <Icon name="more" size={14} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function CurrentAidDetails({ feature, km, back, focus, refresh, scenarioQuery }) {
  const p = feature.properties;
  const isRequest = p.kind === "request";
  const priority = aidPriorityLabel(p);
  const locatable = canLocateAid(feature);
  const boardHref = `/mutual-aid?${scenarioQuery ? `${scenarioQuery}&` : ""}aid=${feature.id}`;
  return (
    <section className="em-details" aria-label="Selected assistance details">
      <button type="button" className="em-back" onClick={back}>← Back to results</button>
      <div className="em-detail-type">
        <Tone value={aidMarkerTone(p)} />
        {p.provider_name ? aidKindLabel(p) : isRequest ? "Request" : "Offer"}
      </div>
      <h3>{p.provider_name || aidKindLabel(p)}</h3>
      <div className="em-designation">{scenarioQuery ? "Simulated submission" : "Submitted · Unverified"}</div>
      <dl>
        <dt>Submitted by</dt><dd>{providerLabels[p.provider_type]}</dd>
        <dt>Categories</dt><dd>{p.aid_types.map(categoryName).join(" · ")}</dd>
        {priority && <><dt>Priority</dt><dd>{priority}</dd></>}
        {!isRequest && <><dt>Availability</dt><dd>{availabilityLabels[p.availability]}</dd></>}
        <dt>Source</dt><dd>{scenarioQuery ? "Jasper demonstration Mutual Aid board" : "Mutual Aid board submission"}</dd>
        <dt>Location</dt>
        <dd>{!locatable ? "Approximate point is outside the map’s supported latitude."
          : `Approximate${km != null ? ` · ${km.toFixed(1)} km straight-line` : ""}`}</dd>
      </dl>
      <div className="em-detail-actions">
        {locatable && <button type="button" className="btn-secondary" onClick={focus}>Locate on map</button>}
        <a className="btn-secondary" href={boardHref}>Open on Mutual Aid</a>
        <button type="button" className="em-back" onClick={refresh} aria-label={scenarioQuery ? "Refresh simulated assistance" : "Refresh current assistance"}>Refresh</button>
      </div>
    </section>
  );
}
