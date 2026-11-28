import React, { useEffect, useRef } from "react";
import L from "leaflet";
import { anchorPlaces, BOUNDS, ROOT } from "./data.js";
import { LAYERS } from "./layers.js";
import { addCurrentAidMarkers } from "../emergency/EmergencyCanvas.jsx";
import { CURRENT_AID } from "../emergency/currentAid.js";

const BACKDROP_BOUNDS = [
  [47, -130.3033798824],
  [61.4, -99.6966201176],
];
const EVENT_STYLES = {
  boundary: {
    color: "#819488",
    weight: 1.1,
    opacity: 0.75,
    fill: false,
    interactive: false,
  },
  roads: { color: "#aa8860", weight: 1, opacity: 0.5, interactive: false },
  hydro: {
    color: "#9eb9ba",
    fillColor: "#cedfdd",
    weight: 1,
    opacity: 0.75,
    fillOpacity: 0.6,
    interactive: false,
  },
  archivedArea: {
    color: "#855331",
    fillColor: "#bc8050",
    weight: 1.65,
    dashArray: "5 3",
    fillOpacity: 0.37,
  },
};
const STYLES = {
  boundary: { color: "#465e4e", weight: 2, fill: false, interactive: false },
  districts: { color: "#758976", weight: 1, dashArray: "3 3", fill: false },
  roads: { color: "#ac8155", weight: 1.35, opacity: 0.82 },
  hydro: {
    color: "#4c96af",
    fillColor: "#9dcbd4",
    weight: 1.2,
    fillOpacity: 0.55,
  },
  archivedArea: {
    color: "#8f5d30",
    fillColor: "#bd8853",
    weight: 1.5,
    dashArray: "5 4",
    fillOpacity: 0.24,
  },
  perimeters: { color: "#bd3821", weight: 2, fillOpacity: 0.24 },
  alerts: { color: "#87396d", weight: 2, fillOpacity: 0.12 },
};
function text(value) {
  const el = document.createElement("span");
  el.textContent = value;
  return el;
}
function insideView(f, bounds) {
  return (
    f.bbox &&
    f.bbox[0] <= bounds.getEast() &&
    f.bbox[2] >= bounds.getWest() &&
    f.bbox[1] <= bounds.getNorth() &&
    f.bbox[3] >= bounds.getSouth()
  );
}
// Reserve screen space for province-scale labels, keeping every centre selectable.
function labelDirection(map, pos, name, reserved) {
  const { x, y } = map.latLngToContainerPoint(pos);
  const size = map.getSize();
  const width = name.length * 7.3 + 8;
  for (const [direction, left, top] of [
    ["right", x + 8, y - 10],
    ["left", x - width - 8, y - 10],
    ["bottom", x - width / 2, y + 8],
    ["top", x - width / 2, y - 27],
  ]) {
    const box = L.bounds([left, top], [left + width, top + 19]);
    if (
      left < 0 ||
      top < 0 ||
      box.max.x > size.x ||
      box.max.y > size.y ||
      reserved.some((other) => other.intersects(box))
    )
      continue;
    reserved.push(box);
    return direction;
  }
  return null;
}

function clusterPoints(map, features) {
  const bins = new Map();
  for (const f of features) {
    const ll = L.GeoJSON.coordsToLatLng(f.geometry.coordinates);
    const pt = map.project(ll, map.getZoom());
    const key = Math.floor(pt.x / 42) + "/" + Math.floor(pt.y / 42);
    const bucket = bins.get(key) || { points: [], lat: 0, lng: 0 };
    bucket.points.push(f);
    bucket.lat += ll.lat;
    bucket.lng += ll.lng;
    bins.set(key, bucket);
  }
  return bins.values();
}

