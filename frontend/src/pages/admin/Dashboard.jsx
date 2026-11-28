import React from "react";
import { Link } from "../../utils/scenarioRouter.jsx";
import MutualAidOverview from "./MutualAidOverview.jsx";
import { useAuth } from "../../auth/AuthContext.jsx";

export default function Dashboard() {
  const { user, logout } = useAuth();

  return (
    <div className="page">
      <h1>Admin Dashboard</h1>
      {user?.is_incident_commander && (
        <Link className="btn btn-primary send-notice-bar" to="/admin/send-notice">
          Send Notice
        </Link>
      )}
      <div className="dashboard-buttons">
        <Link className="btn btn-primary dashboard-btn" to="/mutual-aid">
          Requests
        </Link>
        <Link className="btn btn-primary dashboard-btn" to="/admin/requests">
          Sample requests
        </Link>
        <Link className="btn btn-primary dashboard-btn" to="/admin">
          Users
        </Link>
        <Link className="btn btn-primary dashboard-btn" to="/admin/notices">
          Announcements
        </Link>
        <a className="btn btn-primary dashboard-btn" href="https://github.com/hackathon-white-crab-70/dozer_bosses#readme">
          Documentation
        </a>
      </div>
      {user?.is_incident_commander && <MutualAidOverview />}
      <div className="actions">
        <button className="btn btn-secondary" onClick={logout}>Sign out</button>
      </div>
    </div>
  );
}
