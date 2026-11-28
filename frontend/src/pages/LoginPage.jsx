import { inDemo } from "../utils/scenario.js";
import React, { useState } from "react";
import { useNavigate } from "../utils/scenarioRouter.jsx";
import { useAuth } from "../auth/AuthContext.jsx";

// Admin-only sign in, using the entry-page styling.
export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: "", password: "" });
  const [role, setRole] = useState("");
  const [error, setError] = useState("");

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    try {
      const user = await login(form.username, form.password, role);
      if (user.is_staff) navigate("/admin/dashboard");
      else setError("This account is not an administrator.");
    } catch {
      setError("Could not sign in. Check your details and try again.");
    }
  };

  return (
    <>
      <div className="entry-intro">
        <span className="entry-eyebrow">Administrators</span>
        <h1>Admin sign in</h1>
        <p>Sign in to review households and manage evacuation notices.</p>
      </div>
      {inDemo() && <p>Exercise commander sign-in: <b>jasper-commander</b> / <b>jasper-exercise</b>.</p>}
      <form className="entry-form" onSubmit={submit}>
        <label>Role
          <select value={role} onChange={(e) => {
            setRole(e.target.value);
            setForm({ ...form, username: "" });
          }} required>
            <option value="">Select a role</option>
            <option value="government">Government Official</option>
            <option value="incident">Incident Commander</option>
            <option value="community">Community Leader</option>
          </select>
        </label>
        {role && <label>
          {role === "government" ? "ID" : role === "incident" ? "Employee/unit ID" : "Name"}
          <input value={form.username} onChange={set("username")} required />
        </label>}
        {role === "community" && <label>Identification Card<input type="file" /></label>}
        <label>Password<input type="password" value={form.password} onChange={set("password")} required /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button type="submit" className="btn btn-primary">Sign in</button>
      </form>
    </>
  );
}
