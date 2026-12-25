import React from "react";
import { useNavigate } from "react-router-dom";
import Layout from "./Layout";
import SiteFooter from "./SiteFooter";
import { useLanguage } from "../context/LanguageContext";
import "../routePages.css";

/** Redesigned page: navigation, full-width content and the footer. */
export default function RoutePage({ className = "", children }) {
  return <Layout isFullWidth className={`route-page ${className}`.trim()}>{children}<SiteFooter /></Layout>;
}

/** Goes back in the browser history, or to `to` when the page was opened directly. */
export function BackLink({ to, children }) {
  const { lang } = useLanguage();
  const navigate = useNavigate();
  return <button type="button" className="route-back" onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate(to))}>
    {children || (lang === "sq" ? "Kthehu" : "Back")}
  </button>;
}
