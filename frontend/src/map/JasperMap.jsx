import React, { useEffect, useMemo, useState } from "react";
import { EmergencyWorkspace } from "./emergency/EmergencyPage.jsx";
import { useDocument } from "./useMapDocument.js";
import { EMPTY, ROOT, prepareFeatures } from "./province/data.js";
import { DEMO_REFRESH_INTERVAL_MS } from "./emergency/useCurrentAid.js";

const JASPER = {
  eventId: "ab_2024_jasper",
  query: "scenario=jasper-2024",
  bounds: [[52.62, -120.32], [54.04, -116.27]],
  // Parks Canada agency record in the archived 2024 NBAC collection.
  perimeterId: "2024_451",
  perimeterLabel: "Jasper Wildfire Complex burned area",
};

function useScenarioContext() {
  const [scenario, setScenario] = useState(null);
  useEffect(() => {
    let active;
    const refresh = async () => {
      if (active || !navigator.onLine || document.hidden) return;
      const controller = new AbortController();
      active = controller;
      const timeout = setTimeout(() => controller.abort(), DEMO_REFRESH_INTERVAL_MS);
      try {
        const response = await fetch("/api/demo/jasper/scenario/", {
          credentials: "omit", cache: "no-store", redirect: "error", signal: controller.signal,
        });
        const metadata = response.ok ? await response.json() : null;
        if (!controller.signal.aborted) setScenario(metadata);
      } catch {
        if (active === controller) setScenario(null);
      } finally {
        clearTimeout(timeout);
        if (active === controller) active = null;
      }
    };
    const offline = () => {
      active?.abort();
      active = null;
      setScenario(null);
    };
    refresh();
    const interval = setInterval(refresh, DEMO_REFRESH_INTERVAL_MS);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", offline);
    return () => {
      clearInterval(interval);
      active?.abort();
      active = null;
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", offline);
    };
  }, []);
  return scenario;
}


const identity = (value) => value;
const parseArchive = (value) => prepareFeatures(value, true);
function jasperFootprint(collection) {
  return parseArchive(collection).filter(f => f.properties.gid === JASPER.perimeterId)
    .map(f => ({ ...f, properties: { ...f.properties, name: JASPER.perimeterLabel } }));
}
function jasperPlaces(collection) {
  return parseArchive(collection).filter(f => f.properties.events?.some(e => e.eventId === JASPER.eventId));
}
// An exercise has no live official feed subscription. Geographic documents are public pack members.
const noOfficialFeeds = { wildfires: {}, perimeters: {}, orders: {}, alerts: {} };
export default function JasperMap({ switcher, aidId }) {
  const metadata = useScenarioContext();
  const footprint = useDocument(ROOT + "research/perimeters-2024.geojson", jasperFootprint, 0);
  const places = useDocument(ROOT + "research/communities.geojson", jasperPlaces, 0);
  const catalog = useDocument(ROOT + "research/context.json", identity, 0);
  const event = catalog.value?.events?.[JASPER.eventId];
  const scenario = useMemo(() => ({
    ...JASPER, metadata, event,
    footprint: footprint.value || EMPTY,
    communities: places.value || EMPTY,
    archiveState: footprint.state,
    observations: (places.value || EMPTY).map(feature => ({
      feature, observation: feature.properties.events.find(e => e.eventId === JASPER.eventId),
    })),
  }), [metadata, event, places, footprint]);
  return <EmergencyWorkspace switcher={switcher} aidId={aidId} feeds={noOfficialFeeds} scenario={scenario} />;
}
