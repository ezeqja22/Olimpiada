import React, { useEffect, useState } from "react";
import axios from "axios";
import { API, authHeaders } from "./catalogue";
import { useAdminText } from "./components/AdminKit";

/** Visits over the last 30 days, when the server is connected to Google Analytics. */
export default function GA4Dashboard() {
  const { t } = useAdminText();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    axios.get(`${API}/access/admin/ga4`, { headers: authHeaders() }).then((response) => setData(response.data)).catch(() => setFailed(true));
  }, []);
  return <section className="publishing-section">
    <header><h2>{t("Vizitat, 30 ditët e fundit", "Visits, last 30 days")}</h2></header>
    {failed ? <p className="route-error">{t("Google Analytics nuk u përgjigj.", "Google Analytics did not answer.")}</p>
      : !data ? <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>
        : data.configured ? <dl className="publishing-health">{[
          [t("Vizitorë aktivë", "Active visitors"), data.active_users], [t("Vizita", "Sessions"), data.sessions],
          [t("Faqe të hapura", "Page views"), data.page_views], [t("Vizitorë të rinj", "New visitors"), data.new_users],
        ].map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
          : <p>{t("Google Analytics nuk është lidhur ende. Serverit i duhen GA4_PROPERTY_ID dhe GA4_SERVICE_ACCOUNT_JSON, dhe llogaria e shërbimit duhet të ketë të drejtë leximi.", "Google Analytics is not connected yet. The server needs GA4_PROPERTY_ID and GA4_SERVICE_ACCOUNT_JSON, and the service account needs read access.")}</p>}
    <a className="route-link" href="https://analytics.google.com/analytics/web/" target="_blank" rel="noopener noreferrer">{t("Hap Google Analytics", "Open Google Analytics")}</a>
  </section>;
}
