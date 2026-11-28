import React, { useEffect, useState } from "react";
import { Link } from "../../utils/scenarioRouter.jsx";
import { useAuth } from "../../auth/AuthContext.jsx";
import { listHouseholds } from "../../api/client.js";

export default function HouseholdList() {
  const { logout } = useAuth();
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    listHouseholds().then(setRows).catch(() => setError("Could not load households."));
  }, []);

  return (
    <div className="page">
      <h1>Registered households</h1>
      <div className="actions">
      <Link className="btn btn-primary" to="/admin/notices">Evacuation notices</Link>
      <button className="btn btn-secondary" onClick={logout}>Sign out</button>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="table-wrap"><table>
        <thead>
          <tr><th>Household</th><th>Contact</th><th>Address</th><th>Members</th><th>Dependents</th><th>Survey</th></tr>
        </thead>
        <tbody>
          {rows.map((h) => (
            <tr key={h.id}>
              <td><Link to={`/admin/households/${h.id}`}>Household #{h.id}</Link></td>
              <td>{h.contact_name} {h.phone}</td>
              <td>{h.street_address}, {h.city}</td>
              <td>{h.member_count}</td>
              <td>{h.dependent_count}</td>
              <td>{h.survey_completed ? "Complete" : "Incomplete"}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </div>
  );
}
