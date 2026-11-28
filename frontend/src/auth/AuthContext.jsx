import { storageKey } from "../utils/scenario.js";
import React, { createContext, useContext, useState } from "react";
import * as client from "../api/client.js";

// Only used for the admin (staff) side; residents are anonymous.
const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const raw = localStorage.getItem(storageKey("evac_user"));
    return raw ? JSON.parse(raw) : null;
  });

  const value = {
    user,
    login: async (username, password, role) => {
      const { token, user: u } = await client.login(username, password);
      const signedInUser = { ...u, role };
      client.setToken(token);
      localStorage.setItem(storageKey("evac_user"), JSON.stringify(signedInUser));
      setUser(signedInUser);
      return signedInUser;
    },
    logout: () => {
      client.setToken(null);
      localStorage.removeItem(storageKey("evac_user"));
      setUser(null);
    },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
