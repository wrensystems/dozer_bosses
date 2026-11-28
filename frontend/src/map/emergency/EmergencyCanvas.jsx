import { ASSISTANCE_CATEGORIES } from "./directory.js";
import {
  aidMarkerLabel,
  aidMarkerTone,
  canLocateAid,
  CURRENT_AID,
  REQUEST_PRIORITIES,
} from "./currentAid.js";
import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  ANCHORS,
  BOUNDS,
  EMPTY,
  ROOT,
  prepareFeatures,
} from "../province/data.js";
import "./emergency-canvas.css";

const BASE = ROOT + "emergency-base/";
const MAX_BOUNDS = [[45, -130], [64, -100]];
const PRIMARY = new Set([
  "1",
  "2",
  "3",
  "4",
  "16",
  "35",
  "43",
  "63",
  "881",
  "88",
]);
const PANES = {
  terrain: 210,
  land: 240,
  water: 250,
  roads: 260,
  streets: 265,
  labels: 410,
  resources: 430,
  currentAid: 455,
  areas: 395,
  incidents: 480,
  alerts: 490,
  selection: 510,
  position: 520,
};
const NAMES = {
  fire: "Reported wildfire",
  alert: "Official warning area",
  order: "Evacuation order boundary",
  advisory: "Evacuation advisory boundary",
  ...ASSISTANCE_CATEGORIES,
  hospital: "Hospital reference",
  other: "Confirmed assistance",
  place: "Community",
};
const ICONS = {
  fire: '<path d="M13 2c1 5-4 6-2 10 1-1 3-2 4-5 4 4 6 8 3 12-2 3-8 4-12 0-3-4-1-8 2-11 0 3 1 4 2 4-2-5 2-7 3-10Z" fill="currentColor" stroke="none"/>',
  alert: '<path d="m12 3 10 17H2Z"/><path d="M12 9v4m0 3v.2"/>',
  order: '<path d="M13 4H5v16h8m-3-8h11m-4-4 4 4-4 4"/>',
  advisory: '<path d="m12 3 10 17H2Z"/><path d="M12 9v4m0 3v.2"/>',
  medical:
    '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z" fill="currentColor" stroke="none"/>',
  shelter:
    '<path d="M3 5v15m18-8v8M3 16h18v-4H10v4"/><circle cx="6.5" cy="11" r="2"/>',
  food: '<path d="M5 3v6c0 3 5 3 5 0V3M7.5 3v18M18 21V3c-4 2-5 8 0 9"/>',
  fuel: '<path d="M3 20h11M5 20V4h8v16M6 9h6m1 3h2c3 0 0 6 3 6s2-7 2-9l-3-4"/>',
  transport:
    '<rect x="4" y="4" width="16" height="15" rx="3"/><path d="M5 11h14M7 19v2m10-2v2M8 15h1m6 0h1"/>',
  pets: '<path d="M7 15c2-1 2-4 5-4s3 3 5 4c4 4-1 7-5 4-4 3-9 0-5-4Z"/><circle cx="4" cy="10" r="1.5"/><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="20" cy="10" r="1.5"/>',
  other: '<path d="M4 20V8l8-5 8 5v12ZM9 20v-6h6v6"/>',
  "aid-request": '<path d="M4 5h16v11h-7l-5 4v-4H4Z"/><path d="M12 8v3m0 2v.1"/>',
  "aid-offer": '<path d="M12 20 4 12a4.5 4.5 0 0 1 6.5-6.2L12 7l1.5-1.2A4.5 4.5 0 0 1 20 12Z"/>',
};

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function pointPosition(f) {
  const c = f?.geometry?.coordinates;
  if (
    f?.geometry?.type !== "Point" ||
    !Number.isFinite(c?.[0]) ||
    !Number.isFinite(c?.[1])
  )
    return null;
  return L.latLng(c[1], c[0]);
}

function intersects(bbox, view) {
  return (
    !bbox ||
    (bbox[0] <= view.getEast() &&
      bbox[2] >= view.getWest() &&
      bbox[1] <= view.getNorth() &&
      bbox[3] >= view.getSouth())
  );
}

