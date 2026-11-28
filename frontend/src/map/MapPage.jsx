import React, { useEffect, useRef, useState } from "react";
import { layerIds, loadRegion, searchResources } from "./data.js";
import MapCanvas, { symbols } from "./MapCanvas.jsx";
import NoticeBanner from "./NoticeBanner.jsx";

function Source({ source }) {
  return <>{source.url ? <a href={source.url}>{source.name}</a> : source.name}
    {source.licenseUrl && <> · <a href={source.licenseUrl}>{source.license}</a></>}</>;
}

function FeatureDetails({ item, region, onClose }) {
  const { feature, key } = item;
  const p = feature.properties;
  const layer = region.manifest.layers[key];
  return <section className="feature-details" aria-label="Feature details" aria-live="polite">
    <button className="close-detail" onClick={onClose} aria-label="Close feature details">×</button>
    <small>{layer.label} · {p.simulated ? "Simulated" : layer.kind}</small>
    <h3>{p.name}</h3>
    {p.description && <p>{p.description}</p>}
    {key === "aid" && <p>Approximate area within {p.approximationRadiusM.toLocaleString()} m of the marker. {p.status === "open" ? "Open" : p.status} in the published snapshot.</p>}
    {!feature.geometry && <p>Map location unavailable.</p>}
    {p.observedAt && <p>Captured {p.observedAt}</p>}
    {p.updatedAt && <p>Updated {p.updatedAt.slice(0, 10)}</p>}
    <small>Source · <Source source={layer.source} /></small>
  </section>;
}

