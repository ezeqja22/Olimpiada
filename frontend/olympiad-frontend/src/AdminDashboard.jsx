import React, { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import axios from "axios";
import { API, authHeaders } from "./catalogue";
import { AdminState, AdminStatus, AdminTable, useAdminText } from "./components/AdminKit";
import { PublishingHeader } from "./components/PublishingWorkspace";
import { adminLabel, adminRoleLabel, visibleAdminGroups } from "./adminNavigation";
import { shortDate, timeAgo, utcMillis } from "./dates";
import { dashboardWeeks, calendarDate } from "./weeklyCalendar";
import { reasonLabel, reportSubject } from "./reportText";

export function AdminDirectory({ role }) {
  const { lang, t } = useAdminText();
  const [query, setQuery] = useState("");
  const groups = visibleAdminGroups(role, query);
  return <section className="administration-tools-directory" aria-labelledby="admin-directory-title">
    <header>
      <h2 id="admin-directory-title">{t("Mjetet e administrimit", "Administration tools")}</h2>
      <label className="route-field">{t("Kërko seksionet", "Find a section")}
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
          placeholder={t("p.sh. Olimpiadat, biblioteka", "e.g. Olympiads, library")} />
      </label>
    </header>
    {groups.length ? <div className="admin-directory-groups">
      {groups.map((group) => <section key={group.id}>
        <h3>{adminLabel(group, lang)}</h3>
        {group.items.map((item) => <Link key={item.path} to={item.path}>{adminLabel(item, lang)}</Link>)}
      </section>)}
    </div> : <p role="status">{t("Nuk u gjet asnjë seksion.", "No matching sections.")}</p>}
  </section>;
}

const weekStatus = (status, t) => ({
  scheduled: t("E programuar", "Scheduled"), open: t("E hapur", "Open"),
  closed: t("Pret vlerësimin", "Needs grading"), published: t("E publikuar", "Published"),
})[status] || status;

/** Reads a list the panel can do without: a moderator may not open it, and a failure must not hide the rest. */
const readList = (path, params) => axios.get(API + path, { headers: authHeaders(), params })
  .then(({ data }) => (Array.isArray(data) ? data : data?.reports || [])).catch(() => null);

export default function AdminDashboard() {
  const { lang, t } = useAdminText();
  const { role } = useOutletContext() || {};
  const [data, setData] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(false);
    const [stats, reports, teachers, tickets, weeks] = await Promise.all([
      axios.get(`${API}/admin/dashboard`, { headers: authHeaders() }).then((response) => response.data).catch(() => null),
      readList("/admin/reports", { status: "pending", limit: 5 }),
      readList("/experience/admin/teachers"),
      readList("/experience/admin/tickets"),
      readList("/core/weekly/admin/queue", { compact: true }),
    ]);
    setData({ stats, reports, teachers, tickets, weeks });
    setError(!stats);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const { stats, reports, teachers, tickets, weeks } = data;
  const count = (rows, status) => rows?.filter((row) => row.status === status).length;
  const waiting = stats ? [
    [stats.reports.pending, t("raportime të hapura", "open reports"), "/admin/reports"],
    [count(teachers, "pending"), t("aplikime mësuesish", "teacher applications"), "/admin/teachers"],
    [count(tickets, "open"), t("mesazhe në suport", "support messages"), "/admin/support"],
    [count(weeks, "closed"), t("sfida për t'u vlerësuar", "challenges to grade"), "/admin/weekly"],
    [stats.pending_forums || undefined, t("forume në pritje", "forums to approve"), "/admin/forums"],
  ].filter(([value]) => value !== undefined) : [];

  return <div className="publishing-workspace">
    <PublishingHeader title={t("Paneli kryesor", "Dashboard")} />
    <AdminState loading={loading} loadingText={t("Duke ngarkuar statistikat…", "Loading statistics…")} onRetry={load}
      error={error && t("Statistikat nuk u ngarkuan. Mjetet e administrimit punojnë ende.", "Statistics could not be loaded. The administration tools still work.")} />
    {stats && <>
      <nav className="admin-waiting" aria-label={t("Çfarë pret përgjigje", "Waiting for an answer")}>
        {waiting.map(([value, label, path]) => <Link key={path} to={path}><strong>{value}</strong>{label}</Link>)}
      </nav>
      <div className="admin-overview">
        <section>
          <header><h2>{t("Raportimet", "Reports")}</h2><Link className="route-link" to="/admin/reports">{t("Të gjitha raportimet", "All reports")}</Link></header>
          {reports?.length ? <AdminTable label={t("Raportimet e hapura", "Open reports")} head={[t("Përmbajtja", "Content"), t("Arsyeja", "Reason"), t("Raportuar", "Reported")]}
            rows={reports.map((report) => ({ key: report.id, cells: [
              <Link to={`/admin/reports?open=${report.id}`}><strong>{reportSubject(report, t)}</strong></Link>, reasonLabel(report.reason, t), timeAgo(report.created_at, lang),
            ] }))} /> : <p className="admin-empty">{t("Asnjë raportim nuk pret përgjigje.", "No report is waiting for an answer.")}</p>}
        </section>
        {weeks && <section>
          <header><h2>{t("Problema e javës", "Problem of the week")}</h2><Link className="route-link" to="/admin/weekly">{t("Programo sfidën", "Schedule a challenge")}</Link></header>
          {weeks.length ? <AdminTable label={t("Problema e javës", "Problem of the week")} head={[t("Java", "Week"), t("Problema", "Problem"), t("Gjendja", "Status")]}
            rows={dashboardWeeks(weeks).slice(0, 4).map((week) => ({ key: week.id, cells: [
              shortDate(calendarDate(week.week_date), lang), <Link to={`/problem/${week.problem_id}`}>{week.problem_title || t(`Problema ${week.problem_id}`, `Problem ${week.problem_id}`)}</Link>,
              <AdminStatus tone={week.status === "closed" ? "wait" : undefined}>{weekStatus(week.status, t)}</AdminStatus>,
            ] }))} /> : <p className="admin-empty">{t("Nuk ka sfida të programuara.", "No challenges are scheduled.")}</p>}
        </section>}
        <section>
          <header><h2>{t("Anëtarët e rinj", "New members")}</h2><Link className="route-link" to="/admin/users">{t("Të gjithë anëtarët", "All members")}</Link></header>
          {stats.recent_users.length ? <AdminTable label={t("Anëtarët e rinj", "New members")} head={[t("Anëtari", "Member"), t("Roli", "Role"), t("Regjistruar", "Joined")]}
            rows={stats.recent_users.map((user) => ({ key: user.id, cells: [
              <><Link to={`/user/${encodeURIComponent(user.username)}`}><strong>{user.username}</strong></Link><small>{user.email}</small></>,
              adminRoleLabel(user.role, lang), shortDate(utcMillis(user.created_at), lang),
            ] }))} /> : <p className="admin-empty">{t("Nuk ka anëtarë të rinj.", "No new members.")}</p>}
        </section>
        <section className="admin-totals">
          <h2>{t("Faqja sot", "The site today")}</h2>
          <dl>{[
            [t("Anëtarë", "Members"), stats.users.total, t(`${stats.users.new_today} të rinj sot`, `${stats.users.new_today} new today`)],
            [t("Problema", "Problems"), stats.problems.total, t(`${stats.problems.new_today} të reja sot`, `${stats.problems.new_today} new today`)],
            [t("Forume", "Forums"), stats.forums.total, t(`${stats.forums.private} private`, `${stats.forums.private} private`)],
            [t("Llogari të bllokuara", "Banned accounts"), stats.users.banned, ""],
          ].map(([name, value, note]) => <div key={name}><dt>{name}</dt><dd><strong>{value}</strong> {note}</dd></div>)}</dl>
        </section>
      </div>
    </>}
    <AdminDirectory role={role} />
  </div>;
}
