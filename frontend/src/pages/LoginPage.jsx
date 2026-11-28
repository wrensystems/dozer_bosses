import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";

export default function LoginPage() {
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ username: "", email: "", password: "" });
  const [error, setError] = useState("");

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    try {
      const user =
        mode === "login"
          ? await login(form.username, form.password)
          : await register(form.username, form.email, form.password);
      navigate(user.is_staff ? "/admin" : "/survey");
    } catch {
      setError("Could not sign in. Check your details and try again.");
    }
  };

  return (
    <form className="container" onSubmit={submit}>
      <h1>{mode === "login" ? "Sign in" : "Create account"}</h1>
      <label>Username<input value={form.username} onChange={set("username")} required /></label>
      {mode === "register" && (
        <label>Email<input type="email" value={form.email} onChange={set("email")} /></label>
      )}
      <label>Password<input type="password" value={form.password} onChange={set("password")} required /></label>
      {error && <p className="error">{error}</p>}
      <button type="submit">{mode === "login" ? "Sign in" : "Register"}</button>
      <button type="button" onClick={() => setMode(mode === "login" ? "register" : "login")}>
        {mode === "login" ? "Need an account?" : "Have an account?"}
      </button>
    </form>
  );
}
