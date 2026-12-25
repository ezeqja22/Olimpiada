import React, { useEffect } from "react";
import { Pin, X } from "lucide-react";
import { useDialogFocus } from "../hooks/useDialogFocus";
import { useLanguage } from "../context/LanguageContext";
import { subjectLabel } from "../navigation";
import "./ForumsSidebar.css";

/** Side panel with the member's own forums, pinned ones first. */
export default function ForumsSidebar({ open, onClose, forumsEnabled, loading, forums = [], pinnedForums = [], onForumClick, onTogglePin }) {
  const { lang } = useLanguage();
  const t = (sq, en) => (lang === "sq" ? sq : en);
  const drawer = useDialogFocus(open, onClose);
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [open]);
  if (!open) return null;
  const pinned = (forum) => pinnedForums.includes(forum.id);
  const sorted = [...forums.filter(pinned), ...forums.filter((forum) => !pinned(forum))];
  return <>
    <button type="button" className="forums-drawer-backdrop" tabIndex={-1} onClick={onClose} aria-label={t("Mbyll forumet", "Close forums panel")} />
    <aside className="forums-drawer" ref={drawer} role="dialog" aria-modal="true" aria-label={t("Forumet e mia", "My forums")} tabIndex={-1}>
      <header><h2>{t("Forumet e mia", "My forums")}</h2>
        <button type="button" onClick={onClose} aria-label={t("Mbyll", "Close my forums")}><X size={22} aria-hidden="true" /></button></header>
      {!forumsEnabled ? <p>{t("Forumet janë mbyllur përkohësisht.", "The forums are closed for now.")}</p>
        : loading ? <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>
          : !sorted.length ? <p>{t("Forumet ku bashkohesh do t’i gjesh këtu.", "Forums you join will be listed here.")}</p>
            : <ul>{sorted.map((forum) => <li key={forum.id}>
              <button type="button" onClick={() => onForumClick(forum.id)}><strong>{forum.title}</strong><span>{subjectLabel(forum.subject, lang)}</span></button>
              <button type="button" className="forums-drawer-pin" aria-pressed={pinned(forum)} onClick={() => onTogglePin(forum.id)} aria-label={`${pinned(forum) ? t("Hiq nga fillimi i listës", "Unpin") : t("Mbaje në fillim të listës", "Pin")} ${forum.title}`}><Pin size={18} fill={pinned(forum) ? "currentColor" : "none"} aria-hidden="true" /></button>
            </li>)}</ul>}
    </aside>
  </>;
}
