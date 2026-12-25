import React from "react";
import { dateTime, utcMillis } from "../dates";
import { AdminStatus, moderationLabel, useAdminText } from "./AdminKit";

/** The state of an account and every decision moderators took about it. */
export default function ModerationHistory({ data }) {
  const { lang, t } = useAdminText();
  const { user, history } = data;
  return <div className="admin-history">
    <p>{user.is_banned ? <AdminStatus tone="bad">{t("Llogari e bllokuar", "Banned account")}</AdminStatus>
      : <AdminStatus>{user.is_active ? t("Llogari aktive", "Active account") : t("Llogari e çaktivizuar", "Deactivated account")}</AdminStatus>}</p>
    {history.length ? <ol className="route-rows">{history.map((entry, index) => <li key={entry.id ?? index}>
      <strong>{moderationLabel(entry.action_type, t)}</strong>
      {entry.duration && t(`, ${entry.duration} ditë`, `, ${entry.duration} days`)}
      <p>{entry.reason}</p>
      <small>{dateTime(utcMillis(entry.created_at), lang)}, {entry.moderator}{entry.report_id ? t(`, nga raportimi ${entry.report_id}`, `, from report ${entry.report_id}`) : ""}</small>
    </li>)}</ol> : <p className="admin-empty">{t("Moderatorët nuk kanë marrë asnjë vendim për këtë anëtar.", "Moderators have not taken any decision about this member.")}</p>}
  </div>;
}