export default function ProvinceCanvas({
  layers,
  enabled,
  target,
  location,
  eventId,
  simulatedAid,
  selectedAid,
  onSelect,
  onImageState,
}) {
  const host = useRef(null),
    atlas = useRef(null);
  const select = useRef(onSelect);
  const aidPopup = useRef(null);
  select.current = onSelect;
  useEffect(() => {
    const map = L.map(host.current, {
      zoomAnimation: false,
      minZoom: 4,
      maxZoom: 13,
      zoomSnap: 0.25,
      preferCanvas: true,
      zoomControl: false,
      attributionControl: false,
      maxBounds: BACKDROP_BOUNDS,
      scrollWheelZoom: true,
    });
    atlas.current = map;
    map.createPane("currentAid").style.zIndex = "590";
    map.fitBounds(BOUNDS, { padding: [14, 16] });
    L.control.zoom().addTo(map);
    L.control.scale({ imperial: false }).addTo(map);
    const backdrop = L.imageOverlay(
      ROOT + "base/backdrop.jpg",
      BACKDROP_BOUNDS,
      {
        crossOrigin: "anonymous",
        opacity: eventId ? 0.22 : 0.72,
        alt: "Natural Resources Canada topographic overview",
      },
    )
      .on("error", () => onImageState(true))
      .on("load", () => onImageState(false))
      .addTo(map);
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(host.current);
    return () => {
      observer.disconnect();
      backdrop.off();
      map.remove();
      atlas.current = null;
    };
  }, [onImageState, Boolean(eventId)]);

  useEffect(() => {
    const map = atlas.current;
    const group = L.layerGroup().addTo(map);
    function draw() {
      group.clearLayers();
      const labels = [];
      const view = map.getBounds().pad(0.05);
      for (const kind of [
        "hydro",
        "districts",
        "roads",
        "boundary",
        "archivedArea",
        "perimeters",
        "alerts",
        "history",
        "communities",
        "healthcare",
        "wildfires",
      ]) {
        if (!enabled[kind]) continue;
        if (eventId && kind === "communities") {
          for (const feature of layers.communities) {
            if (!insideView(feature, view)) continue;
            const observation = feature.properties.events.find(
              (e) => e.eventId === eventId,
            );
            const role = observation?.role;
            if (!["evacuated", "host"].includes(role)) continue;
            const name = feature.properties.name;
            const title =
              (role === "host" ? "Historical host" : "Historically evacuated") +
              " · " +
              name;
            const position = L.GeoJSON.coordsToLatLng(
              feature.geometry.coordinates,
            );
            const marker = L.marker(position, {
              title,
              alt: title,
              keyboard: true,
              icon: L.divIcon({
                className: "historical-role-pin history-role-" + role,
                html: role === "host" ? "H" : "E",
                iconSize: [22, 22],
                iconAnchor: [11, 11],
              }),
            }).addTo(group);
            const element = marker.getElement();
            if (element) {
              element.setAttribute("aria-label", title);
              element.addEventListener("keydown", (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  e.stopPropagation();
                  select.current(kind, feature);
                }
              });
            }
            const direction = labelDirection(map, position, name, labels);
            marker
              .on("click", () => select.current(kind, feature))
              .bindTooltip(text(name), {
                permanent: Boolean(direction),
                direction: direction || "auto",
                offset: [0, 0],
                className: direction
                  ? "community-label historical-place-label"
                  : "",
              });
          }
          continue;
        }
        const overview = kind === "communities" && map.getZoom() < 6.8;
        const features = overview ? anchorPlaces(layers[kind]) : layers[kind];
        const points = [];
        for (const feature of features) {
          if (!insideView(feature, view)) continue;
          if (feature.geometry.type === "Point") {
            points.push(feature);
            continue;
          }
          const vector = L.geoJSON(feature, {
            style: eventId
              ? EVENT_STYLES[kind]
              : kind === "roads" && map.getZoom() < 7
                ? { ...STYLES.roads, weight: 0.7, opacity: 0.63 }
                : STYLES[kind] || { color: LAYERS[kind].color },
          }).addTo(group);
          if (kind !== "boundary" && (!eventId || kind === "archivedArea"))
            vector
              .bindTooltip(text(feature.properties.name))
              .on("click", () => select.current(kind, feature));
        }
        for (const bin of clusterPoints(map, points)) {
          // Regional labels have individually verified coordinates; nearby points at other scales share a symbol.
          const groups = overview
            ? bin.points.map((f) => ({
                points: [f],
                lat: f.geometry.coordinates[1],
                lng: f.geometry.coordinates[0],
              }))
            : [bin];
          for (const b of groups) {
            const count = b.points.length;
            const pos = [b.lat / count, b.lng / count];
            const f = b.points[0];
            if (count === 1) {
              const dot = L.circleMarker(pos, {
                radius: overview ? 4.5 : 6,
                color: "white",
                weight: 1.8,
                fillColor: LAYERS[kind].color,
                fillOpacity: 1,
              }).addTo(group);
              const direction =
                overview && labelDirection(map, pos, f.properties.name, labels);
              dot
                .bindTooltip(text(f.properties.name), {
                  permanent: Boolean(direction),
                  direction: direction || "auto",
                  offset: [0, 0],
                  className: direction ? "community-label" : "",
                })
                .on("click", () => select.current(kind, f));
            } else {
              const icon = L.divIcon({
                className: "province-cluster cluster-" + kind,
                html: String(count),
                iconSize: [27, 27],
                iconAnchor: [13, 13],
              });
              const cluster = L.marker(pos, {
                icon,
                title: count + " " + LAYERS[kind].label.toLowerCase(),
              }).addTo(group);
              cluster.on("click", () => {
                if (map.getZoom() < map.getMaxZoom())
                  map.setView(pos, Math.min(13, map.getZoom() + 2));
                else select.current(kind, f, b.points);
              });
            }
          }
        }
      }
    }
    draw();
    map.on("moveend", draw);
    return () => {
      map.off("moveend", draw);
      group.remove();
    };
  }, [layers, enabled, eventId]);

  useEffect(() => {
    if (!simulatedAid?.length) return;
    const map = atlas.current;
    const group = L.layerGroup().addTo(map);
    function draw() {
      group.clearLayers();
      addCurrentAidMarkers(map, group, simulatedAid, selectedAid,
        (feature) => select.current(CURRENT_AID, feature), aidPopup, true);
    }
    draw();
    map.on("moveend", draw);
    return () => {
      map.off("moveend", draw);
      aidPopup.current?.remove();
      aidPopup.current = null;
      group.remove();
    };
  }, [simulatedAid, selectedAid]);

  useEffect(() => {
    if (!target) return;
    const map = atlas.current;
    const f = target.feature;
    if (!f) {
      map.fitBounds(BOUNDS, { padding: [14, 16] });
      return;
    }
    if (!f.bbox) return;
    const [w, s, e, n] = f.bbox;
    if (w !== e || s !== n) {
      const frame = L.latLngBounds([
        [s, w],
        [n, e],
      ]);
      map.fitBounds(target.kind === "event" ? frame.pad(0.15) : frame, {
        padding: [30, 30],
        maxZoom: 10,
      });
      return;
    }
    map.setView([s, w], Math.max(map.getZoom(), 9.5));
    const ring = L.circleMarker([s, w], {
      radius: 12,
      color: "#172e26",
      weight: 2,
      fill: false,
      interactive: false,
    }).addTo(map);
    return () => ring.remove();
  }, [target]);

  useEffect(() => {
    if (!location) return;
    const map = atlas.current;
    const at = [location.latitude, location.longitude];
    const group = L.layerGroup().addTo(map);
    L.circle(at, {
      radius: location.accuracy,
      color: "#186caa",
      weight: 2,
      fillOpacity: 0.14,
    }).addTo(group);
    L.circleMarker(at, {
      radius: 5,
      color: "white",
      fillColor: "#186caa",
      fillOpacity: 1,
    }).addTo(group);
    map.setView(at, 10);
    return () => group.remove();
  }, [location]);
  return (
    <div
      ref={host}
      data-testid="province-map"
      className="regional-canvas province-canvas"
      role="region"
      aria-label="Interactive Alberta map"
    />
  );
}