function incidentMarker(
  pos,
  kind,
  count,
  title,
  pane,
  selected = false,
  statusCode = null,
  aid = null,
) {
  const hazard = ["fire", "order", "advisory", "alert"].includes(kind);
  const face = node(
    "span",
    "ec-marker-face ec-symbol-" + kind + (count > 1 ? " is-group" : ""),
  );
  const icon = node("span", "ec-icon");
  // All SVG paths come from the fixed icon dictionary. Publisher strings use textContent.
  icon.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    (ICONS[kind === "hospital" ? "medical" : kind] || ICONS.other) +
    "</svg>";
  face.appendChild(icon);
  if (aid) face.classList.add("em-aid-" + aid.tone);
  if (count > 1) face.appendChild(node("b", "ec-count", String(count)));
  if (statusCode) {
    face.classList.add("ec-fire-" + statusCode.toLowerCase());
    face.appendChild(node("small", "ec-status-code", statusCode));
  }
  const width = count > 1 ? 44 : hazard ? 36 : 26;
  return L.marker(pos, {
    pane,
    keyboard: true,
    title,
    alt: title,
    riseOnHover: true,
    zIndexOffset: selected ? 10000 : 0,
    icon: L.divIcon({
      className:
        "ec-pin" +
        (hazard ? " ec-hazard" : "") +
        (selected ? " ec-selected" : ""),
      html: face,
      iconSize: [Math.max(44, width), 44],
      iconAnchor: [Math.max(44, width) / 2, 22],
    }),
  }).on("add", function () {
    const element = this.getElement();
    element.setAttribute("aria-label", title);
    if (aid?.id) element.dataset.aidId = aid.id;
    element.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        event.stopPropagation();
        this.fire("click", { originalEvent: event });
      }
    });
  });
}

// Group only visible features; projected world cells stay fixed during a pan.
function groups(map, points, pixels) {
  const bins = new Map();
  for (const item of points) {
    const p = map.project(item.pos);
    const key =
      item.kind +
      ":" +
      Math.floor(p.x / pixels) +
      ":" +
      Math.floor(p.y / pixels);
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(item);
  }
  return bins.values();
}

function chooseGroup(map, items, select, name = (f) => f.properties.name) {
  const bounds = L.latLngBounds(items.map((item) => item.pos));
  const z = Math.min(
    map.getMaxZoom(),
    map.getBoundsZoom(bounds, false, [70, 70]),
  );
  if (
    map.getZoom() < map.getMaxZoom() &&
    !bounds.getSouthWest().equals(bounds.getNorthEast())
  ) {
    map.setView(
      bounds.getCenter(),
      Math.min(map.getMaxZoom(), Math.max(map.getZoom() + 1, z)),
    );
    return;
  }
  // Several services can occupy one building. Make every member reachable.
  const list = node("div", "ec-member-list");
  list.appendChild(node("strong", "", items.length + " at this location"));
  for (const { feature } of items) {
    const button = node("button", "", name(feature));
    button.type = "button";
    button.addEventListener("click", () => {
      map.closePopup();
      select(feature);
    });
    list.appendChild(button);
  }
  return L.popup({ maxHeight: 220, maxWidth: 270 })
    .setLatLng(bounds.getCenter())
    .setContent(list)
    .openOn(map);
}

const FIRE_CODES = {
  "out of control": "OC",
  "being held": "BH",
  "under control": "UC",
};
function fireStatus(items) {
  const counts = new Map();
  for (const item of items) {
    const status = item.feature.properties.status || "Status unreported";
    counts.set(status, (counts.get(status) || 0) + 1);
  }
  const names = [...counts.keys()];
  return {
    code:
      names.length > 1
        ? "MIX"
        : FIRE_CODES[names[0].trim().toLowerCase()] || null,
    summary: names.map((name) => counts.get(name) + " " + name).join(", "),
  };
}

