import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { PublishedNotice, usePublishedNotice } from "../NoticeBanner.jsx";
import { EMPTY, distanceKm } from "../province/data.js";
import {
  ASSISTANCE_CATEGORIES,
  MAP_FILTERS,
  FEED_LABELS,
  INITIAL_FILTERS,
  findHospitals,
} from "./directory.js";
import {
  requestOfficialSync,
  useConfirmedLocations,
  useHospitals,
  useOfficialFeeds,
  usePlaces,
} from "./useEmergencyData.js";
import { CommunityRegister, EventFeature } from "../province/EventWorkspace.jsx";
import Reports, { stamp } from "./Reports.jsx";
import Details, { kindLabel } from "./Details.jsx";
import OriginControl from "./OriginControl.jsx";
import Icon from "./Icon.jsx";
import EmergencyCanvas from "./EmergencyCanvas.jsx";
import {
  CurrentAidDetails,
  CurrentAidLegend,
  CurrentAidPanel,
} from "./CurrentAid.jsx";
import { CURRENT_AID } from "./currentAid.js";
import useCurrentAid from "./useCurrentAid.js";
import "./emergency.css";

class MapBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <p className="em-map-failed" role="status">
        Interactive map unavailable. Official reports and location search remain
        available.
      </p>
    ) : (
      this.props.children
    );
  }
}