function RegionView({ region, reload }) {
  const { layers, manifest, errors } = region;
  const [enabled, setEnabled] = useState(() => Object.fromEntries(layerIds.map(id => [id, true])));
  const [query, setQuery] = useState("");
  const [community, setCommunity] = useState("");
  const [selected, setSelected] = useState(null);
  const [target, setTarget] = useState(null);
  const [location, setLocation] = useState(null);
  const [geoMessage, setGeoMessage] = useState("");
  const [locating, setLocating] = useState(false);
  const surface = useRef(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const matches = searchResources(layers.resources.features, query, community);

  function select(key, feature) {
    const item = { key, feature };
    setSelected(item);
    setTarget(item);
    if (!enabled[key]) setEnabled(old => ({ ...old, [key]: true }));
  }
  function showFromDirectory(key, feature) {
    select(key, feature);
    if (window.matchMedia?.("(max-width: 820px)").matches) surface.current?.scrollIntoView({ block: "center" });
  }
  function resetMap() { setSelected(null); setTarget({}); }
  function selectCommunity(id) {
    setCommunity(id);
    const feature = layers.communities.features.find(f => f.id === id);
    if (feature) select("communities", feature);
    else resetMap();
  }
  function toggle(key) {
    if (selected?.key === key) { setSelected(null); setTarget(null); }
    setEnabled(old => ({ ...old, [key]: !old[key] }));
  }
  function locate() {
    if (!navigator.geolocation) { setGeoMessage("Device location is unavailable. Choose a community instead."); return; }
    setLocating(true);
    setGeoMessage("Waiting for device location…");
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (!alive.current) return;
      setLocating(false);
      const [[south, west], [north, east]] = manifest.basemap.bounds;
      if (coords.latitude < south || coords.latitude > north || coords.longitude < west || coords.longitude > east) {
        setGeoMessage("Your device is outside this demonstration region. Choose a community to explore."); setLocation(null); return;
      }
      setSelected(null); setTarget(null);
      setLocation({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy });
      setGeoMessage(`Device location · accuracy radius ${Math.round(coords.accuracy).toLocaleString()} m`);
    }, err => {
      if (!alive.current) return;
      setLocating(false); setLocation(null);
      setGeoMessage(err.code === 1 ? "Location permission was denied. Choose a community instead." : "Could not obtain a location. Try again or choose a community.");
    }, { timeout: 12000, maximumAge: 0 });
  }

  return <>
    {errors.length > 0 && <div className="map-warning" role="alert">Unavailable layers · {errors.map(id => manifest.layers[id].label).join(", ")} <button className="btn-secondary" onClick={reload}>Retry data</button></div>}
    <div className="map-layout">
      <section className="atlas-card" aria-label="Regional map and layers">
        <div className="map-toolbar">
          <div><span className="map-crosshair" aria-hidden="true">⌖</span><strong>{manifest.name}</strong></div>
          <button className="location-button" disabled={locating} onClick={locate}><span aria-hidden="true">◎</span> {locating ? "Locating…" : "Use my location"}</button>
        </div>
        <div className="map-surface" ref={surface}>
          <MapCanvas region={region} enabled={enabled} target={target} location={location} onSelect={select} />
          <button className="extent-button" aria-label="Show full region" title="Show full region" onClick={resetMap}>⛶</button>
          {selected && <FeatureDetails item={selected} region={region} onClose={() => { setSelected(null); setTarget(null); }} />}
        </div>
        {geoMessage && <div className="map-feedback" role="status">{geoMessage}</div>}
        <div className="layer-panel">
          <h2>Map layers</h2>
          <div className="layer-options">{layerIds.map(id => <label key={id} className="layer-option">
            <input type="checkbox" checked={enabled[id]} disabled={errors.includes(id)} onChange={() => toggle(id)} />
            <span className={"legend-icon " + id} aria-hidden="true">{symbols[id]}</span>
            <span>{manifest.layers[id].label}<small>{id === "aid" ? "Approximate · " : ""}{manifest.layers[id].kind}</small></span>
          </label>)}</div>
          <details className="feature-index"><summary>Browse map features</summary>
            {layerIds.filter(id => enabled[id]).map(id => <div key={id}><strong>{manifest.layers[id].label}</strong>
              {layers[id].features.map(f => <button key={f.id} onClick={() => select(id, f)}>{f.properties.name}</button>)}</div>)}
          </details>
        </div>
      </section>

      <section className="directory-card" aria-label="Resource directory">
        <div className="directory-title"><h2>Resource directory</h2><span className="demo-tag">{manifest.layers.resources.kind}</span></div>
        <label className="community-filter">Community
          <select value={community} onChange={e => selectCommunity(e.target.value)}>
            <option value="">All communities</option>
            {layers.communities.features.map(f => <option key={f.id} value={f.id}>{f.properties.name}</option>)}
          </select>
        </label>
        <label className="resource-search"><span className="sr-only">Search emergency resources</span><span aria-hidden="true">⚲</span>
          <input type="search" placeholder="Search resources…" value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        {errors.includes("resources") ? <p role="alert">Resource data is unavailable.</p> : <>
          <p className="match-count" role="status">{matches.length} {matches.length === 1 ? "resource" : "resources"}</p>
          <ul className="resource-list">{matches.map(f => <li key={f.id}>
            <button aria-pressed={selected?.key === "resources" && selected.feature.id === f.id} onClick={() => showFromDirectory("resources", f)}>
              <span className="resource-icon" aria-hidden="true">{symbols.resources}</span>
              <span><strong>{f.properties.name}</strong><small>{f.properties.communityName} · {f.properties.category}</small></span>
              <span className="result-arrow" aria-hidden="true">↗</span>
            </button>
          </li>)}</ul>
          {!matches.length && <p className="empty-results">No resources match this search. Try another name, category, or community.</p>}
        </>}
      </section>
    </div>
    <details className="map-sources"><summary>Sources and coverage</summary>
      <p>{manifest.coverage} Snapshot retrieved {manifest.retrievedAt}.</p>
      <p><strong>Basemap</strong> · <Source source={manifest.basemap.source} /></p>
      {layerIds.map(id => <p key={id}><strong>{manifest.layers[id].label}</strong> · <Source source={manifest.layers[id].source} />{manifest.layers[id].scenarioTime && <> · Scenario time {manifest.layers[id].scenarioTime}</>}</p>)}
    </details>
    <p className="map-attribution">{manifest.attribution}</p>
  </>;
}

export default function MapPage({ switcher }) {
  const [region, setRegion] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError(false); setRegion(null);
    loadRegion({ signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setRegion(data);
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [attempt]);
  const reload = () => setAttempt(n => n + 1);
  return <div className="atlas">
    <header className="atlas-heading">
      <div><p className="eyebrow">{region?.manifest.areaLabel || "Alberta"}</p><h1>Regional emergency map</h1></div>
      {switcher || <span className="region-tag"><i aria-hidden="true" />Demonstration region</span>}
    </header>
    <NoticeBanner />
    {region ? <RegionView region={region} reload={reload} /> : error
      ? <div className="map-warning" role="alert">Regional data could not be loaded. <button onClick={reload}>Retry data</button></div>
      : <p className="notice" role="status">Loading the regional map and resources…</p>}
  </div>;
}
