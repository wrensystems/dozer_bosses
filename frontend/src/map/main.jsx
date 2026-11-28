import React from "react";
import { createRoot } from "react-dom/client";
import Shell from "../components/Shell.jsx";
import "../styles.css";
import AtlasWorkspace from "./AtlasWorkspace.jsx";
import "./map.css";
import OfflinePanel from "./offline/OfflinePanel.jsx";

document.body.classList.add("map-entry");
createRoot(document.getElementById("root")).render(
  <Shell wide workspace="map">
    <OfflinePanel />
    <AtlasWorkspace />
  </Shell>,
);
