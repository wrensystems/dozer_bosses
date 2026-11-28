import React from "react";
import { ASSISTANCE_CATEGORIES, FEED_LABELS } from "./directory.js";
import { stamp } from "./Reports.jsx";
import Icon from "./Icon.jsx";

function facts(rows) {
  return (
    <dl>
      {rows
        .filter(([, v]) => v != null && v !== "")
        .map(([k, v]) => (
          <React.Fragment key={k}>
            <dt>{k}</dt>
            <dd>{String(v)}</dd>
          </React.Fragment>
        ))}
    </dl>
  );
}
function safeUrl(value) {
  if (!value) return null;
  try {
    const u = new URL(value);
    return ["https:", "http:"].includes(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
}
export function kindLabel(kind, p) {
  if (kind === "orders") return "Official evacuation order area";
  if (kind === "alerts" && p.evacuation_type)
    return "Evacuation " + p.evacuation_type + " bulletin";
  return FEED_LABELS[kind] || p.subtype || ASSISTANCE_CATEGORIES[p.category];
}
export default function Details({ item, km, feed, back, focus }) {
  const { feature, kind } = item,
    p = feature.properties;
  const official = Boolean(FEED_LABELS[kind]);
  const coords =
    feature.geometry?.type === "Point" && feature.geometry.coordinates;
  const website = safeUrl(official ? p.source_url : p.website);
  const phone = p.phone?.match(/^[+\d\s().-]{5,30}$/) ? p.phone : null;
  return (
    <section
      className="em-details"
      data-testid="em-details"
      aria-label="Selected feature details"
    >
      <button className="em-back" onClick={back}>
        ← Back to results
      </button>
      <div
        className={
          "em-detail-type em-tone-" +
          (p.category ||
            (kind === "perimeters"
              ? "wildfires"
              : kind === "orders"
                ? "alerts"
                : kind))
        }
      >
        <Icon
          name={
            p.category ||
            (["alerts", "orders"].includes(kind) ? "alerts" : "wildfires")
          }
        />
        {kindLabel(kind, p)}
      </div>
      <h3>{p.name}</h3>
      {official ? (
        <>
          <div className="em-designation">Official report · {feed?.state}</div>
          {p.offline_boundary && (
            <p>
              This report’s boundary is available online. Consult the issuing
              authority for its extent.
            </p>
          )}
          {kind === "alerts" && !p.offline_boundary && (
            <p>
              {feature.geometry
                ? "Shading shows the publisher’s bulletin coverage. Consult the official bulletin for the affected area."
                : "The publisher provided no mappable boundary. Read the official bulletin for the affected area."}
            </p>
          )}
          {!!p.unmapped_areas && (
            <p>Additional published areas are described without a boundary.</p>
          )}
          {facts([
            ["Incident", p.incident_id],
            ["Reported status", p.status],
            ["Reported size", p.size_ha == null ? null : p.size_ha + " ha"],
            ["Reported area", p.area],
            ["Hazard", p.hazard_type],
            [
              "Location",
              (coords &&
                coords[1].toFixed(4) + "°, " + coords[0].toFixed(4) + "°") ||
                null,
            ],
            [p.observation_type || "Observed", stamp(p.observed_at)],
            ["Source status date", p.status_date_local],
            ["Source updated", p.updated_at && stamp(p.updated_at)],
            ["Publisher data retrieved", stamp(feed?.value?.retrieved_at)],
            ["Last successful sync", stamp(feed?.lastSuccessfulAt)],
            ["Expires", p.expires_at && stamp(p.expires_at)],
            ["Issuer", p.issuer],
            ["Source", feed?.value?.source],
          ])}
        </>
      ) : (
        <>
          {kind === "assistance" ? (
            <>
              <div className="em-designation confirmed">
                Confirmed emergency assistance
              </div>
              {feed?.state === "stale" && (
                <p>
                  Previous snapshot. Check the issuer for current availability.
                </p>
              )}
            </>
          ) : (
            <>
              <div className="em-designation">Public infrastructure</div>
              <p>
                This hospital location comes from a reference directory. Current
                services, hours and intake require confirmation.
              </p>
            </>
          )}
          {facts([
            ["Community", p.community],
            ["Address", p.address],
            [
              "Distance",
              km != null ? km.toFixed(1) + " km · straight-line" : null,
            ],
            ["Documented services", p.services?.join(" · ")],
            ["Accessibility", p.accessibility],
            ["Availability", p.availability || "Unknown"],
            ["Source", p.source],
            [
              "Fields supplied by OpenStreetMap",
              p.osmSupplementedFields?.join(", "),
            ],
            ["Source observation", stamp(p.observedAt)],
            [
              "Directory record updated",
              p.sourceUpdatedAt && stamp(p.sourceUpdatedAt),
            ],
            ["Availability last verified", stamp(p.verifiedAt)],
            ["Expires", p.expiresAt && stamp(p.expiresAt)],
          ])}
        </>
      )}
      <div className="em-detail-actions">
        {feature.geometry && (
          <button onClick={focus}>
            <Icon name="map" size={16} /> View on map
          </button>
        )}
        {phone && (
          <a href={"tel:" + phone.replace(/[^+\d]/g, "")}>Call {phone}</a>
        )}
        {!official && safeUrl(p.sourceUrl) && (
          <a href={safeUrl(p.sourceUrl)} target="_blank" rel="noreferrer">
            Source record ↗
          </a>
        )}
        {website && (
          <a href={website} target="_blank" rel="noreferrer">
            {official ? "Official record" : "Listed website"} ↗
          </a>
        )}
        {!official && coords && (
          <a
            href={
              "https://www.google.com/maps/dir/?api=1&destination=" +
              encodeURIComponent(coords[1] + "," + coords[0])
            }
            target="_blank"
            rel="noreferrer"
          >
            External navigation ↗
          </a>
        )}
      </div>
      {!official && coords && (
        <small>
          External directions do not verify evacuation routes or road
          conditions.
        </small>
      )}
    </section>
  );
}
