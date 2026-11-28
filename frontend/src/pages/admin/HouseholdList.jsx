import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { listHouseholds } from "../../api/client.js";

export default function HouseholdList() {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    listHouseholds().then(setRows).catch(() => setError("Could not load households."));
  }, []);

  return (
    <div className="container wide">
      <h1>Registered households</h1>
      {error && <p className="error">{error}</p>}
      <table>
        <thead>
          <tr><th>User</th><th>Contact</th><th>Address</th><th>Members</th><th>Dependents</th><th>Survey</th></tr>
        </thead>
        <tbody>
          {rows.map((h) => (
            <tr key={h.id}>
              <td><Link to={`/admin/households/${h.id}`}>{h.username}</Link></td>
              <td>{h.contact_name} {h.phone}</td>
              <td>{h.street_address}, {h.city}</td>
              <td>{h.member_count}</td>
              <td>{h.dependent_count}</td>
              <td>{h.survey_completed ? "Complete" : "Incomplete"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
