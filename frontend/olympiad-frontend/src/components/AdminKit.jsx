import React, { useId, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import Dialog from "./Dialog";

/** The reader's language and a helper that picks the Albanian or English wording. */
export function useAdminText() {
  const { lang } = useLanguage();
  return { lang, t: (sq, en) => (lang === "en" ? en : sq) };
}

/** Table that turns into labelled blocks on a phone. Each row is `{key, cells}`; the last head may be empty for actions. */
export function AdminTable({ label, head, rows, busy }) {
  return <div className="admin-table" role="region" aria-label={label} aria-busy={busy || undefined}>
    <table>
      <thead><tr>{head.map((name, index) => <th scope="col" key={index}>{name || <span className="visually-hidden">{label}</span>}</th>)}</tr></thead>
      <tbody>{rows.map((row) => <tr key={row.key}>{row.cells.map((cell, index) => <td key={index} data-label={head[index] || undefined}><div>{cell}</div></td>)}</tr>)}</tbody>
    </table>
  </div>;
}

/** Previous and next page. Hidden while everything fits on one page. */
export function AdminPages({ page, pages, onChange }) {
  const { t } = useAdminText();
  if (!(pages > 1)) return null;
  return <nav className="admin-pages" aria-label={t("Faqet", "Pages")}>
    <button type="button" className="route-text-button" disabled={page <= 1} onClick={() => onChange(page - 1)}>{t("Para", "Previous")}</button>
    <span>{t(`Faqja ${page} nga ${pages}`, `Page ${page} of ${pages}`)}</span>
    <button type="button" className="route-text-button" disabled={page >= pages} onClick={() => onChange(page + 1)}>{t("Tjetër", "Next")}</button>
  </nav>;
}

/** A state such as "Aktiv". `tone` is "wait" for something to do and "bad" for something blocked. */
export function AdminStatus({ tone, children }) {
  return <span className={`admin-status${tone ? ` admin-status--${tone}` : ""}`}>{children}</span>;
}

/** Loading, failed or empty list. Renders nothing when there is something to show. */
export function AdminState({ loading, loadingText, error, onRetry, empty }) {
  const { t } = useAdminText();
  if (error) return <p role="alert" className="route-error">{error}{" "}{onRetry && <button type="button" className="route-text-button" onClick={onRetry}>{t("Provo përsëri", "Try again")}</button>}</p>;
  if (loading) return <p role="status">{loadingText || t("Duke ngarkuar…", "Loading…")}</p>;
  return empty ? <p className="admin-empty">{empty}</p> : null;
}

/** Asks for a reason before a decision about a member. `children` holds extra fields, such as the length of a ban. */
export function ReasonDialog({ title, text, confirm, danger, optional, busy, children, onClose, onConfirm }) {
  const { t } = useAdminText();
  const id = useId();
  const [reason, setReason] = useState("");
  return <Dialog title={title} onClose={onClose}>
    <form className="route-form" onSubmit={(event) => { event.preventDefault(); onConfirm(reason.trim()); }}>
      {text && <p style={{ margin: 0 }}>{text}</p>}
      {children}
      <label className="route-field" htmlFor={id}>{optional ? t("Arsyeja (opsionale)", "Reason (optional)") : t("Arsyeja", "Reason")}
        <textarea id={id} rows={3} maxLength={1000} required={!optional} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
      <div className="route-actions">
        <button type="submit" className={`route-button${danger ? " route-button--danger" : ""}`} disabled={busy}>{confirm}</button>
        <button type="button" className="route-button route-button--line" onClick={onClose}>{t("Anulo", "Cancel")}</button>
      </div>
    </form>
  </Dialog>;
}

/** Names of the moderation records, used by the member history and by a report. */
export const moderationLabel = (type, t) => ({
  warn: t("Paralajmërim", "Warning"), ban: t("Bllokim", "Ban"), unban: t("Zhbllokim", "Unban"),
  activate: t("Aktivizim", "Activation"), deactivate: t("Çaktivizim", "Deactivation"), time_ban: t("Bllokim i përkohshëm", "Temporary ban"),
})[type] || type;