function markerGroups(
  map,
  layer,
  items,
  pixels,
  pane,
  selected,
  select,
  resource = false,
) {
  const occupied = [];
  const bins = [
    ...groups(
      map,
      items.filter((item) => item.feature.id !== selected),
      pixels,
    ),
  ];
  for (const item of items) if (item.feature.id === selected) bins.push([item]);
  for (const bucket of bins) {
    const first = bucket[0],
      count = bucket.length;
    const kind = first.kind;
    const pos = L.latLng(
      bucket.reduce((s, i) => s + i.pos.lat, 0) / count,
      bucket.reduce((s, i) => s + i.pos.lng, 0) / count,
    );
    const { x, y } = map.latLngToContainerPoint(pos);
    const width =
      count > 1 ? 26 + String(count).length * 6 : resource ? 23 : 35;
    occupied.push(
      L.bounds(
        [x - width / 2 - 2, y - (resource ? 12 : 18)],
        [x + width / 2 + 2, y + (resource ? 12 : 18)],
      ),
    );
    const status = kind === "fire" ? fireStatus(bucket) : null;
    const text =
      count === 1
        ? [
            first.feature.properties.designation === "confirmed-emergency"
              ? "Confirmed assistance · " + (NAMES[kind] || "Assistance")
              : NAMES[kind],
            first.feature.properties.name,
            resource ? null : first.feature.properties.status,
          ]
            .filter(Boolean)
            .join(" · ")
        : count +
          (resource
            ? kind === "hospital"
              ? " hospital reference sites"
              : " confirmed assistance locations"
            : kind === "fire"
              ? " reported wildfires · " + status.summary
              : " published warning areas");
    incidentMarker(
      pos,
      kind,
      count,
      text,
      pane,
      count === 1 && first.feature.id === selected,
      status?.code,
    )
      .addTo(layer)
      .on("click", () =>
        count === 1 ? select(first.feature) : chooseGroup(map, bucket, select),
      );
  }
  return occupied;
}

export function addCurrentAidMarkers(map, layer, features, selected, select, popupRef, simulated = false) {
  const view = map.getBounds();
  const items = features.filter(canLocateAid).map((feature) => ({
    feature, pos: pointPosition(feature), kind: CURRENT_AID,
  })).filter(({ pos }) => pos && view.contains(pos));
  const labelFor = (feature) => `${simulated ? "Simulated · " : ""}${aidMarkerLabel(feature.properties)}`;
  const buckets = [...groups(map, items.filter((item) => item.feature.id !== selected), 44)];
  const active = items.find((item) => item.feature.id === selected);
  if (active) buckets.push([active]);
  for (const bucket of buckets) {
    const count = bucket.length;
    const first = bucket[0];
    const pos = L.latLngBounds(bucket.map((item) => item.pos)).getCenter();
    const tones = bucket.map(({ feature }) => aidMarkerTone(feature.properties));
    const tone = REQUEST_PRIORITIES.find((priority) => tones.includes(priority)) || "offer";
    const requests = bucket.filter(({ feature }) => feature.properties.kind === "request").length;
    const kind = requests ? "aid-request" : "aid-offer";
    const label = count === 1 ? labelFor(first.feature)
      : `${count} ${simulated ? "simulated" : "current"} assistance listings · ${requests} requests, ${count - requests} offers${tone === "offer" ? "" : ` · ${tone} priority`}`;
    incidentMarker(
      pos, kind, count, label, "currentAid", first === active, null,
      { tone, id: count === 1 ? first.feature.id : null },
    ).addTo(layer).on("click", () => {
      if (count === 1) select(first.feature);
      else {
        popupRef.current?.remove();
        popupRef.current = chooseGroup(map, bucket, select, labelFor);
      }
    });
  }
}

const PRIORITIES = new Map(ANCHORS.map((name, index) => [name, 100 - index]));
function placePriority(f, zoom) {
  const p = f.properties,
    name = p.name;
  if (PRIORITIES.has(name)) return PRIORITIES.get(name);
  if (zoom < 6.1) return 0;
  if (/^city$/i.test(p.classification)) return 70;
  if (
    zoom >= 6.8 &&
    /^(town|townsite|urban community)$/i.test(p.classification)
  )
    return 55;
  if (zoom >= 8 && /village|hamlet|settlement/i.test(p.classification))
    return 40;
  if (zoom >= 10 && /locality|unincorporated/i.test(p.classification))
    return 20;
  return 0;
}

