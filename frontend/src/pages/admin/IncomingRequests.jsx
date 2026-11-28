import React, { useEffect, useRef, useState } from "react";

const sampleRequests = [
  {
    category: "Transportation",
    location: "Northside Community Centre",
    description: "A household needs a ride to the evacuation centre.",
  },
  {
    category: "Water",
    location: "Westside Shelter",
    description: "Bottled water is needed at the shelter.",
  },
  {
    category: "Other",
    location: "Eastside Community Centre",
    description: "A family needs temporary care for their pets.",
  },
  {
    category: "Shelter",
    location: "Riverside Community Hall",
    description: "A family is looking for a place to stay overnight.",
  },
  {
    category: "Food",
    location: "Westside Shelter",
    description: "The shelter needs meals for arriving families.",
  },
  {
    category: "Medication",
    location: "Northside Community Centre",
    description: "A resident needs help obtaining essential medication.",
  },
  {
    category: "Gas",
    location: "Southside Library",
    description: "A household needs fuel to travel to the shelter.",
  },
  {
    category: "Bathroom access",
    location: "Riverside Community Hall",
    description: "An evacuated family needs access to a bathroom.",
  },
];

function RequestDetails({ request }) {
  return (
    <>
      <span><strong>Category:</strong> {request.category}</span>
      <span><strong>Location:</strong> {request.location}</span>
      <span><strong>Description:</strong> {request.description}</span>
    </>
  );
}

function RequestDialog({ request, onClose, onDecision }) {
  const dialogRef = useRef(null);
  const [priority, setPriority] = useState("");
  const [error, setError] = useState(false);

  useEffect(() => {
    dialogRef.current.showModal();
  }, []);

  const decide = () => {
    if (!priority) {
      setError(true);
      return;
    }
    onDecision();
  };

  return (
    <dialog ref={dialogRef} className="help-panel request-dialog" aria-labelledby="request-dialog-title" onCancel={onClose}>
      <h2 id="request-dialog-title">Request details</h2>
      <div className="request-details"><RequestDetails request={request} /></div>
      <label>Priority
        <select value={priority} autoFocus aria-invalid={error} aria-describedby={error ? "priority-error" : undefined} onChange={(e) => {
          setPriority(e.target.value);
          if (e.target.value) setError(false);
        }}>
          <option value="">Select a priority</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
      </label>
      {error && <p className="error" id="priority-error" role="alert">Select a priority before approving or rejecting.</p>}
      <div className="actions">
        <button type="button" className="btn btn-danger" onClick={decide}>Reject</button>
        <button type="button" className="btn btn-primary" onClick={decide}>Approve</button>
        <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
      </div>
    </dialog>
  );
}

export default function IncomingRequests() {
  const [requests, setRequests] = useState(sampleRequests);
  const [selected, setSelected] = useState(null);

  return (
    <div className="page">
      <h1>Incoming Requests</h1>
      <p className="muted">Sample requests</p>
      <ul className="incoming-requests">
        {requests.map((request) => (
          <li className="incoming-request" key={request.description}>
            <button type="button" className="card incoming-request-button request-details" aria-haspopup="dialog" onClick={() => setSelected(request)}>
              <RequestDetails request={request} />
            </button>
          </li>
        ))}
      </ul>
      {selected && (
        <RequestDialog
          request={selected}
          onClose={() => setSelected(null)}
          onDecision={() => {
            setRequests((current) => current.filter((request) => request !== selected));
            setSelected(null);
          }}
        />
      )}
    </div>
  );
}
