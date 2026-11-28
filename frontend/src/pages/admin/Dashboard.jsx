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
          <Link className="btn btn-primary dashboard-btn" to="/admin/send-notice">
            Send Notice
          </Link>
        )}
        <Link className="btn btn-primary dashboard-btn" to="/admin/requests">
          Requests
        </Link>
        <Link className="btn btn-primary dashboard-btn" to="/admin/users">
          Users
        </Link>
        <Link className="btn btn-primary dashboard-btn" to="/admin/announcements">
          Announcements
        </Link>
        <Link className="btn btn-primary dashboard-btn" to="/admin/documentation">
          Documentation
        </Link>
      </div>
      <div className="actions">
        <button className="btn btn-secondary" onClick={logout}>Sign out</button>
      </div>
    </div>
  );
}