function places(map, layer, features, view, select, boxes) {
  const zoom = map.getZoom(),
    size = map.getSize();
  const places = features
    .map((f) => ({ f, rank: placePriority(f, zoom), pos: pointPosition(f) }))
    .filter((p) => p.rank && p.pos && view.contains(p.pos))
    .sort(
      (a, b) =>
        b.rank - a.rank ||
        (b.f.properties.relevanceAtScale || 0) -
          (a.f.properties.relevanceAtScale || 0),
    );
  const seen = new Set();
  for (const { f, rank, pos } of places) {
    if (seen.has(f.properties.name) && zoom < 7) continue;
    const { x, y } = map.latLngToContainerPoint(pos);
    const name = f.properties.name,
      width = name.length * (rank > 98 ? 7.8 : 6.7) + 6;
    const options = [
      [8, -9],
      [-width - 8, -9],
      [-width / 2, -29],
      [-width / 2, 15],
      [24, -9],
      [-width - 24, -9],
      [12, -28],
      [12, 12],
      [-width - 14, -28],
      [34, -5],
      [-width - 34, -5],
      [30, 18],
      [-width - 34, 18],
    ];
    if (rank > 98) {
      for (const distance of [44, 58, 72]) {
        options.push(
          [distance, -9],
          [-width - distance, -9],
          [distance, -28],
          [-width - distance, 12],
        );
      }
    }
    const offset = options.find(([dx, dy]) => {
      const b = L.bounds(
        [x + dx - 4, y + dy - 2],
        [x + dx + width + 4, y + dy + 18],
      );
      if (
        b.min.x < 0 ||
        b.max.x > size.x ||
        b.min.y < 0 ||
        b.max.y > size.y ||
        boxes.some((old) => old.intersects(b))
      )
        return false;
      boxes.push(b);
      return true;
    });
    if (!offset) continue;
    const tag = node("span", "ec-place-dot" + (rank > 98 ? " ec-capital" : ""));
    const endX = Math.min(Math.max(0, offset[0]), offset[0] + width);
    const endY = Math.min(Math.max(0, offset[1] + 2), offset[1] + 14);
    const length = Math.hypot(endX, endY);
    if (length > 18) {
      const line = node("span", "ec-label-line");
      line.style.width = length - 3 + "px";
      line.style.transform = "rotate(" + Math.atan2(endY, endX) + "rad)";
      tag.appendChild(line);
    }
    const label = node("span", "ec-place-name", name);
    label.style.left = offset[0] + "px";
    label.style.top = offset[1] + "px";
    tag.appendChild(label);
    L.marker(pos, {
      pane: "labels",
      icon: L.divIcon({
        className: "ec-place",
        html: tag,
        iconSize: [6, 6],
        iconAnchor: [3, 3],
      }),
      title: name,
      alt: name,
      keyboard: false,
    })
      .on("click", () => select(f))
      .addTo(layer);
    seen.add(name);
  }
}

function areaType(f) {
  const p = f.properties;
  if (p.area_role === "order_boundary" && p.evacuation_type === "order")
    return "order";
  if (p.area_role === "alert_boundary" || p.area_role === "advisory_boundary")
    return "advisory";
  return "alert";
}

function addArea(layer, feature, kind, select, renderer) {
  const style = kind === "archive"
    ? { color: "#855331", fillColor: "#c58a4b", fillOpacity: 0.3, weight: 2, dashArray: "6 3" }
    : kind === "fire"
      ? {
          color: "#a8351f",
          fillColor: "#ee754b",
          fillOpacity: 0.27,
          weight: 2.5,
        }
      : kind === "order"
        ? {
            color: "#9b2849",
            fillColor: "#cb5877",
            fillOpacity: 0.24,
            weight: 3,
          }
        : {
            color: "#88612c",
            fillColor: "#e4b873",
            fillOpacity: 0.12,
            dashArray: "7 5",
            weight: 2.2,
          };
  L.geoJSON(feature, { pane: "areas", style, renderer })
    .addTo(layer)
    .on("click", () => select(feature))
    .bindTooltip(node("span", "", feature.properties.name));
  // A marker for a published area is attached to an actual ring vertex. CAP
  // region codes or unlocated alerts never produce a pin or an invented contour.
  const ring =
    feature.geometry.type === "Polygon"
      ? feature.geometry.coordinates[0]
      : feature.geometry.coordinates[0][0];
  return L.latLng(ring[0][1], ring[0][0]);
}

