import React, { useCallback } from "react";
import { Link as RouterLink, Navigate as RouterNavigate, useNavigate as useRouterNavigate } from "react-router-dom";
import { scenarioPath } from "./scenario.js";

export { Route, Routes, useLocation, useMatch, useParams } from "react-router-dom";
export const Link = ({ to, ...props }) => <RouterLink to={scenarioPath(to)} {...props} />;
export const Navigate = ({ to, ...props }) => <RouterNavigate to={scenarioPath(to)} {...props} />;
export function useNavigate() {
  const navigate = useRouterNavigate();
  return useCallback((to, options) => navigate(scenarioPath(to), options), [navigate]);
}
