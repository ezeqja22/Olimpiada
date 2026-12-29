import React from "react";
import { Link } from "react-router-dom";
import { openAnalyticsChoice, useAnalytics } from "../analytics";
import { useLanguage } from "../context/LanguageContext";

export default function SiteFooter({ siteName }) {
  const { lang } = useLanguage(), sq = lang === "sq";
  const { id } = useAnalytics();
  return <footer className="site-footer"><div className="route-wrap">
    <Link className="site-footer-brand" to="/homepage">{siteName || "Olimpiada"}</Link>
    <nav aria-label={sq ? "Lidhje ndihmëse" : "Helpful links"}>
      <Link to="/learning">{sq ? "Mësimi" : "Learning"}</Link>
      <Link to="/library">{sq ? "Biblioteka online" : "Online library"}</Link>
      <Link to="/faq">{sq ? "Pyetje të shpeshta" : "FAQ"}</Link>
      <Link to="/support">{sq ? "Ndihmë" : "Support"}</Link>
      <Link to="/tutoring">{sq ? "Seanca individuale" : "Tutoring"}</Link>
      <Link to="/teacher/apply">{sq ? "Bëhu mësues" : "Become a teacher"}</Link>
      {id && <button type="button" onClick={openAnalyticsChoice}>{sq ? "Zgjedhja për statistikat" : "Statistics choice"}</button>}
    </nav>
    <small>© {new Date().getFullYear()} Olimpiada.al</small>
  </div></footer>;
}
