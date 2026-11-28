import React from "react";
import { Link } from "react-router-dom";

export default function Requests() {
  return (
    <div className="page">
      <h1>Requests</h1>
      <div className="dashboard-buttons">
        <Link className="btn btn-primary dashboard-btn" to="/admin/requests/incoming">Incoming</Link>
        <button className="btn btn-primary dashboard-btn" type="button" disabled>Status</button>
      </div>
    </div>
  );
}