function renderOperational(map, layer, data, areaRenderer) {
  layer.clearLayers();
  const view = map.getBounds(),
    zoom = map.getZoom(),
    selected = data.focus?.feature?.id;
  const select = (f) => data.onSelect?.(f);
  const points = (items, kind) =>
    items
      .map((f) => ({
        feature: f,
        pos: pointPosition(f),
        kind:
          kind ||
          (f.properties.designation === "public-infrastructure"
            ? "hospital"
            : f.properties.category) ||
          "other",
      }))
      .filter((item) => item.pos && view.contains(item.pos));
  const firePoints = points(data.wildfires, "fire"),
    alertPoints = [];
  const reported = new Set(
    data.wildfires.map((f) => f.properties.incident_id).filter(Boolean),
  );
  for (const [items, isFire] of [
    [data.perimeters, true],
    [data.alerts, false],
  ]) {
    for (const feature of items) {
      if (!feature.geometry || !intersects(feature.bbox, view)) continue;
      if (isFire && data.scenarioBounds) {
        addArea(layer, feature, "archive", select, areaRenderer);
        continue;
      }
      const kind = isFire ? "fire" : areaType(feature);
      let pos = pointPosition(feature);
      if (!pos && ["Polygon", "MultiPolygon"].includes(feature.geometry.type))
        pos = addArea(layer, feature, kind, select, areaRenderer);
      if (
        !pos ||
        !view.contains(pos) ||
        (isFire && reported.has(feature.properties.incident_id))
      )
        continue;
      (isFire ? firePoints : alertPoints).push({ feature, pos, kind });
    }
  }
  for (const feature of data.historicalPlaces) {
    const pos = pointPosition(feature);
    if (!pos || !view.contains(pos)) continue;
    const host = feature.properties.events.some(e => e.eventId === "ab_2024_jasper" && e.role === "host");
    const title = feature.properties.name + (host ? " · Historical host" : " · Historically evacuated");
    const symbol = node("span", host ? "ec-role host" : "ec-role", host ? "H" : "E");
    L.marker(pos, { pane: "resources", title, alt: title, icon: L.divIcon({
      className: "ec-historical-place", html: symbol, iconSize: [22, 22], iconAnchor: [11, 11],
    }) }).addTo(layer).on("click", () => select(feature)).bindTooltip(node("span", "", title));
  }
  const resourceSize = zoom < 6.7 ? 100 : zoom < 9.5 ? 65 : zoom < 12 ? 44 : 34;
  const resources = points([
    ...data.resources.filter(
      (f) => f.properties.designation === "public-infrastructure",
    ),
    ...data.assistance.filter(
      (f) => f.properties.designation === "confirmed-emergency",
    ),
  ]);
  const occupied = markerGroups(
    map,
    layer,
    resources,
    resourceSize,
    "resources",
    selected,
    select,
    true,
  );
  addCurrentAidMarkers(
    map, layer, data.currentAid,
    selected, select, data.aidPopup, Boolean(data.scenarioBounds),
  );
  occupied.push(
    ...markerGroups(
      map,
      layer,
      firePoints,
      zoom < 8 ? 49 : 35,
      "incidents",
      selected,
      select,
    ),
  );
  // Keep advisory, order and general warning symbols distinct even when collocated.
  for (const kind of ["alert", "advisory", "order"]) {
    occupied.push(
      ...markerGroups(
        map,
        layer,
        alertPoints.filter((p) => p.kind === kind),
        45,
        "alerts",
        selected,
        select,
      ),
    );
  }
  places(map, layer, data.communities, view, select, occupied);
  if (zoom < 6.7) {
    for (const [name, coords, width] of [
      ["Alberta", [57.98, -114.8], 85],
      ["British Columbia", [55.7, -125.9], 150],
      ["Saskatchewan", [55.5, -104.6], 146],
      ["Northwest Territories", [60.62, -115.1], 185],
    ]) {
      if (!view.contains(coords)) continue;
      const label = node("span", "ec-province-text", name);
      L.marker(coords, {
        pane: "labels",
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: "ec-province-name",
          html: label,
          iconAnchor: [width / 2, 8],
          iconSize: [width, 16],
        }),
      }).addTo(layer);
    }
  }
}

