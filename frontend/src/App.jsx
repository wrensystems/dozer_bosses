import React, { useCallback, useEffect, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation, useMatch, useNavigate } from "./utils/scenarioRouter.jsx";
import { useAuth } from "./auth/AuthContext.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import Survey from "./pages/onboarding/Survey.jsx";
import SafetyPlanReview from "./pages/SafetyPlanReview.jsx";
import Welcome from "./pages/Welcome.jsx";
import EvacueeDashboard from "./pages/EvacueeDashboard.jsx";
import Dashboard from "./pages/admin/Dashboard.jsx";
import Requests from "./pages/admin/Requests.jsx";
import IncomingRequests from "./pages/admin/IncomingRequests.jsx";
import RequestStatus from "./pages/admin/RequestStatus.jsx";
import HouseholdList from "./pages/admin/HouseholdList.jsx";
import HouseholdDetail from "./pages/admin/HouseholdDetail.jsx";
import SendNotice from "./pages/admin/SendNotice.jsx";
import Notices from "./pages/admin/Notices.jsx";
import EvacuationStage from "./pages/EvacuationStage.jsx";
import JasperDashboard from "./pages/mutual-aid/JasperDashboard.jsx";
import { inDemo } from "./pages/mutual-aid/scenario.js";
import MutualAidDashboard from "./pages/mutual-aid/MutualAidDashboard.jsx";
import Shell from "./components/Shell.jsx";
import { EVACUATION_SCENARIO } from "./config/evacuationScenario.js";
import EvacuationNotice from "./components/EvacuationNotice.jsx";
import { getHouseholdToken } from "./api/client.js";
import useActiveNotice from "./hooks/useActiveNotice.js";
import { formatAidSelection, readAidSelection } from "./utils/aidSelection.js";

// Spelling is intentional: this is the URL the team asked for.
const SURVEY_PATH = "/initalSurvey";
const WELCOME_PATH = "/welcomeScreen";
const EVACUATION_PATH = "/evacuation";
const MUTUAL_AID_PATH = "/mutual-aid";

function StaffOnly({ children }) {
  const { user } = useAuth();
  return user?.is_staff ? children : <Navigate to="/admin/login" replace />;
}

function IncidentOnly({ children }) {
  const { user } = useAuth();
  if (!user?.is_staff) return <Navigate to="/admin/login" replace />;
  return user.is_incident_commander ? children : <Navigate to="/admin/dashboard" replace />;
}

function ActiveEvacuation({ notice, dashboardRoute }) {
  const { pathname, search, state } = useLocation();
  const navigate = useNavigate();
  const [household, setHousehold] = useState(getHouseholdToken);
  const [boardAccess, setBoardAccess] = useState(null);
  const syncHousehold = useCallback(() => {
    const current = getHouseholdToken();
    if (current !== household) {
      setBoardAccess(null);
      setHousehold(current);
    }
  }, [household]);

  useEffect(() => {
    window.addEventListener("storage", syncHousehold);
    return () => window.removeEventListener("storage", syncHousehold);
  }, [syncHousehold]);
  useEffect(() => {
    if (!dashboardRoute) setBoardAccess(null);
  }, [dashboardRoute]);

  const openBoard = (draft) => {
    if (household !== getHouseholdToken()) {
      syncHousehold();
      return;
    }
    setBoardAccess(household);
    const aid = formatAidSelection(state?.aid?.kind, state?.aid?.id);
    navigate(aid && !draft ? `${MUTUAL_AID_PATH}?aid=${aid}` : MUTUAL_AID_PATH, { state: draft ? { checkInCategories: draft } : null });
  };

  if (dashboardRoute && boardAccess && boardAccess === getHouseholdToken()) {
    return (
      <Shell urgent wide workspace="dashboard">
        <EvacuationNotice notice={notice}>
          <Link className="btn btn-secondary" to={EVACUATION_PATH}>Return to check-in</Link>
        </EvacuationNotice>
        <MutualAidDashboard />
      </Shell>
    );
  }
  if (pathname !== EVACUATION_PATH) {
    const aid = dashboardRoute ? readAidSelection(search) : null;
    return <Navigate to={EVACUATION_PATH} state={aid ? { aid } : undefined} replace />;
  }
  return (
    <Shell urgent>
      <EvacuationStage key={household} notice={notice} household={household} onHouseholdChange={syncHousehold} onOpenMutualAid={openBoard} />
    </Shell>
  );
}