function AssistancePanel({
  categories,
  setCategories,
  snapshot,
  matching,
  select,
}) {
  function toggle(key) {
    setCategories((old) =>
      old.includes(key) ? old.filter((c) => c !== key) : [...old, key],
    );
  }
  return (
    <section
      className="em-assistance-panel"
      aria-labelledby="em-assistance-title"
    >
      <h2 id="em-assistance-title">Confirmed assistance</h2>
      <div
        className="em-coverage"
        data-testid="assistance-status"
        role="status"
      >
        <span className="em-coverage-symbol">
          <Icon name="pin" size={23} />
        </span>
        <div>
          {snapshot.state === "unavailable" ? (
            <>
              <strong>Assistance coverage unavailable</strong>
              <p>
                No current verified location feed is available. Check local
                announcements for reception centres, assistance and opening
                times.
              </p>
              <a href="https://www.alberta.ca/emergency">
                Official emergency updates ↗
              </a>
            </>
          ) : (
            <>
              <strong>
                {snapshot.state === "stale"
                  ? "Previous assistance snapshot"
                  : matching.length
                    ? "Confirmed assistance locations"
                    : snapshot.features.length
                      ? "No matching assistance locations"
                      : "No verified assistance locations published"}
              </strong>
              <p>
                {snapshot.state === "stale" &&
                  "Current availability needs reconfirmation. "}
                {snapshot.source} · {matching.length} matching · Retrieved{" "}
                {stamp(snapshot.retrievedAt)}
              </p>
              <a href={snapshot.sourceUrl}>Publisher’s emergency updates ↗</a>
            </>
          )}
        </div>
      </div>
      <details className="em-assistance-filters">
        <summary>
          <span>Filter assistance</span>
          {categories.length > 0 && <small>{categories.length} selected</small>}
        </summary>
        <div role="group" aria-label="Assistance categories">
          {Object.entries(ASSISTANCE_CATEGORIES).map(([key, label]) => (
            <button
              type="button"
              key={key}
              data-assistance={key}
              aria-pressed={categories.includes(key)}
              onClick={() => toggle(key)}
            >
              <span aria-hidden="true">
                {categories.includes(key) ? "✓" : ""}
              </span>
              {label}
            </button>
          ))}
        </div>
        {snapshot.state === "unavailable" && categories.length > 0 && (
          <p role="status">
            Verification times and local availability are unknown for the
            selected categories.
          </p>
        )}
      </details>
      {matching.length > 0 && (
        <ul className="em-results" data-testid="assistance-results">
          {matching.map((f) => (
            <li key={f.id}>
              <button onClick={() => select(f, "assistance")}>
                <span className="em-list-icon">
                  <Icon name={f.properties.category} />
                </span>
                <span>
                  <strong>{f.properties.name}</strong>
                  <small>{ASSISTANCE_CATEGORIES[f.properties.category]}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function HospitalPanel({
  hospitals,
  results,
  origin,
  query,
  setQuery,
  select,
  refresh,
}) {
  return (
    <section className="em-hospital-panel" aria-labelledby="em-hospital-title">
      <div className="em-dir-head">
        <h2 id="em-hospital-title">Hospital reference</h2>
        <p>
          Statistics Canada hospital locations. Current services and capacity
          are unverified.
        </p>
        <label className="em-search">
          <Icon name="search" size={17} />
          <input
            type="search"
            data-testid="em-query"
            aria-label="Search hospital reference"
            placeholder="Hospital or community"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      <div className="em-list-count" role="status">
        {hospitals.state === "loading" ? (
          "Loading hospital reference…"
        ) : !hospitals.value ? (
          <>
            Hospital reference unavailable.{" "}
            <button className="em-back" onClick={refresh}>
              Retry
            </button>
          </>
        ) : (
          <>
            {results.length.toLocaleString()}{" "}
            {results.length === 1 ? "hospital site" : "hospital sites"}
            {origin ? " · nearest first" : ""}
          </>
        )}
        {hospitals.state === "stale" && (
          <small>
            Reference refresh failed. Showing the previous directory.
          </small>
        )}
      </div>
      <ul className="em-results" data-testid="em-results">
        {results.map(({ feature, km }) => (
          <li key={feature.id}>
            <button onClick={() => select(feature, "infrastructure")}>
              <span className="em-list-icon em-tone-medical">
                <Icon name="medical" />
              </span>
              <span>
                <strong>{feature.properties.name}</strong>
                <small>{feature.properties.community}</small>
                {km != null && (
                  <small>{km.toFixed(1)} km · straight-line</small>
                )}
              </span>
              <Icon name="more" size={14} />
            </button>
          </li>
        ))}
      </ul>
      {hospitals.value && !results.length && (
        <p className="em-empty">No hospital sites match this search.</p>
      )}
    </section>
  );
}

export default function EmergencyPage(props) {
  const feeds = useOfficialFeeds();
  return <EmergencyWorkspace {...props} feeds={feeds} />;
}

export function EmergencyWorkspace({ switcher, assistanceSnapshot = null, aidId = null, feeds, scenario }) {
  const [revision, setRevision] = useState(0);
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [categories, setCategories] = useState([]);
  const [aidCategories, setAidCategories] = useState([]);
  const [aidKind, setAidKind] = useState("all");
  const [aidRemoved, setAidRemoved] = useState(false);
  const [query, setQuery] = useState("");
  const [origin, setOrigin] = useState(null);
  const [item, setItem] = useState(null);
  const [focus, setFocus] = useState(null);
  const [mapError, setMapError] = useState("");
  const [online, setOnline] = useState(navigator.onLine);
  const mapRef = useRef(null),
    panelRef = useRef(null),
    token = useRef(0),
    linkedAid = useRef(null);
  const places = usePlaces(revision);
  const hospitalEnabled = filters.includes("infrastructure");
  const hospitals = useHospitals(hospitalEnabled, revision);
  const assistance = useConfirmedLocations(assistanceSnapshot);
  const aidEnabled = filters.includes(CURRENT_AID);
  const publishedNotice = usePublishedNotice(Boolean(scenario));
  const aid = useCurrentAid(aidEnabled, Boolean(scenario));
  const matchingAid = useMemo(() => {
    if (!aidEnabled) return EMPTY;
    const matches = aid.features.filter((f) =>
      (aidKind === "all" || aidKind === f.properties.kind) &&
      (!aidCategories.length || f.properties.aid_types.some(type => aidCategories.includes(type))));
    if (!origin) return matches;
    return matches
      .map((feature) => ({ feature, km: distanceKm(origin.coords, feature.geometry.coordinates) }))
      .sort((a, b) => a.km - b.km)
      .map(({ feature }) => feature);
  }, [aid.features, aidCategories, aidKind, aidEnabled, origin]);
  const matchingConfirmed = useMemo(
    () =>
      assistance.features.filter(
        (f) => !categories.length || categories.includes(f.properties.category),
      ),
    [assistance, categories],
  );
  const refresh = () => setRevision((n) => n + 1);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  const results = useMemo(
    () => findHospitals(hospitals.value || EMPTY, query, origin?.coords),
    [hospitals.value, query, origin],
  );
  const hospitalMarkers = useMemo(
    () => results.map((row) => row.feature),
    [results],
  );
  const hasFires = filters.includes("wildfires"),
    hasAlerts = filters.includes("alerts");
  const hazardLayers = useMemo(
    () => ({
      wildfires: hasFires ? feeds.wildfires.value?.features || EMPTY : EMPTY,
      perimeters: hasFires ? scenario?.footprint || feeds.perimeters.value?.features || EMPTY : EMPTY,
      alerts: hasAlerts ? feeds.alerts.value?.features || EMPTY : EMPTY,
      orders: hasAlerts ? feeds.orders.value?.features || EMPTY : EMPTY,
    }),
    [feeds, hasFires, hasAlerts, scenario?.footprint],
  );
  const alertShapes = useMemo(
    () => [...hazardLayers.orders, ...hazardLayers.alerts],
    [hazardLayers],
  );
  const hazardRows = useMemo(
    () =>
      Object.entries(hazardLayers).flatMap(([kind, rows]) =>
        rows.map((feature) => ({ kind, feature })),
      ),
    [hazardLayers],
  );
  const focusOn = (feature) => setFocus({ feature, token: ++token.current });
  useEffect(() => {
    const previous = linkedAid.current;
    linkedAid.current = aidId;
    if (aidId) {
      setFilters((old) => old.includes(CURRENT_AID) ? old : [...old, CURRENT_AID]);
      setAidCategories([]);
      setAidKind("all");
      setAidRemoved(false);
      setFocus(null);
      setItem({ kind: CURRENT_AID, id: aidId });
    } else if (previous) {
      setAidRemoved(false);
      setItem((old) => old?.kind === CURRENT_AID && old.id === previous ? null : old);
    }
  }, [aidId]);
  function chooseOrigin(value) {
    setOrigin(value);
    setItem(null);
    focusOn(
      value?.feature ||
        (value?.device
          ? {
              type: "Feature",
              id: "device",
              properties: { name: "My location" },
              geometry: { type: "Point", coordinates: value.coords },
            }
          : null),
    );
  }
  function select(feature, explicitKind, fromMap = false) {
    const kind =
      explicitKind ||
      (feature.properties.kind === "request" || feature.properties.kind === "offer"
        ? CURRENT_AID
        : feature.properties.designation === "confirmed-emergency"
        ? "assistance"
        : feature.properties.designation === "public-infrastructure"
          ? "infrastructure"
          : scenario?.communities.some(f => f.id === feature.id) ? "communities"
          : hazardRows.find((row) => row.feature.id === feature.id)?.kind);
    if (!kind) {
      if (feature.geometry?.type === "Point")
        chooseOrigin({
          name: feature.properties.name,
          coords: feature.geometry.coordinates,
          feature,
        });
      return;
    }
    if (FEED_LABELS[kind]) {
      const key = ["wildfires", "perimeters"].includes(kind)
        ? "wildfires"
        : "alerts";
      setFilters((old) => (old.includes(key) ? old : [...old, key]));
    }
    setItem({ kind, id: feature.id });
    if (kind === CURRENT_AID) {
      setAidRemoved(false);
      setFocus(null);
      panelRef.current?.focus({ preventScroll: true });
    } else if (feature.geometry) focusOn(feature);
    if (fromMap && window.matchMedia?.("(max-width:760px)").matches)
      panelRef.current?.scrollIntoView?.({ block: "start" });
  }
  const current =
    item &&
    (item.kind === CURRENT_AID
      ? matchingAid
      : item.kind === "communities"
      ? scenario?.communities
      : item.kind === "infrastructure"
      ? hospitalMarkers
      : item.kind === "assistance"
        ? matchingConfirmed
        : hazardLayers[item.kind]
    )?.find((f) => f.id === item.id);
  useEffect(() => {
    if (item && !current) {
      if (item.kind === CURRENT_AID && aidEnabled) {
        if (aid.state !== "ready") return;
        setAidRemoved(true);
      }
      setItem(null);
      setFocus(null);
    }
    if (item && panelRef.current) panelRef.current.scrollTop = 0;
  }, [item, current, aid.state, aidEnabled]);
  const mapFocus = useMemo(() => item?.kind !== CURRENT_AID ? focus
    : current ? { feature: current, token: focus?.token } : null, [item, current, focus]);
  function closeDetails() {
    setItem(null);
    setFocus(null);
  }
  function locateCurrent() {
    focusOn(item.kind === CURRENT_AID ? null : current);
    mapRef.current?.scrollIntoView?.({ block: "center" });
  }
  const km = origin && current?.geometry?.type === "Point"
    ? distanceKm(origin.coords, current.geometry.coordinates) : null;
  const error = useCallback((message) => setMapError(message || ""), []);
  function toggle(key) {
    setFilters((old) =>
      old.includes(key) ? old.filter((k) => k !== key) : [...old, key],
    );
    if (key === "infrastructure") {
      setQuery("");
      setItem(null);
      setFocus(null);
    }
    if (key === CURRENT_AID && item?.kind === CURRENT_AID) closeDetails();
  }
  const statuses = [
    ...new Set(
      [...hazardLayers.wildfires, ...hazardLayers.perimeters]
        .map((f) => f.properties.status)
        .filter(Boolean),
    ),
  ];
  return (
    <div className="em-page">
      <header className="em-title">
        <div>
          <h1>{scenario ? "Jasper emergency map" : "Alberta emergency map"}</h1>
        </div>
        {switcher}
      </header>
      <PublishedNotice result={publishedNotice} simulated={Boolean(scenario)} onLocate={polygon => {
        const xs = polygon.map(p => p[1]), ys = polygon.map(p => p[0]);
        setItem(null);
        focusOn({ bbox: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
      }} />
      {!online && (
        <p className="em-warning" role="status">
          {scenario ? "Offline · downloaded geography only" : "Device offline. Official reports may be out of date."}
        </p>
      )}
      {scenario ? <section className="em-reports" aria-label="Jasper incident statistics">
        <div className="em-metrics">
          {[
            ["Requests", scenario.metadata?.counts?.requests, "Exercise"],
            ["Offers", scenario.metadata?.counts?.offers, "Exercise"],
            ["Burned area", scenario.footprint[0]?.properties.areaHa?.toLocaleString("en-CA", { maximumFractionDigits: 0 }), "ha · NBAC 2024"],
            ["Host communities", scenario.event?.roleCounts?.host, "2024 record"],
          ].map(([label, value, source]) => <div className="em-metric" key={label}>
            <div><span>{label}</span><strong>{value ?? "—"}</strong><small>{source}</small></div>
          </div>)}
        </div>
        <div className="em-report-foot" aria-label="Jasper exercise notice">
          <strong>{scenario.metadata?.incident?.status || "Jasper wildfire exercise"}</strong>
          <span>Simulated assistance · historical geography</span>
        </div>
      </section> : <Reports feeds={feeds} refresh={requestOfficialSync} select={select} />}
      <div
        className="em-filters"
        role="group"
        aria-label="Emergency map layers"
      >
        {Object.entries(MAP_FILTERS).filter(([key]) => !scenario || key !== "alerts").map(([key, label]) => (
          <button
            key={key}
            data-filter={key}
            aria-pressed={filters.includes(key)}
            className={
              "em-filter em-tone-" +
              (key === "infrastructure" ? "medical" : key)
            }
            onClick={() => toggle(key)}
          >
            <Icon name={key === "infrastructure" ? "medical" : key === CURRENT_AID ? "pin" : key} size={16} />
            {scenario && key === "wildfires" ? "2024 footprint" : scenario && key === CURRENT_AID ? "Exercise assistance" : label}
          </button>
        ))}
      </div>
      <div className="em-workspace">
        <section
          className="em-map-card"
          ref={mapRef}
          aria-label="Emergency map"
        >
          <div className="em-map-heading">
            <div>
              <Icon name="map" size={20} />
              <h2>{origin?.name || (scenario ? "Jasper region" : "Alberta overview")}</h2>
            </div>
            <button
              className="em-jump"
              onClick={() => {
                panelRef.current?.focus({ preventScroll: true });
                panelRef.current?.scrollIntoView({ block: "start" });
              }}
            >
              Assistance ↓
            </button>
            <OriginControl
              places={places}
              origin={origin}
              choose={chooseOrigin}
              retry={refresh}
            />
          </div>
          <div className="em-map-wrap">
            <MapBoundary>
              <EmergencyCanvas
                noticeBoundary={online ? publishedNotice.notice?.area_polygon : null}
                communities={places.value || EMPTY}
                scenarioBounds={scenario?.bounds}
                historicalPlaces={scenario?.communities}
                resources={hospitalMarkers}
                assistance={matchingConfirmed}
                currentAid={matchingAid}
                wildfires={hazardLayers.wildfires}
                perimeters={hazardLayers.perimeters}
                alerts={alertShapes}
                location={origin?.device || null}
                focus={mapFocus}
                onSelect={(f) => select(f, null, true)}
                onError={error}
              />
            </MapBoundary>
          </div>
          {mapError && (
            <div className="em-warning" role="status">
              {mapError}
            </div>
          )}
          <div className="em-map-key" aria-label="Map legend">
            {hasFires && (
              <span className="em-tone-wildfires">
                <Icon name="wildfires" size={16} />
                {scenario ? "2024 burn footprint" : "Reported fire"}
              </span>
            )}
            {hasAlerts && !scenario && (
              <>
                <span className="em-tone-alerts">
                  <i className="em-outline warning" />
                  Alert coverage
                </span>
                <span>
                  <i className="em-outline order" />
                  Evacuation order
                </span>
              </>
            )}
            {hospitalEnabled && (
              <span className="em-tone-medical">
                <Icon name="medical" size={14} />
                Hospital site
              </span>
            )}
            {matchingConfirmed.length > 0 && (
              <span>
                <Icon name="pin" size={14} />
                Confirmed assistance
              </span>
            )}
            {scenario && <><span><b className="em-role-symbol">E</b> Evacuated in 2024</span><span><b className="em-role-symbol host">H</b> Historical host</span></>}
            <CurrentAidLegend features={matchingAid} />
            {origin?.device && (
              <span>
                Device accuracy ±{Math.round(origin.device.accuracy)} m
              </span>
            )}
            {statuses.map((status) => (
              <span key={status}>{status}</span>
            ))}
          </div>
        </section>
        <section
          className="em-directory"
          aria-label="Assistance and official reports"
          tabIndex="-1"
          ref={panelRef}
        >
          {current && item.kind === CURRENT_AID ? (
            <CurrentAidDetails
              feature={current}
              km={km}
              back={closeDetails}
              focus={locateCurrent}
              refresh={aid.refresh}
              scenarioQuery={scenario?.query}
            />
          ) : current && scenario && ["communities", "perimeters"].includes(item.kind) ? (
            <EventFeature picked={{ feature: current }} eventId={scenario.eventId} onBack={closeDetails} />
          ) : current ? (
            <Details
              item={{ feature: current, kind: item.kind }}
              feed={item.kind === "assistance" ? assistance : feeds[item.kind]}
              km={km}
              back={closeDetails}
              focus={locateCurrent}
            />
          ) : (
            <>
              {aidEnabled && (
                <CurrentAidPanel
                  feed={aid}
                  simulated={Boolean(scenario)}
                  kind={aidKind} setKind={setAidKind}
                  matches={matchingAid}
                  categories={aidCategories}
                  setCategories={setAidCategories}
                  select={(feature) => select(feature, CURRENT_AID)}
                  removed={aidRemoved}
                />
              )}
              {!scenario && hazardRows.length > 0 && (
                <details open className="em-bulletins">
                  <summary>
                    Official reports in Alberta ({hazardRows.length})
                  </summary>
                  {hazardRows.map(({ kind, feature }) => (
                    <button
                      key={kind + feature.id}
                      onClick={() => select(feature, kind)}
                    >
                      {feature.properties.name}
                      <small>{kindLabel(kind, feature.properties)}</small>
                    </button>
                  ))}
                </details>
              )}
              {hospitalEnabled && (
                <HospitalPanel
                  hospitals={hospitals}
                  results={results}
                  origin={origin}
                  query={query}
                  setQuery={setQuery}
                  select={select}
                  refresh={refresh}
                />
              )}
              {scenario && <section className="em-archive-context">
                {scenario.footprint.length > 0 ? <button type="button" className="em-back"
                  onClick={() => { setFilters(old => old.includes("wildfires") ? old : [...old, "wildfires"]); select(scenario.footprint[0], "perimeters"); }}>
                  View footprint details
                </button> : <p>Archived footprint {scenario.archiveState === "loading" ? "loading…" : "unavailable."}</p>}
                <CommunityRegister observations={scenario.observations} withheld={scenario.event?.unmappedCommunities || EMPTY}
                  select={(kind, feature) => select(feature, kind)} />
              </section>}
              {!scenario && <AssistancePanel
                categories={categories}
                setCategories={setCategories}
                snapshot={assistance}
                matching={matchingConfirmed}
                select={select}
              />}
              {!scenario && <div className="em-road-link">
                <Icon name="roads" size={17} />
                <a href="https://511.alberta.ca/">
                  Road closures and conditions · 511 Alberta ↗
                </a>
              </div>}
            </>
          )}
        </section>
      </div>
      <details className="em-sources">
        <summary>Sources, coverage &amp; licences</summary>
        {scenario ? <p>Burn footprint from Natural Resources Canada’s 2024 National Burned Area Composite. Community roles come from the archived Jasper study. Listings and availability are simulated.</p> : <p>
          Alberta Wildfire publishes reported incidents and perimeters. Alberta
          Emergency Alert provides bulletins. The Alberta Emergency Management
          Agency publishes municipal evacuation order boundaries. Open Source
          times above for each feed’s last retrieval.
        </p>}
        <p>
          Community locations and base geography come from Natural Resources
          Canada, the Government of Alberta and OpenStreetMap. The optional
          hospital reference uses Statistics Canada’s Open Database of
          Healthcare Facilities. Directory dates describe records, and local
          authorities confirm emergency assistance.
        </p>
        <div>
          <a href="/map-data/alberta/reference/manifest.json">
            Reference sources and dates
          </a>
          <a href="/map-data/alberta/manifest.json">Pack inventory</a>
          <a href="https://www.openstreetmap.org/copyright">
            OpenStreetMap · ODbL
          </a>
          <a href="https://www.alberta.ca/alberta-emergency-alert.aspx">
            Alberta Emergency Alert ↗
          </a>
        </div>
      </details>
    </div>
  );
}
