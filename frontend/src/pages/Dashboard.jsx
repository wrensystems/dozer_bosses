import React from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";

export default function Dashboard() {
  const { user, logout } = useAuth();
  return (
    <div className="container">
      <h1>Hello, {user.username}</h1>
      <p><Link to="/survey">Review or update your pre-evacuation survey</Link></p>
      {user.is_staff && <p><Link to="/admin">Admin: households</Link></p>}
      <button onClick={logout}>Sign out</button>
    </div>
  );
}
