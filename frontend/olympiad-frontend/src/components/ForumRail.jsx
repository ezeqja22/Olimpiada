import React from "react";
import { Link } from "react-router-dom";
import { X } from "lucide-react";
import { useDialogFocus } from "../hooks/useDialogFocus";
import { useText } from "../hooks/useForum";
import { subjectLabel } from "../navigation";
import { getDisplayName } from "../utils";

const pinnedForums = () => {
  try {
    return JSON.parse(localStorage.getItem("pinnedForums") || "[]");
  } catch {
    return [];
  }
};

/** One line about the newest message, or the subject when the server sends no preview. */
function preview(forum, lang, t) {
  const last = forum.last_message;
  if (!last) return subjectLabel(forum.subject, lang) || (forum.is_private ? t("Forum privat", "Private forum") : t("Forum publik", "Public forum"));
  const said = { image: t("dërgoi një figurë", "sent a picture"), problem: t("ndau një problem", "shared a problem") }[last.message_type];
  const author = getDisplayName(last.author, lang);
  // Formulas stay readable as plain text: the list has no room to draw them.
  return said ? `${author} ${said}` : `${author}: ${last.text.replaceAll("$", "")}`;
}

/** The member's forums beside the chat, newest conversation first. On phones it is a panel that opens over the chat. */
export default function ForumRail({ forums, currentId, open, onClose }) {
  const { lang, t } = useText();
  const panel = useDialogFocus(open, onClose);
  const pins = pinnedForums();
  const pinned = (forum) => Number(pins.includes(forum.id));
  const time = (forum) => new Date(forum.last_message?.created_at || forum.last_activity || 0).getTime();
  const sorted = [...(forums || [])].sort((a, b) => pinned(b) - pinned(a) || time(b) - time(a));
  return <nav className={`room-rail${open ? " is-open" : ""}`} ref={panel} aria-label={t("Forumet e mia", "My forums")} tabIndex={-1}>
    <header><h2>{t("Forumet e mia", "My forums")}</h2>
      <button type="button" className="room-icon room-close" onClick={onClose} aria-label={t("Mbyll listën e forumeve", "Close the list of forums")}><X size={22} aria-hidden="true" /></button></header>
    {!forums ? <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>
      : !sorted.length ? <p>{t("Forumet ku bashkohesh do t’i gjesh këtu.", "Forums you join will be listed here.")}</p>
        : <ul>{sorted.map((forum) => <li key={forum.id}>
          <Link to={`/forum/${forum.id}`} aria-current={String(forum.id) === currentId ? "page" : undefined} onClick={onClose}>
            <span><strong>{forum.title}</strong><span>{preview(forum, lang, t)}</span></span>
            {forum.unread_count > 0 && <em>{forum.unread_count > 99 ? "99+" : forum.unread_count}<span className="visually-hidden"> {t("të palexuara", "unread")}</span></em>}
          </Link>
        </li>)}</ul>}
    <Link className="room-rail__all" to="/forums">{t("Të gjitha forumet", "All forums")}</Link>
  </nav>;
}
