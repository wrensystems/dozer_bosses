import React, { useState } from "react";
import RequestDetails from "./RequestDetails.jsx";

const statuses = ["Approved", "In progress", "Resolved"];
const sampleRequests = [
  { status: "Approved", category: "Food", location: "Westside Shelter", description: "Meals are needed for arriving families.", priority: "high" },
  { status: "Approved", category: "Water", location: "Northside Community Centre", description: "Bottled water is needed for residents.", priority: "medium" },
  { status: "Approved", category: "Shelter", location: "Riverside Community Hall", description: "A family needs a place to stay overnight.", priority: "high" },
  { status: "In progress", category: "Transportation", location: "Southside Library", description: "A resident needs a ride to the shelter.", priority: "low" },
  { status: "In progress", category: "Gas", location: "Eastside Community Centre", description: "A household needs fuel for evacuation.", priority: "medium" },
  { status: "In progress", category: "Medication", location: "Westside Shelter", description: "A resident needs help obtaining medication.", priority: "high" },
  { status: "Resolved", category: "Bathroom access", location: "Riverside Community Hall", description: "An evacuated family needed access to a bathroom." },
  { status: "Resolved", category: "Internet access", location: "Southside Library", description: "A resident needed internet access to contact family." },
  { status: "Resolved", category: "Other", location: "Eastside Community Centre", description: "A family needed temporary care for their pets." },
];

export default function RequestStatus() {
  const [selected, setSelected] = useState("Approved");

  return (
    <div className="page">
      <h1>Status of Requests</h1>
      <div className="actions" role="group" aria-label="Filter by status">
        {statuses.map((status) => (
          <button
            key={status}
            type="button"
            className={`btn ${selected === status ? "btn-primary" : "btn-secondary"}`}
            aria-pressed={selected === status}
            onClick={() => setSelected(status)}
          >
            {status}
          </button>
        ))}
      </div>
      <p className="muted">Sample requests</p>
      <ul className="request-list">
        {sampleRequests.filter((request) => request.status === selected).map((request) => (
          <li className="card request-list-item request-details" key={request.description}>
            <RequestDetails request={request} />
          </li>
        ))}
      </ul>
    </div>
  );
}
