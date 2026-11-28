import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";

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
    <form className="container" onSubmit={submit}>
      <h1>Admin sign in</h1>
      <label>Username<input value={form.username} onChange={set("username")} required /></label>
      <label>Password<input type="password" value={form.password} onChange={set("password")} required /></label>
      {error && <p className="error">{error}</p>}
      <button type="submit">Sign in</button>
    </form>
  );
}
