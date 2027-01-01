import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { accountError } from "./accountText";
import { adminRoleLabel } from "./adminNavigation";
import { API, authHeaders } from "./catalogue";
import { AdminPages, AdminState, AdminStatus, AdminTable, ReasonDialog, useAdminText } from "./components/AdminKit";
import { useConfirm } from "./components/ConfirmProvider";
import { PublishingHeader } from "./components/PublishingWorkspace";
import { useToast } from "./components/ToastProvider";
import { useAuth } from "./context/AuthContext";
import { shortDate, utcMillis } from "./dates";

const roles = ["student", "teacher", "parent", "reviewer", "admin", "super_admin", "moderator", "user"];
const noFilters = { search: "", role: "", status: "", page: 1 };

export default function AdminUsers() {
  const { lang, t } = useAdminText();
  const { confirm } = useConfirm();
  const { showToast } = useToast();
  const { currentUser: staffUser } = useAuth();
  const canPromote = staffUser?.can_delete_forums;
  const superAdmin = staffUser?.role === "super_admin" || staffUser?.is_superuser === true;
  const requestVersion = useRef(0);
  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState({});
  const [filters, setFilters] = useState(noFilters);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [banning, setBanning] = useState(null);

  const load = async () => {
    const version = ++requestVersion.current;
    setLoading(true);
    setFailed(false);
    const params = new URLSearchParams({ page: filters.page, limit: 20 });
    ["search", "role", "status"].forEach((key) => filters[key] && params.append(key, filters[key]));
    try {
      const { data } = await axios.get(`${API}/admin/users?${params}`, { headers: authHeaders() });
      if (version !== requestVersion.current) return;
      setUsers(data.users);
      setPagination(data.pagination);
    } catch {
      if (version === requestVersion.current) setFailed(true);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  };
  useEffect(() => {
    const timer = setTimeout(load, filters.search ? 250 : 0);
    return () => { clearTimeout(timer); requestVersion.current += 1; };
  }, [filters]); // eslint-disable-line react-hooks/exhaustive-deps

  const filter = (key, value) => setFilters((previous) => ({ ...previous, [key]: value, page: 1 }));
  const run = async (request) => {
    try {
      await request({ headers: authHeaders() });
      await load();
    } catch (error) {
      showToast(accountError(error, lang, "Veprimi dështoi. Provo përsëri.", "That did not work. Please try again."), "error");
    }
  };
  const update = (user, data) => run((config) => axios.put(`${API}/admin/users/${user.id}`, data, config));
  const lift = (user, action, reason) => run((config) => axios.post(`${API}/admin/users/${user.id}/${action}`, { reason }, config));
  const remove = async (user) => {
    if (await confirm({
      title: t("Ta fshijmë llogarinë?", "Delete this account?"),
      message: t(`Llogaria e ${user.username} fshihet përgjithmonë. Problemat dhe komentet mbeten pa emër.`, `The account of ${user.username} is deleted for good. Its problems and comments stay without a name.`),
      confirmText: t("Fshi llogarinë", "Delete account"),
      variant: "danger",
    })) run((config) => axios.delete(`${API}/admin/users/${user.id}`, config));
  };

  const statusOf = (user) => user.is_banned ? <AdminStatus tone="bad">{t("Bllokuar", "Banned")}</AdminStatus>
    : <AdminStatus>{user.is_active ? t("Aktiv", "Active") : t("Joaktiv", "Inactive")}</AdminStatus>;

  return <div className="publishing-workspace">
    <PublishingHeader title={t("Përdoruesit", "Users")} description={pagination.total === undefined ? undefined : t(`${pagination.total} anëtarë`, `${pagination.total} members`)} />
    <div className="admin-filters" role="group" aria-label={t("Filtrat e përdoruesve", "User filters")}>
      <label>{t("Kërko të gjithë anëtarët", "Search all members")}<input type="search" value={filters.search} placeholder={t("Emri i përdoruesit ose email-i", "Username or email")} onChange={(event) => filter("search", event.target.value)} /></label>
      <label>{t("Roli", "Role")}<select value={filters.role} onChange={(event) => filter("role", event.target.value)}><option value="">{t("Të gjitha rolet", "All roles")}</option>{roles.map((role) => <option key={role} value={role}>{adminRoleLabel(role, lang)}</option>)}</select></label>
      <label>{t("Statusi", "Status")}<select value={filters.status} onChange={(event) => filter("status", event.target.value)}><option value="">{t("Të gjitha statuset", "All statuses")}</option><option value="active">{t("Aktiv", "Active")}</option><option value="banned">{t("Bllokuar", "Banned")}</option><option value="inactive">{t("Joaktiv", "Inactive")}</option></select></label>
      <button type="button" className="route-text-button" onClick={() => setFilters(noFilters)}>{t("Pastro filtrat", "Clear filters")}</button>
    </div>
    <AdminState loading={loading && !users.length} error={failed && t("Përdoruesit nuk u ngarkuan.", "The users could not be loaded.")} onRetry={load}
      empty={!loading && !users.length && t("Asnjë anëtar nuk përputhet me filtrat.", "No members match these filters.")} />
    {users.length > 0 && <AdminTable label={t("Anëtarët", "Members")} busy={loading}
      head={[t("Anëtari", "Member"), t("Roli", "Role"), t("Statusi", "Status"), t("Regjistruar", "Joined"), ""]}
      rows={users.map((user) => ({ key: user.id, cells: [
        <><Link to={`/user/${encodeURIComponent(user.username)}`}><strong>{user.username}</strong></Link><small>{user.email}</small></>,
        <select aria-label={t(`Roli i ${user.username}`, `Role for ${user.username}`)} value={user.role || "user"} disabled={!superAdmin && !(canPromote && ["user","student","teacher"].includes(user.role))}
          onChange={(event) => update(user, { role: event.target.value })}>{roles.map((role) => <option disabled={!superAdmin && !["teacher","admin"].includes(role)} key={role} value={role}>{adminRoleLabel(role, lang)}</option>)}</select>,
        statusOf(user),
        shortDate(utcMillis(user.created_at), lang),
        <div className="admin-actions">
          {user.is_banned
            ? <button type="button" className="route-text-button" onClick={() => lift(user, "unban", "Unbanned from admin panel")}>{t("Zhblloko", "Unban")}</button>
            : <button type="button" className="route-text-button" onClick={() => setBanning(user)}>{t("Blloko", "Ban")}</button>}
          {user.is_active
            ? <button type="button" className="route-text-button" onClick={() => update(user, { is_active: false })}>{t("Çaktivizo", "Deactivate")}</button>
            : <button type="button" className="route-text-button" onClick={() => lift(user, "activate", "Activated from admin panel")}>{t("Aktivizo", "Activate")}</button>}
          <button type="button" className="route-text-button route-text-button--danger" disabled={user.role === "admin"} onClick={() => remove(user)}>{t("Fshi", "Delete")}</button>
        </div>,
      ] }))} />}
    <AdminPages page={filters.page} pages={pagination.pages} onChange={(page) => setFilters((previous) => ({ ...previous, page }))} />
    {!superAdmin && !canPromote && <p className="route-note">{t("Vetëm superadministratorët ndryshojnë rolet.", "Only super administrators can change roles.")}</p>}
    {banning && <ReasonDialog optional danger title={t(`Blloko ${banning.username}`, `Ban ${banning.username}`)} confirm={t("Blloko anëtarin", "Ban member")}
      text={t("Anëtari nuk hyn dot më, derisa ta zhbllokosh. Arsyeja i shfaqet kur provon të hyjë.", "The member cannot sign in until you lift the ban. They see the reason when they try.")}
      onClose={() => setBanning(null)} onConfirm={(reason) => { update(banning, { is_banned: true, ban_reason: reason || "Banned by admin" }); setBanning(null); }} />}
  </div>;
}
