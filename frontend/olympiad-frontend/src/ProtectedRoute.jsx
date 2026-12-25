import {loginIntent} from "./navigation";
import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import AnimatedLoader from "./components/AnimatedLoader";
import { useLanguage } from "./context/LanguageContext";
import { useAuth } from "./context/AuthContext";

function CheckingSession() {
  const { lang } = useLanguage();
  return (
    <AnimatedLoader
      type="verify"
      message={lang === "sq" ? "Duke u hapur…" : "Opening…"}
      size="large"
    />
  );
}

/** A page for members and visitors alike. It opens once we know which of the two is reading. */
export function OpenRoute({ children }) {
  const { authLoading } = useAuth();
  return authLoading ? <CheckingSession /> : children;
}

function ProtectedRoute({ children }) {
  const { currentUser, authLoading } = useAuth();
  const location = useLocation();

  if (authLoading) return <CheckingSession />;

  if (!currentUser) {
    return (
      <Navigate
        to="/login"
        replace
        state={loginIntent(location.pathname + location.search + location.hash)}
      />
    );
  }

  return children;
}

export default ProtectedRoute;