export default function App() {
  const { pathname } = useLocation();
  const isAdmin = pathname.startsWith("/admin");
  const dashboardRoute = Boolean(useMatch(MUTUAL_AID_PATH));
  const evacuationRoute = Boolean(useMatch(EVACUATION_PATH));
  const { notice, checkFailed } = useActiveNotice(!isAdmin && (!inDemo() || !dashboardRoute));
  if (dashboardRoute && inDemo()) return <Shell wide workspace="dashboard"><JasperDashboard /></Shell>;
  if (notice && !isAdmin && (!inDemo() || evacuationRoute)) return <ActiveEvacuation key={notice.id} notice={notice} dashboardRoute={dashboardRoute} />;
  if (notice === undefined && (dashboardRoute || evacuationRoute)) {
    return (
      <Shell>
        {checkFailed
          ? <p className="error" role="alert">We couldn’t check for an evacuation notice. Check your connection. We’ll try again automatically.</p>
          : <p role="status">Checking for an evacuation notice…</p>}
      </Shell>
    );
  }
  return (
    <Shell workspace={dashboardRoute ? "dashboard" : undefined} wide={dashboardRoute || (isAdmin && pathname !== "/admin/login")}>
    {inDemo() && notice && !isAdmin && <p className="alert" role="status">{notice.title} · <Link to={EVACUATION_PATH}>Open household check-in</Link></p>}
    <Routes>
      <Route path="/" element={<Navigate to={WELCOME_PATH} replace />} />
      <Route path={WELCOME_PATH} element={<Welcome />} />
      <Route path={MUTUAL_AID_PATH} element={<MutualAidDashboard />} />
      <Route path={SURVEY_PATH} element={<Survey />} />
      <Route path="/initialSurvey" element={<Navigate to={SURVEY_PATH} replace />} />
      <Route path="/safetyPlan" element={<SafetyPlanReview />} />
      <Route path={EVACUATION_PATH} element={inDemo() ? <section className="page">
        <h1>Evacuation check-in</h1><p>No active exercise notice applies to this household.</p>
        <Link to="/mutual-aid">Open Jasper mutual aid</Link>
      </section> : <EvacuationStage notice={EVACUATION_SCENARIO} preview />} />
      <Route path="/evacueeDashboard" element={<EvacueeDashboard notice={notice} />} />
      <Route path="/done" element={<Navigate to="/evacueeDashboard" replace />} />
      <Route path="/admin/login" element={<LoginPage />} />
      <Route path="/admin/dashboard" element={<StaffOnly><Dashboard /></StaffOnly>} />
      <Route path="/admin/requests" element={<StaffOnly><Requests /></StaffOnly>} />
      <Route path="/admin/requests/incoming" element={<StaffOnly><IncomingRequests /></StaffOnly>} />
      <Route path="/admin/status" element={<StaffOnly><RequestStatus /></StaffOnly>} />
      <Route path="/admin/send-notice" element={<IncidentOnly><SendNotice /></IncidentOnly>} />
      <Route path="/admin" element={<StaffOnly><HouseholdList /></StaffOnly>} />
      <Route path="/admin/notices" element={<StaffOnly><Notices /></StaffOnly>} />
      <Route path="/admin/households/:id" element={<StaffOnly><HouseholdDetail /></StaffOnly>} />
      <Route path="*" element={<Navigate to={WELCOME_PATH} replace />} />
    </Routes>
    </Shell>
  );
}
