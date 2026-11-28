import React from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./auth/AuthContext.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import Survey from "./pages/onboarding/Survey.jsx";
import SafetyPlanReview from "./pages/SafetyPlanReview.jsx";
import Welcome from "./pages/Welcome.jsx";
import Done from "./pages/Done.jsx";
import Dashboard from "./pages/admin/Dashboard.jsx";
import Requests from "./pages/admin/Requests.jsx";
import IncomingRequests from "./pages/admin/IncomingRequests.jsx";
import RequestStatus from "./pages/admin/RequestStatus.jsx";
import HouseholdList from "./pages/admin/HouseholdList.jsx";
import HouseholdDetail from "./pages/admin/HouseholdDetail.jsx";
import Notices from "./pages/admin/Notices.jsx";
import EvacuationStage from "./pages/EvacuationStage.jsx";
import Shell from "./components/Shell.jsx";
import { EVACUATION_SCENARIO } from "./config/evacuationScenario.js";
import useActiveNotice from "./hooks/useActiveNotice.js";

// Spelling is intentional: this is the URL the team asked for.
const SURVEY_PATH = "/initalSurvey";
const WELCOME_PATH = "/welcomeScreen";
const EVACUATION_PATH = "/evacuation";

function StaffOnly({ children }) {
  const { user } = useAuth();
  return user?.is_staff ? children : <Navigate to="/admin/login" replace />;
}

export default function App() {
  const { pathname } = useLocation();
  const isAdmin = pathname.startsWith("/admin");
  const notice = useActiveNotice(!isAdmin);
  // An active notice sends residents to /evacuation regardless of route; without one /evacuation shows a read-only preview.
  if (notice && !isAdmin) {
    if (pathname !== EVACUATION_PATH) return <Navigate to={EVACUATION_PATH} replace />;
    return <Shell urgent><EvacuationStage notice={notice} /></Shell>;
  }
  return (
    <Shell wide={isAdmin && pathname !== "/admin/login"}>
    <Routes>
      <Route path="/" element={<Navigate to={WELCOME_PATH} replace />} />
      <Route path={WELCOME_PATH} element={<Welcome />} />
      <Route path={SURVEY_PATH} element={<Survey />} />
      <Route path="/initialSurvey" element={<Navigate to={SURVEY_PATH} replace />} />
      <Route path="/safetyPlan" element={<SafetyPlanReview />} />
      <Route path={EVACUATION_PATH} element={<EvacuationStage notice={EVACUATION_SCENARIO} preview />} />
      <Route path="/done" element={<Done />} />
      <Route path="/admin/login" element={<LoginPage />} />
      <Route path="/admin/dashboard" element={<StaffOnly><Dashboard /></StaffOnly>} />
      <Route path="/admin/requests" element={<StaffOnly><Requests /></StaffOnly>} />
      <Route path="/admin/requests/incoming" element={<StaffOnly><IncomingRequests /></StaffOnly>} />
      <Route path="/admin/status" element={<StaffOnly><RequestStatus /></StaffOnly>} />
      <Route path="/admin" element={<StaffOnly><HouseholdList /></StaffOnly>} />
      <Route path="/admin/notices" element={<StaffOnly><Notices /></StaffOnly>} />
      <Route path="/admin/households/:id" element={<StaffOnly><HouseholdDetail /></StaffOnly>} />
      <Route path="*" element={<Navigate to={WELCOME_PATH} replace />} />
    </Routes>
    </Shell>
  );
}
