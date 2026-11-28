import React from "react";
import { nearby } from "./data.js";
import { LAYERS } from "./layers.js";

const SOURCE = {
  roads: "Natural Resources Canada · CanVec transport, 2019 archive",
  hydro: "Natural Resources Canada · CanVec hydrography, 2019 archive",
  districts: "Government of Alberta · Municipal Boundary Public",
  boundary: "Government of Alberta · ATS v4.1",
  history: "Alberta Wildfire · 2021–2025 fire-season records",
  archivedArea: "Canadian Forest Service · National Burned Area Composite",
  wildfires: "Alberta Wildfire",
  perimeters: "Alberta Wildfire",
  alerts: "Alberta Emergency Alert",
};

export function CommunityFacts({ feature, data, year, select }) {
  const events = feature.properties.events || [];
  const near = (key, radius) => nearby(feature, data.layers[key], radius);
  const facilities = near("healthcare", 100);
  const current = near("wildfires", 50);
  const history = near("history", 25);
  const attention = data.context?.jasperAttention;
  return (
    <>
      {data.layers.communities
        .filter(
          (f) =>
            f.id !== feature.id &&
            f.properties.name === feature.properties.name &&
            f.properties.events?.length,
        )
        .map((f) => (
          <button
            key={f.id}
            className="atlas-text-link"
            onClick={() => select("communities", f)}
          >
            View {f.properties.name} {f.properties.classification.toLowerCase()}{" "}
            research
          </button>
        ))}
      <h4>Nearby healthcare</h4>
      {facilities.slice(0, 3).map(({ feature: f, km }) => (
        <button
          className="atlas-text-link"
          key={f.id}
          onClick={() => select("healthcare", f)}
        >
          {f.properties.name} · {km.toFixed(1)} km
        </button>
      ))}
      {!facilities.length && (
        <p>
          {data.status.healthcare.state === "ready"
            ? "No directory match within 100 km."
            : "Directory unavailable or loading."}
        </p>
      )}
      <small>
        Straight-line distances to published locations. Check service and
        opening hours with the provider.
      </small>
      <h4>Wildfire context</h4>
      <p>
        {data.status.history.state === "ready"
          ? history.length +
            " archived fire starts within 25 km in the " +
            year +
            " Forest Protection Area season records."
          : "Historical location records are loading or unavailable."}
      </p>
      {data.status.wildfires && (
        <p>
          {["cached", "fresh", "stale"].includes(data.status.wildfires.state)
            ? current.length +
              " reported fire locations within 50 km in the " +
              data.status.wildfires.state +
              " provincial snapshot."
            : "Current wildfire report unavailable or loading."}
        </p>
      )}
      {current.slice(0, 3).map(({ feature: f, km }) => (
        <button
          className="atlas-text-link"
          key={f.id}
          onClick={() => select("wildfires", f)}
        >
          {f.properties.name} · {km.toFixed(0)} km
        </button>
      ))}
      {data.status.wildfires?.value && (
        <small>
          Wildfire snapshot retrieved {data.status.wildfires.value.retrieved_at}
          .
        </small>
      )}
      {!!events.length && (
        <>
          <h4>Community research</h4>
          {events.map((e) => {
            const event = data.context?.events?.[e.eventId];
            return (
              <div className="research-note" key={e.researchId}>
                <strong>
                  {event?.name || e.eventId} · {e.year}
                </strong>
                <p>
                  Research role · {e.role}
                  {e.distanceBand && (
                    <> · Published distance band to burn · {e.distanceBand}</>
                  )}
                </p>
                {event && (
                  <p>
                    {event.aidRecordCount} sampled records across the whole
                    event.
                    {event.aidBearingCount != null && (
                      <>
                        {" "}
                        {event.aidBearingCount} met the study’s aid-bearing
                        criteria.
                      </>
                    )}
                  </p>
                )}
                <small>Research ID · {e.researchId}</small>
              </div>
            );
          })}
          <small>
            Event samples include offers, requests and reporting. Distance bands
            describe past perimeters. Source · {data.context?.aidSource}
          </small>
        </>
      )}
      {events.some((e) => e.eventId === "ab_2024_jasper") && attention && (
        <details className="context-details">
          <summary>Jasper search attention</summary>
          <p>
            {attention.days} daily Alberta-wide observations ·{" "}
            {attention.window.join(" to ")}. Relative search indices describe
            attention across Alberta.
          </p>
          {attention.series.map((s) => (
            <p key={s.term}>
              {s.term} · peak {s.peak} on {s.peakDates.join(", ")}
            </p>
          ))}
          <p>
            {attention.aidTermCoverage.filter((s) => s.hasData).length} of{" "}
            {attention.aidTermCoverage.length} aid-specific search terms had
            usable signal.
          </p>
          <small>
            {attention.method} Source ·{" "}
            <a href={attention.sourceUrl}>{attention.source}</a>.
          </small>
        </details>
      )}
    </>
  );
}

