import JasperSession from "./components/JasperSession.jsx";
import { inDemo, storageKey } from "./utils/scenario.js";
import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import { AuthProvider } from "./auth/AuthContext.jsx";
import { setHouseholdToken } from "./api/client.js";
import "./styles.css";

// Dev/demo helper: /initalSurvey?demo=<token> adopts that household token (see README).
const demo = new URLSearchParams(window.location.search).get("demo");
if (demo && ["/initalSurvey", "/initialSurvey"].includes(window.location.pathname)) {
  setHouseholdToken(demo);
  localStorage.removeItem(storageKey("evac_survey_step"));
  localStorage.removeItem(storageKey("evac_survey_reached"));
  const query = new URLSearchParams(window.location.search);
  query.delete("demo");
  window.history.replaceState({}, "", window.location.pathname + (query.size ? "?" + query : ""));
}

const Session = inDemo() ? JasperSession : React.Fragment;

createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <Session><AuthProvider>
      <App />
    </AuthProvider></Session>
  </BrowserRouter>
);
