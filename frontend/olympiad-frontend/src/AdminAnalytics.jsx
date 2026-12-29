import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { AdminFinance } from "./AdminPhase1";
import GA4Dashboard from "./GA4Dashboard";
import { API, authHeaders } from "./catalogue";
import ActivityChart from "./components/ActivityChart";
import { AdminState, AdminTable, useAdminText } from "./components/AdminKit";
import { PublishingHeader } from "./components/PublishingWorkspace";

export default function AdminAnalytics() {
  const { t } = useAdminText();
  const [range, setRange] = useState("7d");
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    axios.get(`${API}/admin/analytics`, { params: { range }, headers: authHeaders() })
      .then((response) => { if (live) setData({ ...response.data, range }); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [range, version]);

  const periods = [["1d", t("24 orë", "24 hours")], ["7d", t("7 ditë", "7 days")], ["30d", t("30 ditë", "30 days")], ["90d", t("90 ditë", "90 days")], ["1y", t("1 vit", "1 year")]];
  return <div className="publishing-workspace">
    <PublishingHeader title={t("Statistikat", "Statistics")} description={t("Çfarë ndodhi në faqe gjatë periudhës që zgjedh.", "What happened on the site during the period you choose.")} />
    <div className="route-tabs admin-tabs" role="group" aria-label={t("Periudha", "Period")}>
      {periods.map(([key, label]) => <button key={key} type="button" aria-pressed={range === key} onClick={() => setRange(key)}>{label}</button>)}
    </div>
    <AdminState loading={!data && !failed} error={failed && t("Statistikat nuk u ngarkuan.", "The statistics could not be loaded.")} onRetry={() => setVersion((value) => value + 1)} />
    {data && !failed && <>
      <dl className="admin-figures">{[
        [data.new_users, t("anëtarë të rinj", "new members"), t(`${data.active_users} llogari aktive`, `${data.active_users} active accounts`)],
        [data.new_problems, t("problema të reja", "new problems"), ""],
        [data.new_forums, t("forume të reja", "new forums"), ""],
        [data.comments_per_day, t("komente në ditë", "comments a day"), t(`${data.total_comments} gjithsej`, `${data.total_comments} in total`)],
        [data.total_reports, t("raportime gjithsej", "reports in total"), t(`${data.resolved_reports} të zgjidhura`, `${data.resolved_reports} resolved`)],
      ].map(([value, label, note]) => <div key={label}><dt>{label}</dt><dd>{value}</dd>{note && <dd>{note}</dd>}</div>)}</dl>
      {data.series?.length > 0 && <ActivityChart series={data.series} range={data.range} />}
      <div className="admin-overview">
        <section>
          <header><h2>{t("Anëtarët më aktivë", "Most active members")}</h2></header>
          {data.top_users?.length ? <AdminTable label={t("Anëtarët më aktivë", "Most active members")} head={[t("Anëtari", "Member"), t("Problema", "Problems"), t("Komente", "Comments")]}
            rows={data.top_users.map((user) => ({ key: user.id, cells: [<Link to={`/user/${encodeURIComponent(user.username)}`}><strong>{user.username}</strong></Link>, user.problems_count, user.comments_count] }))} />
            : <p className="admin-empty">{t("Askush nuk shtoi problema a komente në këtë periudhë.", "Nobody added problems or comments in this period.")}</p>}
        </section>
        <section>
          <header><h2>{t("Forumet më aktive", "Most active forums")}</h2></header>
          {data.popular_forums?.length ? <AdminTable label={t("Forumet më aktive", "Most active forums")} head={[t("Forumi", "Forum"), t("Anëtarë", "Members"), t("Mesazhe të reja", "New messages")]}
            rows={data.popular_forums.map((forum) => ({ key: forum.id, cells: [<Link to={`/forum/${forum.id}`}><strong>{forum.name}</strong></Link>, forum.member_count, forum.recent_activity || 0] }))} />
            : <p className="admin-empty">{t("Nuk ka ende forume.", "There are no forums yet.")}</p>}
        </section>
      </div>
      <GA4Dashboard range={range} />
      <AdminFinance />
      <section className="publishing-section"><header><h2>{t("Serveri", "Server")}</h2></header>
        <dl className="publishing-health"><div><dt>{t("Përgjigjja e bazës së të dhënave", "Database response")}</dt><dd>{data.db_response_time != null ? `${data.db_response_time} ms` : t("Nuk u mat", "Not measured")}</dd></div>
          <div><dt>{t("Hapësira e përdorur", "Storage used")}</dt><dd>{data.storage_usage && !data.storage_usage.startsWith("N/A") ? data.storage_usage : t("Nuk u mat", "Not measured")}</dd></div></dl></section>
    </>}
  </div>;
}
