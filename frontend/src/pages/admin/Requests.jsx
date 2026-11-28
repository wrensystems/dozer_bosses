import React from "react";
import { Link } from "../../utils/scenarioRouter.jsx";

export default function Requests() {
  return (
    <div className="page">
      <h1>Requests</h1>
      <div className="dashboard-buttons">
        <Link className="btn btn-primary dashboard-btn" to="/admin/requests/incoming">Incoming</Link>
        <Link className="btn btn-primary dashboard-btn" to="/admin/status">Status</Link>
      </div>
    </div>
  );
}
