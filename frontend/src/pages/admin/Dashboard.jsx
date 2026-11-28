import React from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext.jsx";

export default function Dashboard() {
  const { user, logout } = useAuth();

  return (
    <div className="page">
      <h1>Admin Dashboard</h1>
      <div className="dashboard-buttons">
        {user?.role === "incident" && (
          <Link className="btn btn-primary dashboard-btn" to="/admin/notices">
            Send Notice
          </Link>
        )}
        <Link className="btn btn-primary dashboard-btn" to="/mutual-aid">
          Requests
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
      <div className="actions">
        <button className="btn btn-secondary" onClick={logout}>Sign out</button>
      </div>
    </div>
  );
}
