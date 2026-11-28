import React, { createContext, useContext, useState } from "react";
import * as client from "../api/client.js";

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const raw = localStorage.getItem("evac_user");
    return raw ? JSON.parse(raw) : null;
  });

  const finish = ({ token, user: u }) => {
    client.setToken(token);
    localStorage.setItem("evac_user", JSON.stringify(u));
    setUser(u);
    return u;
  };

  const value = {
    user,
    login: async (username, password) => finish(await client.login(username, password)),
    register: async (username, email, password) =>
      finish(await client.register(username, email, password)),
    logout: () => {
      client.setToken(null);
      localStorage.removeItem("evac_user");
      setUser(null);
    },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