function streetStyle(f) {
  const main = ["motorway", "trunk", "primary"].includes(
    f.properties.roadClass,
  );
  return {
    weight: main ? 2.4 : 1.4,
    color: main ? "#c2a780" : "#c5c5b8",
    opacity: main ? 0.86 : 0.9,
    interactive: false,
  };
}

function addBasemap(map, signal, report) {
  let terrain,
    baseLevel = -1,
    manifest,
    active = true;
  const loaded = {},
    groups = {},
    cells = new Map();
  async function get(url) {
    const response = await fetch(url, { signal, credentials: "omit" });
    if (!response.ok) throw Error("Map data unavailable");
    return response.json();
  }
  function fail(text) {
    if (!signal.aborted) report(text);
  }
  function redraw() {
    if (!active) return;
    const zoom = map.getZoom(),
      level = zoom < 7 ? 0 : zoom < 9.5 ? 1 : 2;
    if (terrain)
      terrain.setOpacity(level === 0 ? 0.17 : level === 1 ? 0.12 : 0.045);
    if (level !== baseLevel) {
      for (const name of ["roads", "hydro"]) {
        groups[name]?.remove();
        if (!loaded[name]) continue;
        const road = name === "roads";
        const visible = loaded[name].filter((f) => {
          if (!road) return level > 0 || f.properties.classification === "Lake";
          const num = f.properties.name.replace("Highway ", "");
          return level === 0
            ? PRIMARY.has(num)
            : level === 1
              ? /^\d{1,2}$/.test(num)
              : true;
        });
        groups[name] = L.geoJSON(visible, {
          pane: road ? "roads" : "water",
          interactive: false,
          style: (f) =>
            road
              ? {
                  color: "#ac8b65",
                  weight: level === 0 ? 1.0 : 1.65,
                  opacity: level === 0 ? 0.53 : 0.67,
                }
              : {
                  color: "#8bb5ba",
                  weight: level ? 1.05 : 0.6,
                  opacity: 0.72,
                  fillColor: "#a7c8cb",
                  fillOpacity: 0.74,
                },
        }).addTo(map);
      }
      baseLevel = level;
    }
    const view = map.getBounds().pad(0.05);
    const visible = new Set(
      (manifest?.roads || [])
        .filter((r) => zoom >= 9.5 && intersects(r.bounds, view))
        .map((r) => r.file),
    );
    for (const [file, cell] of cells) {
      if (!visible.has(file)) {
        cell.controller.abort();
        cell.layer?.remove();
        cells.delete(file);
      }
    }
    for (const file of visible) {
      if (cells.has(file)) continue;
      const cell = { controller: new AbortController() };
      cells.set(file, cell);
      fetch(BASE + file, { signal: cell.controller.signal, credentials: "omit" })
        .then((r) => {
          if (!r.ok) throw Error();
          return r.json();
        })
        .then((geo) => {
          if (active && cells.get(file) === cell)
            cell.layer = L.geoJSON(geo, {
              pane: "streets",
              style: streetStyle,
              interactive: false,
            }).addTo(map);
        })
        .catch(() => {
          if (active && !cell.controller.signal.aborted)
            fail("Local road detail is unavailable in this area.");
        });
    }
  }
  for (const name of ["boundary", "roads", "hydro"]) {
    get(ROOT + "base/" + name + ".geojson")
      .then((geo) => {
        if (!active) return;
        loaded[name] = prepareFeatures(geo);
        if (name === "boundary") {
          groups.boundary = L.geoJSON(loaded[name], {
            pane: "land",
            interactive: false,
            style: {
              color: "#8c9b87",
              weight: 1.1,
              opacity: 0.8,
              fillColor: "#f6f2db",
              fillOpacity: 0.53,
            },
          }).addTo(map);
        } else {
          baseLevel = -1;
          redraw();
        }
      })
      .catch(() => fail("Part of the geographic background is unavailable."));
  }
  get(BASE + "manifest.json")
    .then((result) => {
      if (!active) return;
      manifest = result;
      terrain = L.imageOverlay(
        BASE + manifest.terrain.file,
        manifest.terrain.bounds,
        {
          pane: "terrain",
          crossOrigin: "anonymous",
          alt: "",
          interactive: false,
          className: "ec-terrain",
        },
      )
        .on("error", () => fail("Terrain shading is unavailable."))
        .addTo(map);
      redraw();
    })
    .catch(() => fail("Terrain and local road detail are unavailable."));
  return {
    redraw,
    close() {
      active = false;
      for (const cell of cells.values()) cell.controller.abort();
    },
  };
}

