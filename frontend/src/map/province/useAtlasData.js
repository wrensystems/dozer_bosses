import { useMemo } from "react";
import { useDocument } from "../useMapDocument.js";
import { EMPTY, ROOT, prepareFeatures, reconcileCommunities } from "./data.js";

const identity = (value) => value;
const featureDoc = (f) => prepareFeatures(f);
export function useAtlasData(
  year,
  revision,
  pointsWanted,
  perimetersWanted,
  districtsWanted,
) {
  const doc = (file) => ROOT + file;
  const names = useDocument(
    doc("reference/communities.geojson"),
    featureDoc,
    revision,
  );
  const health = useDocument(
    doc("reference/healthcare.geojson"),
    featureDoc,
    revision,
  );
  const research = useDocument(
    doc("research/communities.geojson"),
    featureDoc,
    revision,
  );
  const context = useDocument(doc("research/context.json"), identity, revision);
  const boundary = useDocument(
    doc("base/boundary.geojson"),
    featureDoc,
    revision,
  );
  const roads = useDocument(doc("base/roads.geojson"), featureDoc, revision);
  const hydro = useDocument(doc("base/hydro.geojson"), featureDoc, revision);
  const districts = useDocument(
    districtsWanted ? doc("base/districts.geojson") : null,
    featureDoc,
    revision,
  );
  const history = useDocument(
    pointsWanted ? doc("research/fires-" + year + ".geojson") : null,
    featureDoc,
    revision,
  );
  const archivedArea = useDocument(
    perimetersWanted && [2023, 2024, 2025].includes(year)
      ? doc("research/perimeters-" + year + ".geojson")
      : null,
    featureDoc,
    revision,
  );
  const communities = useMemo(
    () => reconcileCommunities(names.value || EMPTY, research.value || EMPTY),
    [names.value, research.value],
  );
  const layers = useMemo(
    () => ({
      communities,
      healthcare: health.value || EMPTY,
      boundary: boundary.value || EMPTY,
      roads: roads.value || EMPTY,
      hydro: hydro.value || EMPTY,
      districts: districts.value || EMPTY,
      history: history.value || EMPTY,
      archivedArea: archivedArea.value || EMPTY,
      wildfires: EMPTY,
      perimeters: EMPTY,
      alerts: EMPTY,
    }),
    [
      communities,
      health.value,
      boundary.value,
      roads.value,
      hydro.value,
      districts.value,
      history.value,
      archivedArea.value,
    ],
  );
  return {
    layers,
    context: context.value,
    status: {
      communities: names,
      research,
      context,
      healthcare: health,
      boundary,
      roads,
      hydro,
      districts,
      history,
      archivedArea,
    },
  };
}
