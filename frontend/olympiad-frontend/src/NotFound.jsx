import React from "react";
import { Link } from "react-router-dom";
import Layout from "./components/Layout";
import { useLanguage } from "./context/LanguageContext";
import "./routePages.css";
import "./NotFound.css";

export default function NotFound() {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  return <Layout isFullWidth onSun className="route-page lost-page">
    <div className="route-wrap">
      <h1>{t("Këtu mbaron shtegu", "The trail ends here")}</h1>
      <p>{t("Kjo faqe nuk ekziston ose është zhvendosur.", "This page does not exist or has moved.")}</p>
      <Link className="route-button" to="/homepage">{t("Kthehu në fillim", "Back to the start")}</Link>
    </div>
    <svg viewBox="0 0 1440 560" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      <path d="M0 330 240 210 460 320 760 170 1040 310 1260 200 1440 290V560H0Z" fill="#e2b567" />
      <path d="M0 420Q360 330 720 410T1440 380V560H0Z" fill="#8fae84" />
      <path d="M0 500Q400 440 800 490T1440 480V560H0Z" fill="#123c2f" />
      <path d="M0 545Q300 480 560 500T705 478" fill="none" stroke="#f5cf7a" strokeWidth="8" strokeDasharray="20 14" />
      <path d="M728 190h22v300h-22Z" fill="#a87b3c" />
      <path d="M139 500 180 330 221 500ZM244 495 270 385 296 495ZM1134 500 1180 310 1226 500ZM1259 498 1290 368 1321 498Z" fill="#123c2f" />
    </svg>
    <nav aria-label={t("Rrugë të tjera", "Other ways")}>
      <Link to="/feed">{t("Probleme", "Problems")}</Link>
      <Link to="/forums">{t("Forumet", "Forums")}</Link>
    </nav>
  </Layout>;
}
