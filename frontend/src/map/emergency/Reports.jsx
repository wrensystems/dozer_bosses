import React from "react";
import Icon from "./Icon.jsx";
import { FEED_LABELS } from "./directory.js";

const fmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Edmonton",
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});
export function stamp(value) {
  if (!value) return "Unknown";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value))
    return value;
  return Number.isFinite(Date.parse(value))
    ? fmt.format(new Date(value))
    : String(value);
}
const stateText = {
  loading: "Checking",
  fresh: "Retrieved",
  expired: "Expired",
  cached: "Cached",
  stale: "Stale",
  unavailable: "Unavailable",
};
const urls = {
  wildfires: "https://www.alberta.ca/wildfire-status",
  perimeters: "https://www.alberta.ca/wildfire-status",
  alerts: "https://www.alberta.ca/alberta-emergency-alert",
  orders: "https://www.alberta.ca/emergency",
};
export default function Reports({ feeds, refresh, select }) {
  const entries = Object.values(feeds);
  const syncing = entries.filter((entry) => entry.loading).length;
  const failed = entries.filter((entry) => entry.failed).length;
  const stored = entries.some((entry) => entry.storageUnavailable);
  const offline = entries.some((entry) => entry.offline);
  const latest = entries
    .map((entry) => entry.lastSuccessfulAt)
    .filter(Boolean)
    .sort()
    .at(-1);
  const summary = offline
    ? latest
      ? "Offline · saved reports"
      : "Offline · no saved reports"
    : syncing
      ? `Checking ${syncing} of 4 sources`
      : failed
        ? `${failed} source check${failed === 1 ? "" : "s"} failed`
        : latest
          ? "Official reports synced"
          : "Official report status";
  return (
    <section className="em-reports" aria-label="Official emergency reports">
      <div className="em-metrics">
        {Object.entries(FEED_LABELS).map(([key, label]) => {
          const entry = feeds[key];
          return (
            <div
              className={
                "em-metric em-tone-" +
                (["wildfires", "perimeters"].includes(key)
                  ? "wildfires"
                  : "alerts")
              }
              key={key}
              data-feed={key}
              data-state={entry.state}
              data-last-success={entry.lastSuccessfulAt || ""}
              data-retrieved-at={entry.retrievedAt || ""}
              data-syncing={entry.loading ? "true" : "false"}
            >
              <span className="em-metric-icon">
                <Icon
                  name={
                    ["wildfires", "perimeters"].includes(key)
                      ? "wildfires"
                      : "alerts"
                  }
                  size={21}
                />
              </span>
              <div>
                <span>{label}</span>
                <strong data-testid={"report-" + key}>
                  {entry.value
                    ? entry.value.features.length.toLocaleString()
                    : "—"}
                </strong>
                <small>
                  {entry.value?.features.length === 0
                    ? (entry.state === "fresh" ? "None reported" : stateText[entry.state] + " · none reported")
                    : entry.state === "fresh" ? "Published" : stateText[entry.state]}
                </small>
              </div>
            </div>
          );
        })}
      </div>
      <div className="em-report-foot">
        <span>
          Reports may omit local hazards. Follow instructions from local
          authorities.
        </span>
        <details>
          <summary>
            <Icon name="time" size={14} />
            <span data-testid="official-sync-status" aria-live="polite">
              {summary}
            </span>
          </summary>
          <div className="em-feed-menu">
            <strong>Official source times</strong>
            <p>
              {offline
                ? "Offline. Current conditions may have changed."
                : "Online. Sources update independently."}
            </p>
            {stored && (
              <p role="status">
                Report storage is unavailable. Some updates are available only
                in this session.
              </p>
            )}
            {Object.entries(FEED_LABELS).map(([key, label]) => {
              const d = feeds[key];
              return (
                <div key={key}>
                  <strong>{label}</strong>
                  <span>
                    {stateText[d.state]}
                    {d.value
                      ? " · " + d.value.features.length + " published"
                      : ""}
                  </span>
                  <small>
                    Last successful sync {stamp(d.lastSuccessfulAt)}
                  </small>
                  <small>
                    Publisher data retrieved{" "}
                    {stamp(d.retrievedAt || d.value?.retrieved_at)}
                  </small>
                  {(d.sourceUpdatedAt || d.value?.source_updated_at) && (
                    <small>
                      Source updated{" "}
                      {stamp(d.sourceUpdatedAt || d.value.source_updated_at)}
                    </small>
                  )}
                  {d.failed && (
                    <small>
                      Latest check failed
                      {d.lastAttemptAt ? " · " + stamp(d.lastAttemptAt) : ""}.
                    </small>
                  )}
                  {d.state === "expired" && (
                    <small>
                      Expired reports have been removed from the map.
                    </small>
                  )}
                  {d.value?.features.some(
                    (f) => f.properties.offline_boundary,
                  ) && <small>Boundary geometry is available online.</small>}
                  <a href={urls[key]}>Official source ↗</a>
                </div>
              );
            })}
            <button onClick={refresh} disabled={offline || Boolean(syncing)}>
              Check again
            </button>
          </div>
        </details>
      </div>
      {["orders", "alerts"].flatMap((k) =>
        (feeds[k].value?.features || []).slice(0, 1).map((f) => (
          <button
            className="em-urgent"
            key={k + f.id}
            onClick={() => select(f, k)}
          >
            <Icon name="alerts" />
            {FEED_LABELS[k]} · {f.properties.name}
            <span>View details →</span>
          </button>
        )),
      )}
    </section>
  );
}
