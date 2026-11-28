import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export const symbols = { communities: "●", resources: "+", fires: "▧", aid: "≈" };

function fitRegion(map, region) {
  const points = region.layers.communities.features.map(f => L.GeoJSON.coordsToLatLng(f.geometry.coordinates));
  map.fitBounds(points.length > 1 ? L.latLngBounds(points) : region.manifest.basemap.bounds, { padding: [40, 42], maxZoom: 10 });
}

function textLabel(text) {
  const label = document.createElement("span");
  label.textContent = text;
  return label;
}

export default function MapCanvas({ region, enabled, target, location, onSelect }) {
  const node = useRef(null);
  const mapRef = useRef(null);
  const [imageFailed, setImageFailed] = useState(false);
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;

  useEffect(() => {
    const bounds = L.latLngBounds(region.manifest.basemap.bounds);
    const map = L.map(node.current, { zoomAnimation: false, minZoom: 8, maxZoom: 13, zoomSnap: 0.25,
      scrollWheelZoom: false, maxBounds: bounds, maxBoundsViscosity: 1, zoomControl: false, attributionControl: false });
    mapRef.current = map;
    map.fitBounds(region.manifest.initialBounds || bounds, { padding: [18, 16], maxZoom: 10.5 });
    L.control.zoom({ position: "topleft" }).addTo(map);
    L.control.scale({ imperial: false, position: "bottomleft" }).addTo(map);
    setImageFailed(false);
    L.imageOverlay(region.basemapUrl, bounds, { crossOrigin: "anonymous", alt: "Regional topographic basemap" })
      .on("error", () => setImageFailed(true)).addTo(map);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => map.invalidateSize()) : null;
    observer?.observe(node.current);
    return () => { observer?.disconnect(); map.remove(); mapRef.current = null; };
  }, [region]);

  useEffect(() => {
    const map = mapRef.current;
    const group = L.layerGroup().addTo(map);
    for (const key of ["fires", "communities", "resources", "aid"]) {
      if (!enabled[key]) continue;
      for (const feature of region.layers[key].features) {
        if (!feature.geometry) continue;
        const p = feature.properties;
        const select = () => selectRef.current(key, feature);
        if (key === "fires") {
          L.geoJSON(feature, { style: { color: "#a23c1e", weight: 2, dashArray: "6 4", fillColor: "#df7146", fillOpacity: 0.35 } })
            .bindTooltip(textLabel(p.name + " · " + region.manifest.layers[key].kind)).on("click", select).addTo(group);
          continue;
        }
        const pos = L.GeoJSON.coordsToLatLng(feature.geometry.coordinates);
        const icon = L.divIcon({ className: "feature-icon " + key, html: symbols[key], iconSize: [22, 22], iconAnchor: [11, 11] });
        const name = p.name + (p.simulated ? " · Simulated" : "");
        const marker = L.marker(pos, { icon, title: name, alt: name, keyboard: true, zIndexOffset: key === "communities" ? 10 : 20 })
          .on("click", select).addTo(group);
        const named = key === "communities";
        marker.bindTooltip(textLabel(named ? p.name : name), { permanent: named, direction: "auto", offset: [8, 0], className: named ? "community-label" : "" });
      }
    }
    return () => group.remove();
  }, [region, enabled]);

  useEffect(() => {
    const map = mapRef.current;
    if (!target) return;
    if (!target.feature) { fitRegion(map, region); return; }
    const { feature, key } = target;
    if (!feature.geometry) return;
    if (feature.geometry.type !== "Point") {
      map.fitBounds(L.geoJSON(feature).getBounds(), { padding: [52, 52], maxZoom: 11 });
      return;
    }
    const pos = L.GeoJSON.coordsToLatLng(feature.geometry.coordinates);
    map.setView(pos, Math.max(map.getZoom(), 10.5));
    if (key === "aid") {
      const circle = L.circle(pos, { radius: feature.properties.approximationRadiusM, color: "#705489", weight: 2, dashArray: "4 4", fillOpacity: 0.09, interactive: false }).addTo(map);
      return () => circle.remove();
    }
  }, [target, region]);

  useEffect(() => {
    if (!location) return;
    const group = L.layerGroup().addTo(mapRef.current);
    const pos = [location.latitude, location.longitude];
    L.circle(pos, { radius: location.accuracy, color: "#246eab", weight: 2, fillOpacity: 0.14 }).addTo(group);
    L.circleMarker(pos, { radius: 6, color: "#fff", fillColor: "#246eab", fillOpacity: 1, weight: 2 }).bindTooltip("Your location").addTo(group);
    mapRef.current.setView(pos, 11);
    return () => group.remove();
  }, [region, location]);

  return <>
    <div ref={node} className="regional-canvas" role="region" aria-label="Interactive regional map" />
    {imageFailed && <div className="map-image-error" role="alert">Basemap unavailable. Overlays and the directory are still accessible.</div>}
  </>;
}