export default function FeatureProfile({ item, data, year, select, back }) {
  const { kind, feature } = item;
  const p = feature.properties;
  const live = ["wildfires", "perimeters", "alerts"].includes(kind);
  const fields = [
    ["Classification", p.classification],
    ["Source classification", p.sourceClass],
    ["Municipality", p.municipality],
    ["Provider", p.provider],
    ["Official incident", p.incident_id],
    ["Official status", p.status],
    ["Fire type", p.fire_type],
    ["Reported size (ha)", p.size_ha ?? p.sizeHa],
    ["Source polygon area (ha)", p.areaHa],
    ["Fire season", p.year],
    ["Start date", p.startDate],
    ["General cause", p.cause],
    ["Size class", p.sizeClass],
    ["Capture date", p.captureDate],
    ["Agency", p.agency],
    ["NBAC ID", p.gid],
    ["Published area", p.area],
    ["Observed", p.observed_at],
    ["Status date (source local)", p.status_date_local],
    ["Updated", p.updated_at],
    ["Expires", p.expires_at],
    ["Name decision", p.nameDecisionDate],
    ["Snapshot retrieved", live ? data.status[kind].value?.retrieved_at : null],
  ].filter(([, v]) => v !== undefined && v !== null && v !== "");
  return (
    <section
      className="province-profile"
      aria-label="Feature details"
      data-testid="profile"
    >
      <button className="atlas-text-link" onClick={back}>
        ← Back to results
      </button>
      <div className="profile-meta">
        {LAYERS[kind].group}
        {live && " · " + data.status[kind].state}
      </div>
      <h3>{p.name}</h3>
      {kind === "healthcare" && (
        <p>
          Published facility location. Current capacity, opening hours and
          evacuation services require confirmation.
        </p>
      )}
      {feature.geometry?.type === "Point" && (
        <small>
          {feature.geometry.coordinates[1].toFixed(4)}° N ·{" "}
          {Math.abs(feature.geometry.coordinates[0]).toFixed(4)}° W
        </small>
      )}
      {!feature.geometry && (
        <p>Coverage is described by the publisher in text.</p>
      )}
      {p.clippedToAlberta && <p>Displayed geometry is clipped to Alberta.</p>}
      <dl>
        {fields.map(([k, v]) => (
          <React.Fragment key={k}>
            <dt>{k}</dt>
            <dd>{String(v)}</dd>
          </React.Fragment>
        ))}
      </dl>
      <p className="profile-source">
        Source ·{" "}
        {p.source || SOURCE[kind] || "Supplied hackathon community research"}
      </p>
      {p.source_url?.startsWith("https://") && (
        <a href={p.source_url}>View official record</a>
      )}
      {kind === "communities" && (
        <CommunityFacts
          feature={feature}
          data={data}
          year={year}
          select={select}
        />
      )}
    </section>
  );
}
