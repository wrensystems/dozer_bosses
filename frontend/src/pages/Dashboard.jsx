import React, { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { getMyHousehold } from "../api/client.js";

export default function Dashboard() {
  const { user, logout } = useAuth();
  const [completed, setCompleted] = useState(null);

  useEffect(() => {
    if (user.is_staff) setCompleted(true);
    else getMyHousehold().then((h) => setCompleted(h.survey_completed)).catch(() => setCompleted(true));
  }, [user]);

  if (completed === null) return <div className="container">Loading...</div>;
  if (!completed) return <Navigate to="/survey" replace />;
  return (
    <div className="container">
      <h1>Hello, {user.username}</h1>
      <p><Link to="/survey">Review or update your pre-evacuation survey</Link></p>
      {user.is_staff && <p><Link to="/admin">Admin: households</Link></p>}
      <button onClick={logout}>Sign out</button>
    </div>
  );
}
