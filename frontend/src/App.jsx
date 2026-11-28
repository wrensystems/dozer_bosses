import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth/AuthContext.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import Survey from "./pages/onboarding/Survey.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import HouseholdList from "./pages/admin/HouseholdList.jsx";
import HouseholdDetail from "./pages/admin/HouseholdDetail.jsx";

function Protected({ children, staffOnly = false }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (staffOnly && !user.is_staff) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<Protected><Dashboard /></Protected>} />
      <Route path="/survey" element={<Protected><Survey /></Protected>} />
      <Route path="/admin" element={<Protected staffOnly><HouseholdList /></Protected>} />
      <Route path="/admin/households/:id" element={<Protected staffOnly><HouseholdDetail /></Protected>} />
    </Routes>
  );
}
