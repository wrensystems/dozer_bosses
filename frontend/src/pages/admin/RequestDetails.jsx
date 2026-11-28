import React from "react";

export default function RequestDetails({ request }) {
  return (
    <div className="request-details-wrapper">
      {(request.status === "Approved" || request.status === "In progress") && request.priority && (
        <div className="priority-box">
          <span className={`priority-label priority-${request.priority}`}>
            {request.priority.charAt(0).toUpperCase() + request.priority.slice(1)}
          </span>
        </div>
      )}
      {request.status === "Resolved" && (
        <div className="priority-box">
          <span className="priority-label status-done">Done</span>
        </div>
      )}
      <span><strong>Category:</strong> {request.category}</span>
      <span><strong>Location:</strong> {request.location}</span>
      <span><strong>Description:</strong> {request.description}</span>
    </div>
  );
}
