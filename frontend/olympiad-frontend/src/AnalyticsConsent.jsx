import React, { useEffect } from "react";
import axios from "axios";
import { useLocation } from "react-router-dom";
import { chooseAnalytics, countVisit, setAnalyticsId, useAnalytics } from "./analytics";
import { API } from "./catalogue";
import { useLanguage } from "./context/LanguageContext";

/** Asks before any visit is counted, and counts pages only after a yes. The footer opens the question again. */
export default function AnalyticsConsent() {
  const { id, choice, asking } = useAnalytics();
  const { lang } = useLanguage(), sq = lang === "sq";
  const { pathname, search } = useLocation();
  useEffect(() => { axios.get(`${API}/site-info`).then(({ data }) => setAnalyticsId(data.ga4_measurement_id)).catch(() => {}); }, []);
  useEffect(() => { if (id && choice === "granted") countVisit(id, { pathname, search }); }, [id, choice, pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!id || (choice && !asking)) return null;
  return <aside className="analytics-choice" role="region" aria-labelledby="analytics-choice-title">
    <h2 id="analytics-choice-title">{sq ? "Të numërojmë vizitën tënde?" : "May we count your visit?"}</h2>
    <p>{sq ? "Me lejen tënde, Google Analytics vendos cookies dhe na tregon cilat faqe hapen, nga cili vend dhe me çfarë pajisjeje. Emrin, emailin dhe fjalët që kërkon nuk ia dërgojmë. Faqja punon njësoj edhe nëse refuzon."
      : "If you agree, Google Analytics sets cookies and shows us which pages are opened, from which country and on what kind of device. We do not send it your name, email or searches. The site works the same if you refuse."}</p>
    <div>
      <button type="button" className="route-button" onClick={() => chooseAnalytics("granted")}>{sq ? "Pranoj" : "Accept"}</button>
      <button type="button" className="route-button" onClick={() => chooseAnalytics("denied")}>{sq ? "Refuzoj" : "Refuse"}</button>
    </div>
  </aside>;
}
