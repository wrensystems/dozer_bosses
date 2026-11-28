import React, { useCallback, useMemo, useRef, useState } from "react";
import { useDocument } from "../useMapDocument.js";
import { EMPTY, ROOT, prepareFeatures } from "./data.js";
import ProvinceCanvas from "./ProvinceCanvas.jsx";
import { CurrentAidDetails, CurrentAidLegend, CurrentAidPanel } from "../emergency/CurrentAid.jsx";
import { CURRENT_AID, canLocateAid } from "../emergency/currentAid.js";

export const EVENT_OPTIONS = {
  ab_2023_spring: "Alberta spring wildfires, 2023",
  ab_2024_fortmcmurray: "Fort McMurray, 2024",
  ab_2024_jasper: "Jasper, 2024",
  ab_2025_north: "Northern Alberta, 2025",
};
const identity = (value) => value;
const parseFeatures = (value) => prepareFeatures(value);
const EVENT_LAYERS = {
  communities: true,
  archivedArea: true,
  boundary: true,
  roads: true,
  hydro: true,
};
const ROLE_LABEL = {
  evacuated: "Historically evacuated",
  host: "Historical host",
};
const BAND_LABEL = {
  inside_or_adjacent: "Inside or adjacent",
  "0-25km": "0–25 km",
  "25-100km": "25–100 km",
  "100-200km": "100–200 km",
};
export const bandLabel = (band) => BAND_LABEL[band] || band;

export function eventFeatures(places, perimeters, eventId) {
  return {
    communities: places.filter((f) =>
      f.properties.events?.some((e) => e.eventId === eventId),
    ),
    archivedArea: perimeters.filter((f) =>
      f.properties.events?.includes(eventId),
    ),
  };
}

function Assistance({ event, source }) {
  const patterns = event.assistancePatterns || EMPTY;
  const rows = (items) => (
    <ul className="historical-patterns">
      {items.map((p) => (
        <li key={p.category}>
          <span>{p.label}</span>
          <b>{p.count}</b>
        </li>
      ))}
    </ul>
  );
  return (
    <section
      className="historical-assistance"
      aria-label="Aggregated historical assistance"
      data-testid="event-assistance"
    >
      <h3>Historical assistance</h3>
      <p>
        {event.aidBearingCount != null && (
          <>
            <strong>{event.aidBearingCount}</strong> of{" "}
          </>
        )}
        <strong>{event.aidRecordCount}</strong> sampled records{" "}
        {event.aidBearingCount != null
          ? "described offers, requests, coordination or reporting about assistance."
          : "were associated with this event."}
      </p>
      {patterns.length > 0 ? (
        <>
          {rows(patterns.slice(0, 4))}
          {patterns.length > 4 && (
            <details className="historical-more-patterns">
              <summary>{patterns.length - 4} more categories</summary>
              {rows(patterns.slice(4))}
            </details>
          )}
          <small>
            Records may include several categories. Small samples describe only
            the collected material.
          </small>
        </>
      ) : (
        event.aidBearingCount != null && (
          <small>
            No assistance category is recorded for this event sample.
          </small>
        )
      )}
      <p className="historical-source">{source}</p>
    </section>
  );
}

