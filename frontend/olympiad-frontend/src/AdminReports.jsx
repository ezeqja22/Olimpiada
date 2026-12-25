import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import axios from "axios";
import ReportDetailsModal from "./ReportDetailsModal";
import { API, authHeaders } from "./catalogue";
import { AdminPages, AdminState, AdminStatus, AdminTable, useAdminText } from "./components/AdminKit";
import { PublishingHeader } from "./components/PublishingWorkspace";
import { useAuth } from "./context/AuthContext";
import { timeAgo } from "./dates";
import { reasonLabel, reportStatus, reportSubject } from "./reportText";

const statuses = ["", "pending", "under_review", "resolved", "dismissed"];

export default function AdminReports() {
  const { lang, t } = useAdminText();
  const { currentUser } = useAuth();
  const [params, setParams] = useSearchParams();
  const openId = Number(params.get("open")) || null;
  const [reports, setReports] = useState([]);
  const [pagination, setPagination] = useState({});
  const [filters, setFilters] = useState({ status: "", page: 1 });
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = async () => {
    setLoading(true);
    setFailed(false);
    try {
      const { data } = await axios.get(`${API}/admin/reports`, { params: { status: filters.status || undefined, page: filters.page, limit: 20 }, headers: authHeaders() });
      setReports(data.reports);
      setPagination(data.pagination);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, [filters]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div className="publishing-workspace">
    <PublishingHeader title={t("Raportimet", "Reports")} description={t("Lexo çfarë u raportua, merre përsipër dhe vendos.", "Read what was reported, take it on and decide.")} />
    <div className="route-tabs admin-tabs" role="group" aria-label={t("Statusi", "Status")}>
      {statuses.map((status) => <button key={status} type="button" aria-pressed={filters.status === status} onClick={() => setFilters({ status, page: 1 })}>{status ? reportStatus(status, t) : t("Të gjitha", "All")}</button>)}
    </div>
    <AdminState loading={loading && !reports.length} error={failed && t("Raportimet nuk u ngarkuan.", "The reports could not be loaded.")} onRetry={load}
      empty={!loading && !reports.length && t("Nuk ka raportime këtu.", "There are no reports here.")} />
    {reports.length > 0 && <AdminTable label={t("Raportimet", "Reports")} busy={loading}
      head={[t("Përmbajtja", "Content"), t("Arsyeja", "Reason"), t("Raportoi", "Reported by"), t("Raportuar", "Reported"), t("Statusi", "Status"), ""]}
      rows={reports.map((report) => ({ key: report.id, cells: [
        <><strong>{reportSubject(report, t)}</strong>{report.content?.text && <small className="admin-clip">{report.content.text}</small>}</>,
        reasonLabel(report.reason, t),
        report.reporter,
        timeAgo(report.created_at, lang),
        <><AdminStatus tone={report.status === "pending" ? "wait" : undefined}>{reportStatus(report.status, t)}</AdminStatus>{report.assigned_to && <small>{report.assigned_to}</small>}</>,
        <button type="button" className="route-text-button" onClick={() => setParams({ open: report.id })}>{t("Shqyrto", "Review")}</button>,
      ] }))} />}
    <AdminPages page={filters.page} pages={pagination.pages} onChange={(page) => setFilters((previous) => ({ ...previous, page }))} />
    <ReportDetailsModal key={openId} isOpen={!!openId} reportId={openId} currentUser={currentUser} onReportUpdate={load} onClose={() => setParams({})} />
  </div>;
}
