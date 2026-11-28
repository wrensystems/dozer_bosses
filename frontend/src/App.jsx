import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth/AuthContext.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import Survey from "./pages/onboarding/Survey.jsx";
import Done from "./pages/Done.jsx";
import HouseholdList from "./pages/admin/HouseholdList.jsx";
import HouseholdDetail from "./pages/admin/HouseholdDetail.jsx";

function StaffOnly({ children }) {
  const { user } = useAuth();
  return user?.is_staff ? children : <Navigate to="/admin/login" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Survey />} />
      <Route path="/done" element={<Done />} />
      <Route path="/admin/login" element={<LoginPage />} />
      <Route path="/admin" element={<StaffOnly><HouseholdList /></StaffOnly>} />
      <Route path="/admin/households/:id" element={<StaffOnly><HouseholdDetail /></StaffOnly>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
