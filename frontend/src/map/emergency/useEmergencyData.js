import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useDocument } from "../useMapDocument.js";
import { ROOT, prepareFeatures } from "../province/data.js";
import { confirmedLocations, prepareHospitals } from "./directory.js";

import {
  officialSync,
  startOfficialFeedSync,
  requestOfficialSync,
} from "../offline/syncController.js";
export { startOfficialFeedSync, requestOfficialSync };

const parsePlaces = (data) =>
  prepareFeatures(data).filter((f) => f.id.startsWith("cgn:"));
export function useOfficialFeeds() {
  useEffect(startOfficialFeedSync, []);
  return useSyncExternalStore(officialSync.subscribe, officialSync.getSnapshot);
}

export function usePlaces(revision) {
  return useDocument(
    ROOT + "reference/communities.geojson",
    parsePlaces,
    revision,
  );
}

export function useHospitals(enabled, revision) {
  return useDocument(
    enabled ? ROOT + "reference/infrastructure.geojson" : null,
    prepareHospitals,
    revision,
  );
}

// The application currently has no independent publisher of confirmed assistance sites.
// An owning integration can supply a public snapshot without polling another endpoint here.
export function useConfirmedLocations(snapshot) {
  const [time, setTime] = useState(Date.now);
  const checked = useMemo(
    () => confirmedLocations(snapshot, Math.max(time, Date.now())),
    [snapshot, time],
  );
  useEffect(() => {
    if (!snapshot) return;
    const tick = () => setTime(Date.now());
    const expires = checked.features
      .map((f) => Date.parse(f.properties.expiresAt))
      .filter((t) => t > time);
    const timer = setTimeout(
      tick,
      Math.max(1, Math.min(30000, ...expires.map((t) => t - Date.now()))),
    );
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [snapshot, time, checked]);
  return checked;
}