function CommunityRegister({ observations, withheld, bandCounts, select }) {
  return (
    <section data-testid="event-communities" className="historical-register">
      <h3>Community roles and distance bands</h3>
      <p>
        Distance bands use each representative point and the mapped burns in
        this event’s source window.
      </p>
      {bandCounts && (
        <p className="historical-bands">
          <strong>Mapped points by band</strong> ·{" "}
          {Object.keys(BAND_LABEL)
            .filter((b) => bandCounts[b])
            .map((b) => bandLabel(b) + " (" + bandCounts[b] + ")")
            .join(" · ")}
        </p>
      )}
      {["evacuated", "host"].map((role) => {
        const matched = observations.filter((o) => o.observation.role === role);
        const missing = withheld.filter((o) => o.role === role);
        return (
          <details key={role}>
            <summary>
              {role === "host" ? "Historical hosts" : "Historically evacuated"}{" "}
              <span>{matched.length + missing.length}</span>
            </summary>
            <ul>
              {matched.map(({ feature, observation }) => (
                <li key={observation.researchId}>
                  <button
                    type="button"
                    onClick={() => select("communities", feature)}
                  >
                    <span>{feature.properties.name}</span>
                    <small>
                      {bandLabel(observation.distanceBand) ||
                        "Band unavailable"}
                    </small>
                  </button>
                </li>
              ))}
              {missing.map((o) => (
                <li
                  key={o.researchId || o.name}
                  className="historical-unmapped"
                >
                  <span>{o.name}</span>
                  <small>
                    {o.reason}
                    {o.distanceBand ? " · " + bandLabel(o.distanceBand) : ""}
                  </small>
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </section>
  );
}

function EventFeature({ picked, eventId, onBack }) {
  const f = picked.feature,
    p = f.properties;
  const obs = p.events?.find(
    (e) => typeof e === "object" && e.eventId === eventId,
  );
  return (
    <section
      className="historical-feature"
      aria-label="Historical feature details"
      data-testid="event-feature"
    >
      <button type="button" className="atlas-text-link" onClick={onBack}>
        ← Event overview
      </button>
      <h3>{p.name}</h3>
      {obs ? (
        <>
          <p>
            <b>{ROLE_LABEL[obs.role]}</b> · {EVENT_OPTIONS[eventId]}
          </p>
          <p>
            Published distance band to mapped burn ·{" "}
            <strong>{bandLabel(obs.distanceBand) || "Unavailable"}</strong>
          </p>
          <small>
            Measured from a representative gazetteer point. Community role and
            proximity refer to the historical study window.
          </small>
        </>
      ) : (
        <>
          <p>Archived NBAC burned area · {p.gid}</p>
          <dl>
            {p.captureDate && (
              <>
                <dt>Capture date</dt>
                <dd>{p.captureDate}</dd>
              </>
            )}
            {p.areaHa != null && (
              <>
                <dt>Source polygon area</dt>
                <dd>
                  {p.areaHa.toLocaleString("en-CA", {
                    maximumFractionDigits: 1,
                  })}{" "}
                  ha
                </dd>
              </>
            )}
          </dl>
          <small>
            Natural Resources Canada · National Burned Area Composite, 20260513.
            A window can include several fires.
          </small>
        </>
      )}
    </section>
  );
}

export default function EventWorkspace({ eventId, simulation }) {
  const panel = useRef(null);
  const [revision, setRevision] = useState(0),
    [picked, setPicked] = useState(null),
    [reset, setReset] = useState(0);
  const [baseFailed, setBaseFailed] = useState(false);
  const [aidId, setAidId] = useState(simulation?.aidId || null);
  const [categories, setCategories] = useState([]);
  const imageState = useCallback((failed) => setBaseFailed(failed), []);
  const year = Number(eventId.split("_")[1]);
  const ctx = useDocument(ROOT + "research/context.json", identity, revision);
  const places = useDocument(
    ROOT + "research/communities.geojson",
    parseFeatures,
    revision,
  );
  const perimeters = useDocument(
    ROOT + "research/perimeters-" + year + ".geojson",
    parseFeatures,
    revision,
  );
  const boundary = useDocument(
    ROOT + "base/boundary.geojson",
    parseFeatures,
    revision,
  );
  const roads = useDocument(
    ROOT + "base/roads.geojson",
    parseFeatures,
    revision,
  );
  const hydro = useDocument(
    ROOT + "base/hydro.geojson",
    parseFeatures,
    revision,
  );
  const event = ctx.value?.events?.[eventId];
  const feed = simulation?.feed;
  const perimeterId = simulation?.perimeterId;
  const perimeterLabel = simulation?.perimeterLabel;
  const features = useMemo(
    () => {
      const result = eventFeatures(places.value || EMPTY, perimeters.value || EMPTY, eventId);
      if (perimeterId) {
        result.archivedArea = result.archivedArea.filter((feature) => feature.properties.gid === perimeterId)
          .map((feature) => ({ ...feature, properties: { ...feature.properties, name: perimeterLabel } }));
      }
      return result;
    },
    [places.value, perimeters.value, eventId, perimeterId, perimeterLabel],
  );
  const matchingAid = useMemo(() => {
    const aid = feed?.features || EMPTY;
    return categories.length ? aid.filter((feature) =>
      feature.properties.aid_types.some((category) => categories.includes(category))) : aid;
  }, [feed?.features, categories]);
  const layers = useMemo(
    () => ({
      ...features,
      boundary: boundary.value || EMPTY,
      roads: (roads.value || EMPTY).filter((f) =>
        /^Highway [0-9]{1,2}$/.test(f.properties.name),
      ),
      hydro: hydro.value || EMPTY,
    }),
    [features, boundary.value, roads.value, hydro.value],
  );
  const observations = useMemo(
    () =>
      features.communities
        .map((feature) => ({
          feature,
          observation: feature.properties.events.find(
            (o) => o.eventId === eventId,
          ),
        }))
        .sort((a, b) =>
          a.feature.properties.name.localeCompare(b.feature.properties.name),
        ),
    [features.communities, eventId],
  );
  const withheld =
    event?.unmappedCommunities ||
    ctx.value?.withheldCommunityMatches?.filter((o) => o.eventId === eventId) ||
    EMPTY;
  const selected = picked?.eventId === eventId ? picked : null;
  const selectedAid = feed?.features.find((feature) => feature.id === aidId);
  const [aidWest, aidNorth] = selectedAid && canLocateAid(selectedAid) ? selectedAid.geometry.coordinates : EMPTY;
  const target = useMemo(() => {
    if (selected) return selected;
    if (aidWest !== undefined) return { kind: CURRENT_AID, feature: { bbox: [aidWest, aidNorth, aidWest, aidNorth] } };
    const bounds =
      simulation?.bounds || event?.bounds ||
      (features.communities.length
        ? [
            Math.min(...features.communities.map((f) => f.bbox[0])),
            Math.min(...features.communities.map((f) => f.bbox[1])),
            Math.max(...features.communities.map((f) => f.bbox[2])),
            Math.max(...features.communities.map((f) => f.bbox[3])),
          ]
        : null);
    return bounds ? { kind: "event", feature: { bbox: bounds }, reset } : {};
  }, [selected, aidWest, aidNorth, simulation?.bounds, event?.bounds, features.communities, reset]);
  const select = (kind, feature) => {
    if (kind === CURRENT_AID) {
      setAidId(feature.id);
      setPicked(null);
    } else {
      setAidId(null);
      setPicked({ kind, feature, eventId });
    }
    if (window.matchMedia?.("(max-width: 820px)").matches)
      panel.current?.scrollIntoView({ block: "start" });
  };
  const resetMap = () => {
    setPicked(null);
    setAidId(null);
    setReset((n) => n + 1);
  };
  const failures = [
    [ctx, "event research"],
    [places, "community locations"],
    [perimeters, "burned areas"],
    [boundary, "provincial boundary"],
    [roads, "roads"],
    [hydro, "rivers and lakes"],
  ]
    .filter(([s]) => ["unavailable", "stale"].includes(s.state))
    .map(([, name]) => name);
  const mappedCount = features.communities.length;
  return (
    <div className="historical-event-workspace">
      {failures.length > 0 && (
        <div className="map-warning" role="status">
          Historical data incomplete · {failures.join(", ")}.{" "}
          <button onClick={() => setRevision((n) => n + 1)}>Retry</button>
        </div>
      )}
      <div className="map-layout">
        <section
          className="atlas-card historical-map-card"
          aria-label="Historical event map"
        >
          <div className="map-toolbar">
            <strong>{EVENT_OPTIONS[eventId]}</strong>
            <button
              className="location-button"
              type="button"
              onClick={resetMap}
            >
              Event extent
            </button>
          </div>
          <div className="map-surface">
            <ProvinceCanvas
              layers={layers}
              enabled={EVENT_LAYERS}
              target={target}
              eventId={eventId}
              simulatedAid={feed && matchingAid}
              selectedAid={selectedAid?.id}
              onSelect={select}
              onImageState={imageState}
            />
            {baseFailed && (
              <p className="map-image-error">
                Topographic background unavailable.
              </p>
            )}
          </div>
          <div className="historical-map-key">
            {simulation && <CurrentAidLegend features={matchingAid} />}
            <span>
              <i className="history-role-evacuated" aria-hidden="true">
                E
              </i>{" "}
              Historically evacuated
            </span>
            <span>
              <i className="history-role-host" aria-hidden="true">
                H
              </i>{" "}
              Historical host
            </span>
            <span>
              <i className="historical-burn-swatch" aria-hidden="true" /> NBAC
              burned area
            </span>
          </div>
          {simulation ? (
            <p className="historical-map-caption">
              {features.archivedArea.length ? <>
                Archived burn footprint · NRCan National Burned Area Composite. {" "}
                <button type="button" className="atlas-text-link" onClick={() => select("archivedArea", features.archivedArea[0])}>
                  View footprint details
                </button>
              </> : "Archived Jasper burn footprint is loading or unavailable."}
            </p>
          ) : <p className="historical-map-caption">
            {perimeters.state === "ready"
              ? features.archivedArea.length.toLocaleString() +
                " Alberta burned-area features in the supplied event window."
              : "Burned-area coverage is loading or unavailable."}{" "}
            The window can include other fires.
            {eventId === "ab_2024_jasper" &&
              " NBAC covers federal land in Jasper National Park. Alberta’s provincial fire-start series excludes the Jasper Complex."}
          </p>}
        </section>
        <aside
          ref={panel}
          className="directory-card historical-event-panel"
          aria-label={simulation ? "Jasper demonstration and historical context" : "Historical event research"}
        >
          {feed && (selectedAid ? (
            <CurrentAidDetails feature={selectedAid} back={resetMap}
              focus={() => setReset((n) => n + 1)} refresh={feed.refresh} scenarioQuery={simulation.query} />
          ) : (
            <CurrentAidPanel simulated feed={feed} matches={matchingAid} categories={categories}
              setCategories={setCategories} select={(feature) => select(CURRENT_AID, feature)}
              removed={Boolean(aidId) && feed.state === "ready"} />
          ))}
          {selected && (
            <EventFeature
              picked={selected}
              eventId={eventId}
              onBack={resetMap}
            />
          )}
          <section
            data-testid="event-summary"
            className="historical-event-summary"
          >
            <h2>Event overview</h2>
            {event ? (
              <>
                <p className="historical-window" title={event.dateSource}>
                  <b>Study window</b> · {event.dateLabel || year}
                </p>
                {event.roleCounts && (
                  <div className="historical-role-counts">
                    <span>
                      <b>{event.roleCounts.evacuated}</b> evacuated communities
                    </span>
                    <span>
                      <b>{event.roleCounts.host}</b> host communities
                    </span>
                  </div>
                )}
                <p>
                  {places.state === "ready"
                    ? mappedCount + " mapped representative points."
                    : "Community points are loading or unavailable."}{" "}
                  {withheld.length > 0 && (
                    <>
                      {withheld.length} source{" "}
                      {withheld.length === 1 ? "record is" : "records are"}{" "}
                      listed without a map marker.
                    </>
                  )}
                </p>
                <small>
                  Roles describe this past event. Current reception centres and
                  evacuation instructions require an official announcement.
                </small>
              </>
            ) : (
              <p>
                {ctx.state === "loading"
                  ? "Loading archived event research…"
                  : "Event research is unavailable."}
              </p>
            )}
          </section>
          {(places.value || withheld.length > 0) && (
            <CommunityRegister
              observations={observations}
              bandCounts={event?.distanceBandCounts}
              withheld={withheld}
              select={select}
            />
          )}
          {event && <Assistance event={event} source={ctx.value?.aidSource} />}
          <p className="historical-source">
            Burned areas · <a href="https://cwfis.cfs.nrcan.gc.ca/downloads/nbac/">NRCan National Burned Area Composite</a>, version
            20260513. Community points · <a href="https://geonames.nrcan.gc.ca/search-place-names/search.php?lang=en">Canadian Geographical Names Database</a>.
            Community roles, proximity bands and study dates · supplied
            hackathon research.{" "}
            {event?.dateSource && <>Date source · {event.dateSource}.</>}
          </p>
        </aside>
      </div>
    </div>
  );
}
