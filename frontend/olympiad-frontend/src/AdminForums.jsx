import {useAuth} from "./context/AuthContext";
import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { API, authHeaders } from "./catalogue";
import { AdminPages, AdminState, AdminStatus, AdminTable, useAdminText } from "./components/AdminKit";
import { useConfirm } from "./components/ConfirmProvider";
import { PublishingHeader } from "./components/PublishingWorkspace";
import { useToast } from "./components/ToastProvider";
import { shortDate, timeAgo, utcMillis } from "./dates";

const noFilters = { search: "", privacy: "", page: 1 };

export default function AdminForums() {
  const {currentUser} = useAuth();
  const { lang, t } = useAdminText();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const requestVersion = useRef(0);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(noFilters);
  const [forums, setForums] = useState([]);
  const [pagination, setPagination] = useState({});
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = async () => {
    const version = ++requestVersion.current;
    setLoading(true);
    setFailed(false);
    const params = new URLSearchParams({ page: filters.page, limit: 20 });
    if (filters.search) params.append("search", filters.search);
    if (filters.privacy) params.append("privacy", filters.privacy);
    try {
      const { data } = await axios.get(`${API}/admin/forums?${params}`, { headers: authHeaders() });
      if (version !== requestVersion.current) return;
      setForums(data.forums);
      setPagination(data.pagination);
    } catch {
      if (version === requestVersion.current) setFailed(true);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  };
  useEffect(() => { load(); }, [filters]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const timer = setTimeout(() => setFilters((previous) => (previous.search === search ? previous : { ...previous, search, page: 1 })), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const run = async (request, sq, en) => {
    try {
      await request({ headers: authHeaders() });
      showToast(t(sq, en), "success");
      load();
    } catch {
      showToast(t("Veprimi dështoi. Provo përsëri.", "That did not work. Please try again."), "error");
    }
  };
  const approve = (forum) => run((config) => axios.post(`${API}/admin/forums/${forum.id}/approve`, {}, config), "Forumi u miratua.", "Forum approved.");
  const remove = async (forum) => {
    if (await confirm({
      title: t("Ta fshijmë forumin?", "Delete this forum?"),
      message: t(`"${forum.title}" dhe bisedat e tij fshihen përgjithmonë.`, `"${forum.title}" and its discussions are deleted for good.`),
      confirmText: t("Fshi forumin", "Delete forum"),
      variant: "danger",
    })) run((config) => axios.delete(`${API}/admin/forums/${forum.id}`, config), "Forumi u fshi.", "Forum deleted.");
  };

  return <div className="publishing-workspace">
    <PublishingHeader title={t("Forumet", "Forums")} to="/forums" linkLabel={t("Shiko forumet në faqe", "See the forums on the site")} />
    <div className="admin-filters" role="group" aria-label={t("Filtrat e forumeve", "Forum filters")}>
      <label>{t("Kërko të gjitha forumet", "Search all forums")}<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("Titulli i forumit", "Forum title")} /></label>
      <label>{t("Dukshmëria", "Privacy")}<select value={filters.privacy} onChange={(event) => setFilters((previous) => ({ ...previous, privacy: event.target.value, page: 1 }))}>
        <option value="">{t("Të gjitha forumet", "All forums")}</option><option value="public">{t("Publik", "Public")}</option><option value="private">{t("Privat", "Private")}</option><option value="pending">{t("Në pritje të miratimit", "Waiting for approval")}</option></select></label>
      <button type="button" className="route-text-button" onClick={() => { setSearch(""); setFilters(noFilters); }}>{t("Pastro filtrat", "Clear filters")}</button>
    </div>
    <AdminState loading={loading && !forums.length} error={failed && t("Forumet nuk u ngarkuan.", "Failed to load forums.")} onRetry={load}
      empty={!loading && !forums.length && t("Asnjë forum nuk përputhet me filtrat.", "No forums match these filters.")} />
    {forums.length > 0 && <AdminTable label={t("Forumet", "Forums")} busy={loading}
      head={[t("Forumi", "Forum"), t("Krijuesi", "Creator"), t("Lloji", "Type"), t("Anëtarë", "Members"), t("Krijuar", "Created"), t("Aktiv", "Last active"), ""]}
      rows={forums.map((forum) => ({ key: forum.id, cells: [
        <><Link to={`/forum/${forum.id}`}><strong>{forum.title}</strong></Link>{forum.description && <small className="admin-clip">{forum.description}</small>}</>,
        forum.creator,
        forum.is_approved === false ? <AdminStatus tone="wait">{t("Pret miratimin", "Needs approval")}</AdminStatus> : <AdminStatus>{forum.is_private ? t("Privat", "Private") : t("Publik", "Public")}</AdminStatus>,
        t(`${forum.member_count} nga ${forum.max_members}`, `${forum.member_count} of ${forum.max_members}`),
        forum.created_at ? shortDate(utcMillis(forum.created_at), lang) : "",
        forum.last_activity ? timeAgo(forum.last_activity, lang) : t("ende pa mesazhe", "no messages yet"),
        <div className="admin-actions">
          {forum.is_approved === false && <button type="button" className="route-text-button" onClick={() => approve(forum)}>{t("Mirato", "Approve")}</button>}
          {currentUser?.can_delete_forums && <button type="button" className="route-text-button route-text-button--danger" onClick={() => remove(forum)}>{t("Fshi", "Delete")}</button>}
        </div>,
      ] }))} />}
    <AdminPages page={filters.page} pages={pagination.pages} onChange={(page) => setFilters((previous) => ({ ...previous, page }))} />
  </div>;
}