export default function EmergencyCanvas({
  noticeBoundary,
  communities = EMPTY,
  historicalPlaces = EMPTY,
  scenarioBounds,
  resources = EMPTY,
  assistance = EMPTY,
  currentAid = EMPTY,
  wildfires = EMPTY,
  perimeters = EMPTY,
  alerts = EMPTY,
  focus,
  location,
  onSelect,
  onError,
  onViewport,
}) {
  const host = useRef(null),
    mapRef = useRef(null),
    paint = useRef(null),
    aidPopup = useRef(null),
    data = useRef(null);
  data.current = {
    communities,
    historicalPlaces,
    scenarioBounds,
    resources,
    assistance,
    currentAid,
    aidPopup,
    wildfires,
    perimeters,
    alerts,
    focus,
    onSelect,
    onError,
    onViewport,
  };

  useEffect(() => {
    const report = (message) => data.current.onError?.(message);
    let map;
    try {
      map = L.map(host.current, {
        zoomAnimation: false,
        preferCanvas: true,
        zoomControl: false,
        attributionControl: false,
        minZoom: 4,
        maxZoom: 15,
        zoomSnap: 0.25,
        zoomDelta: 1,
        maxBounds: MAX_BOUNDS,
        maxBoundsViscosity: 0.7,
      });
    } catch {
      report(
        "The interactive map is unavailable. Resource search and listings remain available.",
      );
      return;
    }
    mapRef.current = map;
    for (const [name, order] of Object.entries(PANES))
      map.createPane(name).style.zIndex = String(order);
    map.fitBounds(scenarioBounds || BOUNDS, { padding: [20, 18], animate: false });
    L.control.zoom({ position: "topright" }).addTo(map);
    const home = new L.Control({ position: "topright" });
    home.onAdd = () => {
      const button = node("button", "ec-home", "⌖");
      button.type = "button";
      button.title = scenarioBounds ? "Show Jasper exercise area" : "Show all Alberta";
      button.setAttribute("aria-label", button.title);
      L.DomEvent.disableClickPropagation(button);
      button.addEventListener("click", () => {
        map.setMaxBounds(MAX_BOUNDS);
        map.fitBounds(scenarioBounds || BOUNDS, { padding: [20, 18] });
      });
      return button;
    };
    home.addTo(map);
    L.control
      .scale({ imperial: false, maxWidth: 78, position: "bottomleft" })
      .addTo(map);
    const attribution = L.control
      .attribution({ prefix: false, position: "bottomright" })
      .addTo(map);
    attribution.addAttribution(
      '<a href="https://open.canada.ca/en/open-government-licence-canada" target="_blank" rel="noreferrer">NRCan</a> · <a href="https://open.alberta.ca/licence" target="_blank" rel="noreferrer">Alberta</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>',
    );
    const controller = new AbortController(),
      base = addBasemap(map, controller.signal, report);
    const layer = L.layerGroup().addTo(map);
    const areaRenderer = L.svg({ pane: "areas" });
    let frame;
    paint.current = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        try {
          renderOperational(map, layer, data.current, areaRenderer);
        } catch {
          report(
            "Some map features could not be drawn. Use the results list for details.",
          );
        }
      });
    };
    function moved() {
      base.redraw();
      paint.current?.();
      const bounds = map.getBounds(),
        center = map.getCenter();
      data.current.onViewport?.({
        zoom: map.getZoom(),
        center: { lat: center.lat, lng: center.lng },
        bounds: [
          bounds.getWest(),
          bounds.getSouth(),
          bounds.getEast(),
          bounds.getNorth(),
        ],
      });
    }
    moved();
    map.on("moveend", moved);
    const observer =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(() => map.invalidateSize({ pan: false }))
        : null;
    observer?.observe(host.current);
    return () => {
      observer?.disconnect();
      controller.abort();
      base.close();
      cancelAnimationFrame(frame);
      map.off("moveend", moved);
      map.remove();
      mapRef.current = null;
      paint.current = null;
    };
  }, []);

  useEffect(() => {
    paint.current?.();
  }, [
    communities,
    historicalPlaces,
    scenarioBounds,
    resources,
    assistance,
    currentAid,
    wildfires,
    perimeters,
    alerts,
    focus,
  ]);

  useEffect(() => () => {
    aidPopup.current?.remove();
    aidPopup.current = null;
  }, [currentAid, focus]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !Array.isArray(noticeBoundary) || noticeBoundary.length < 3) return;
    const area = L.polygon(noticeBoundary, {
      pane: "areas", color: "#a52658", fillColor: "#bb3063", fillOpacity: 0.14,
      weight: 3, dashArray: "9 4", interactive: false,
    }).addTo(map);
    return () => { area.remove(); };
  }, [noticeBoundary]);

  useEffect(() => {
    const map = mapRef.current,
      f = focus?.feature;
    if (!map || !focus) return;
    if (!f) {
      map.setMaxBounds(MAX_BOUNDS);
      map.fitBounds(scenarioBounds || BOUNDS, { padding: [20, 18] });
      return;
    }
    const pos = pointPosition(f);
    if (pos) {
      const aid = ["request", "offer"].includes(f.properties.kind);
      if (aid) {
        if (!canLocateAid(f)) return;
        const bounds = L.latLngBounds(MAX_BOUNDS);
        if (!bounds.contains(pos)) bounds
          .extend([pos.lat - 1, pos.lng - 1])
          .extend([pos.lat + 1, pos.lng + 1]);
        map.setMaxBounds(bounds);
      }
      const z = aid || f.properties.category ? 13 : f.properties.incident_id ? 9 : 10;
      map.setView(pos, Math.max(z, map.getZoom()), { animate: false });
      const ring = L.circleMarker(pos, {
        pane: "selection",
        radius: 17,
        weight: 2,
        color: "#294d47",
        fill: false,
        dashArray: "3 3",
        interactive: false,
      }).addTo(map);
      return () => ring.remove();
    }
    if (f.bbox) {
      const [w, s, e, n] = f.bbox;
      map.fitBounds(
        [
          [s, w],
          [n, e],
        ],
        { maxZoom: 12, padding: [38, 38], animate: false },
      );
    }
  }, [focus]);

  useEffect(() => {
    const map = mapRef.current;
    if (
      !map ||
      !Number.isFinite(location?.lat) ||
      !Number.isFinite(location?.lng)
    )
      return;
    const pos = [location.lat, location.lng],
      group = L.layerGroup().addTo(map);
    if (Number.isFinite(location.accuracy) && location.accuracy > 0) {
      L.circle(pos, {
        pane: "position",
        radius: location.accuracy,
        weight: 1,
        color: "#347db2",
        fillOpacity: 0.12,
        interactive: false,
      }).addTo(group);
    }
    L.circleMarker(pos, {
      pane: "position",
      radius: 6,
      weight: 2.5,
      color: "white",
      fillColor: "#1d75b7",
      fillOpacity: 1,
      interactive: false,
    }).addTo(group);
    map.setView(pos, Math.max(map.getZoom(), 11));
    return () => group.remove();
  }, [location]);

  return (
    <div
      ref={host}
      className="emergency-canvas"
      data-testid="emergency-map"
      role="region"
      aria-label="Interactive Alberta emergency map"
    />
  );
}
