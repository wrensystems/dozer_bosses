import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import NoticeBanner from "../NoticeBanner.jsx";
import { anchorPlaces, BOUNDS, searchIndex, YEARS } from "./data.js";
import { useAtlasData } from "./useAtlasData.js";
import { FEEDS, LAYERS, VIEW_TYPES } from "./layers.js";
import ProvinceCanvas from "./ProvinceCanvas.jsx";
import FeatureProfile from "./FeatureProfile.jsx";
import EventWorkspace, { EVENT_OPTIONS } from "./EventWorkspace.jsx";

function Sources() {
  return (
    <details className="map-sources">
      <summary>Sources, coverage and licences</summary>
      <p>
        Historical wildfire records and mapped community roles come from the
        supplied research. The separate Fort McMurray demonstration includes
        simulated mutual-aid requests.
      </p>
      <ul>
        <li>
          Natural Resources Canada · Canadian Geographical Names Database,
          Canada Base Map and CanVec transport and hydrography.{" "}
          <a href="https://open.canada.ca/en/open-government-licence-canada">
            Open Government Licence – Canada
          </a>
          .
        </li>
        <li>
          Indigenous Services Canada · First Nation administrative office
          locations. Government of Alberta · Métis settlement designations,
          provincial and rural municipal boundaries.{" "}
          <a href="/map-data/alberta/reference/manifest.json">
            Source records and licensing
          </a>
          .
        </li>
        <li>
          Statistics Canada · Open Database of Healthcare Facilities v2.0,
          September 24, 2026. Listings reflect contributing providers and have
          uneven provincial coverage.{" "}
          <a href="/map-data/alberta/reference/manifest.json">
            Directory metadata
          </a>
          .
        </li>
        <li>
          Supplied hackathon research · Alberta Wildfire seasons 2021–2025,
          National Burned Area Composite selections, community centroids and
          event samples. Perimeter selections cover specific event windows.{" "}
          <a href="/map-data/alberta/research/catalog.json">
            Research provenance and limitations
          </a>
          .
        </li>
        <li>
          <a href="https://www.alberta.ca/wildfire-maps-and-data">
            Alberta Wildfire
          </a>{" "}
          and{" "}
          <a href="https://www.alberta.ca/alberta-emergency-alert">
            Alberta Emergency Alert
          </a>{" "}
          · independently refreshed official feeds. Roads describe geography.{" "}
          <a href="https://511.alberta.ca/">511 Alberta travel conditions</a>.
        </li>
      </ul>
      <a href="/map-data/alberta/manifest.json">
        Versioned pack inventory and checksums
      </a>
    </details>
  );
}

