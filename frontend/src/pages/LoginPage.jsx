import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";

// Admin-only sign in, using the entry-page styling.
export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: "", password: "" });
  const [error, setError] = useState("");

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    try {
      const user = await login(form.username, form.password);
      if (user.is_staff) navigate("/admin");
      else setError("This account is not an administrator.");
    } catch {
      setError("Could not sign in. Check your details and try again.");
    }
  };

  return (
    <main className="entry-page">
      <header className="entry-header">
        <div className="entry-brand">
          <span className="entry-brand-mark" aria-hidden="true">+</span>
          <span>Evacuation Planner</span>
        </div>
        <span className="entry-header-label">A little more prepared.</span>
      </header>

      <section className="entry-content">
        <div className="entry-intro">
          <span className="entry-eyebrow">Administrators</span>
          <h1>Admin sign in</h1>
          <p>Sign in to review households and manage evacuation notices.</p>
        </div>
        <form className="entry-form" onSubmit={submit}>
          <label>Username<input value={form.username} onChange={set("username")} required /></label>
          <label>Password<input type="password" value={form.password} onChange={set("password")} required /></label>
          {error && <p className="error">{error}</p>}
          <button type="submit" className="entry-button entry-button-admin">Sign in</button>
        </form>
      </section>

      <footer className="entry-footer">
        <span>EVACUATION PLANNER</span>
        <span>Prepared together.</span>
      </footer>
    </main>
  );
}
