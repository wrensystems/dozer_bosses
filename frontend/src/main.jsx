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
  localStorage.removeItem("evac_survey_step");
  localStorage.removeItem("evac_survey_reached");
  window.history.replaceState({}, "", window.location.pathname);
}

createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <AuthProvider>
      <App />
    </AuthProvider>
  </BrowserRouter>
);