function SeasonArchive() {
  const [year, setYear] = useState(2024);
  const [revision, setRevision] = useState(0);
  const [type, setType] = useState("history");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(8);
  const [item, setItem] = useState(null);
  const [coincident, setCoincident] = useState([]);
  const [target, setTarget] = useState(null);
  const [enabled, setEnabled] = useState(() =>
    Object.fromEntries(
      Object.entries(LAYERS).map(([k, v]) => [
        k,
        ["communities", "boundary", "history", "archivedArea"].includes(k),
      ]),
    ),
  );
  const [location, setLocation] = useState(null);
  const [message, setMessage] = useState("");
  const [locating, setLocating] = useState(false);
  const [baseFailed, setBaseFailed] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const onImageState = useCallback((failed) => setBaseFailed(failed), []);
  const pointsWanted =
    enabled.history || type === "history" || item?.kind === "communities";
  const data = useAtlasData(
    year,
    revision,
    pointsWanted,
    enabled.archivedArea || type === "history",
    enabled.districts || type === "geography",
  );
  const { layers, status } = data;
  const exploreRef = useRef(null);
  const sourceKinds =
    type === "geography"
      ? ["roads", "hydro", "districts"]
      : type === "history"
        ? ["history", "archivedArea"]
        : type === "wildfires"
          ? ["wildfires", "perimeters"]
          : [type];
  const directory = useMemo(() => {
    const all = sourceKinds.flatMap((kind) =>
      layers[kind].map((feature) => ({ kind, feature })),
    );
    if (type === "communities" && !query.trim()) {
      const anchors = anchorPlaces(layers.communities);
      const ids = new Set(anchors.map((f) => f.id));
      return [
        ...anchors.map((feature) => ({ kind: "communities", feature })),
        ...all.filter((x) => !ids.has(x.feature.id)),
      ];
    }
    const byFeature = new Map(all.map((x) => [x.feature, x]));
    return searchIndex(
      all.map((x) => x.feature),
      query,
    ).map((f) => byFeature.get(f));
  }, [type, query, layers]);
  const selected =
    item && layers[item.kind].find((f) => f.id === item.feature.id);
  useEffect(() => {
    if (item && FEEDS.includes(item.kind) && !selected) {
      setTarget(null);
      setItem(null);
    }
  }, [item, selected]);
  function select(kind, feature, others = []) {
    setItem({ kind, feature });
    setCoincident(others);
    setTarget({ kind, feature });
    if (!enabled[kind]) setEnabled((s) => ({ ...s, [kind]: true }));
    if (window.matchMedia?.("(max-width: 820px)").matches)
      exploreRef.current?.scrollIntoView({ block: "start" });
  }
  function changeType(t) {
    setType(t);
    setQuery("");
    setLimit(8);
    setItem(null);
    setCoincident([]);
  }
  function changeYear(y) {
    setYear(y);
    if (item && ["history", "archivedArea"].includes(item.kind)) {
      setItem(null);
      setTarget(null);
    }
  }
  function locate() {
    if (!navigator.geolocation) {
      setMessage("Device location is unavailable. Search for a community.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!alive.current) return;
        setLocating(false);
        const [[s, w], [n, e]] = BOUNDS;
        if (
          coords.latitude < s ||
          coords.latitude > n ||
          coords.longitude < w ||
          coords.longitude > e
        ) {
          setMessage("Your device is outside this map extent.");
          setLocation(null);
          return;
        }
        setLocation({
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracy: coords.accuracy,
        });
        setMessage(
          "Device location · accuracy radius " +
            Math.round(coords.accuracy) +
            " m",
        );
      },
      (err) => {
        if (!alive.current) return;
        setLocating(false);
        setLocation(null);
        setMessage(
          err.code === 1
            ? "Location permission was denied. Search for a community."
            : "Device location unavailable. Try again or search for a community.",
        );
      },
      { timeout: 12000, maximumAge: 0 },
    );
  }
  const failed = Object.entries(status)
    .filter(
      ([k, v]) =>
        !FEEDS.includes(k) && ["unavailable", "stale"].includes(v.state),
    )
    .map(([k]) => LAYERS[k]?.label || "Community research");
  const missing = sourceKinds.some((k) => status[k].state === "unavailable");
  const loading = sourceKinds.some((k) => status[k].state === "loading");
  const reload = () => setRevision((n) => n + 1);
  return (
    <>
      {failed.length > 0 && (
        <div className="map-warning" role="status">
          Reference data unavailable or stale ·{" "}
          {[...new Set(failed)].join(", ")}{" "}
          <button onClick={reload}>Retry data</button>
        </div>
      )}
      <div className="map-layout">
        <section className="atlas-card" aria-label="Alberta map and layers">
          <div className="map-toolbar">
            <div>
              <span className="map-crosshair" aria-hidden="true">
                ⌖
              </span>
              <strong>Province overview</strong>
            </div>
            <button
              className="location-button"
              disabled={locating}
              onClick={locate}
            >
              <span aria-hidden="true">◎</span>{" "}
              {locating ? "Locating…" : "Use my location"}
            </button>
          </div>
          <div className="map-surface">
            <ProvinceCanvas
              layers={layers}
              enabled={enabled}
              target={target}
              location={location}
              onSelect={select}
              onImageState={onImageState}
            />
            <button
              className="extent-button"
              title="Show Alberta"
              aria-label="Show full province"
              onClick={() => setTarget({})}
            >
              ⛶
            </button>
            {baseFailed && (
              <div className="map-image-error">
                Topographic overview unavailable.
              </div>
            )}
          </div>
          {message && (
            <p className="map-feedback" role="status">
              {message}
            </p>
          )}
          <div className="layer-panel">
            <div className="layer-heading">
              <h2>Map layers</h2>
              <label>
                Fire season{" "}
                <select
                  data-testid="year"
                  value={year}
                  onChange={(e) => changeYear(Number(e.target.value))}
                >
                  {YEARS.map((y) => (
                    <option key={y}>{y}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="province-layer-groups">
              {["Historical", "Reference"].map((g) => (
                <fieldset key={g}>
                  <legend>{g}</legend>
                  {Object.entries(LAYERS)
                    .filter(([, l]) => l.group === g)
                    .map(([k, l]) => (
                      <label key={k}>
                        <input
                          type="checkbox"
                          checked={enabled[k]}
                          aria-label={l.label}
                          onChange={() =>
                            setEnabled((s) => ({ ...s, [k]: !s[k] }))
                          }
                        />
                        <i style={{ background: l.color }} />
                        {l.label}
                      </label>
                    ))}
                </fieldset>
              ))}
            </div>
            <small>
              Regional centres appear at province scale. Zoom in for local
              communities. Numbered markers group nearby points.
            </small>
            {enabled.archivedArea && year < 2023 && (
              <p className="map-feedback">
                The supplied Alberta perimeter selections cover 2023–2025. No
                perimeter selection was supplied for {year}.
              </p>
            )}
          </div>
        </section>
        <section
          className="directory-card province-directory"
          aria-label="Explore Alberta"
          ref={exploreRef}
        >
          <div className="directory-title">
            <h2>Explore Alberta</h2>
          </div>
          <label className="community-filter">
            Directory{" "}
            <select
              data-testid="explorer-type"
              value={type}
              onChange={(e) => changeType(e.target.value)}
            >
              {Object.entries(VIEW_TYPES)
                .filter(([k]) => !FEEDS.includes(k))
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
            </select>
          </label>
          <label className="resource-search">
            <span className="sr-only">Search Alberta features</span>
            <span aria-hidden="true">⚲</span>
            <input
              data-testid="explorer-search"
              type="search"
              placeholder={"Search " + VIEW_TYPES[type].toLowerCase() + "…"}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(8);
                setItem(null);
              }}
            />
          </label>
          {selected ? (
            <>
              <FeatureProfile
                item={{ kind: item.kind, feature: selected }}
                data={data}
                year={year}
                select={select}
                back={() => {
                  setItem(null);
                  setCoincident([]);
                  setTarget(null);
                }}
              />
              {coincident.length > 1 && (
                <details>
                  <summary>Other features at this location</summary>
                  {coincident.map((f) => (
                    <button
                      className="atlas-text-link"
                      key={f.id}
                      onClick={() => select(item.kind, f)}
                    >
                      {f.properties.name}
                    </button>
                  ))}
                </details>
              )}
            </>
          ) : (
            <>
              <p className="match-count" role="status">
                {loading
                  ? "Loading records…"
                  : missing
                    ? "Directory coverage incomplete"
                    : directory.length.toLocaleString() + " results"}
              </p>
              <ul className="resource-list" data-testid="results">
                {directory.slice(0, limit).map(({ kind, feature: f }) => (
                  <li key={kind + f.id}>
                    <button onClick={() => select(kind, f)}>
                      <span
                        className={"directory-symbol symbol-" + kind}
                        aria-hidden="true"
                      >
                        {kind === "healthcare"
                          ? "+"
                          : kind === "communities"
                            ? "●"
                            : kind === "roads"
                              ? "↝"
                              : "◇"}
                      </span>
                      <span>
                        <strong>{f.properties.name}</strong>
                        <small>
                          {f.properties.classification ||
                            f.properties.status ||
                            LAYERS[kind].label}
                          {f.properties.municipality &&
                            " · " + f.properties.municipality}
                        </small>
                      </span>
                      <span className="result-arrow" aria-hidden="true">
                        ↗
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {directory.length > limit && (
                <button
                  className="atlas-text-link more-results"
                  onClick={() => setLimit((n) => n + 12)}
                >
                  Show more results
                </button>
              )}
              {!directory.length && !loading && (
                <p className="empty-results">
                  {missing
                    ? "The source is unavailable. Check the official publisher."
                    : FEEDS.includes(type)
                      ? "No matching published records in this snapshot."
                      : "No matching records in this directory."}
                </p>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}

export default function ProvincePage({ switcher }) {
  const [eventId, setEventId] = useState("ab_2024_jasper");
  return (
    <div className="atlas province">
      <header className="atlas-heading">
        <div>
          <p className="eyebrow">IAP Go! · Emergency preparedness</p>
          <h1>Preparedness &amp; history</h1>
        </div>
        {switcher}
      </header>
      <NoticeBanner />
      <p className="history-context">
        Archived wildfire observations and community research · 2021–2025. Past
        exposure does not predict current conditions.
      </p>
      <div className="historical-event-picker">
        <label htmlFor="historical-event">Explore the archive</label>
        <select
          id="historical-event"
          data-testid="historical-event"
          aria-label="Historical event or fire season archive"
          value={eventId}
          onChange={(event) => setEventId(event.target.value)}
        >
          <optgroup label="Historical wildfire events">
            {Object.entries(EVENT_OPTIONS).map(([id, label]) => (
              <option value={id} key={id}>
                {label}
              </option>
            ))}
          </optgroup>
          <option value="season-archive">
            All Alberta fire seasons and community profiles
          </option>
        </select>
      </div>
      {eventId === "season-archive" ? (
        <SeasonArchive />
      ) : (
        <EventWorkspace eventId={eventId} />
      )}
      <Sources />
      <p className="map-attribution">
        Contains information licensed under the Open Government Licences of
        Canada and Alberta. © Natural Resources Canada and Government of
        Alberta.
      </p>
    </div>
  );
}
