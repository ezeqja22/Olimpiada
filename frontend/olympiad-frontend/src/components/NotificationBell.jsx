import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import axios from "axios";
import { Link, useNavigate } from "react-router-dom";
import { Bell, X } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import { API, authHeaders } from "../catalogue";
import { byDay, notificationTarget, onNoticesChanged, useNotices } from "../notices";
import { TorchMark } from "./Landscape";
import NoticeLine from "./NoticeLine";
import "./NotificationBell.css";

const SHOWN = 8;

/** The peak at the top of the panel. Its trail comes down to the first notification. */
function TrailTop() {
  return <svg viewBox="0 0 460 190" preserveAspectRatio="xMinYMax slice" aria-hidden="true" focusable="false">
    <circle cx="180" cy="98" r="30" fill="#fff1cf" />
    <path d="M0 150 70 104 150 138 250 84 340 128 460 92 700 150V190H0Z" fill="#e2b567" />
    <path d="M0 190 90 168 186 146 246 110 300 62 356 112 412 142 490 176 700 190Z" fill="#2f735a" />
    <path d="M300 62 356 112 412 142 490 176 700 190H336L318 132 328 100Z" fill="#1f5745" />
    <path d="M0 178 120 170 260 182 460 168 700 180V191H0Z" fill="#123c2f" />
    <path d="M36 190C36 166 120 174 196 160S250 120 270 108 290 84 300 66" fill="none" stroke="#f5cf7a" strokeWidth="4" strokeDasharray="11 9" />
    <g transform="translate(285 31) scale(1.45)" fill="#b93f20"><TorchMark /></g>
  </svg>;
}

function Panel({ onClose }) {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const navigate = useNavigate();
  const dialog = useRef(null);
  const { lines, failed, load, markRead, answer } = useNotices();
  // Closed before it leaves the page, so that the browser gives the focus back to the bell.
  useLayoutEffect(() => {
    const element = dialog.current;
    if (element.showModal) element.showModal(); else element.setAttribute("open", "");
    return () => element.close?.();
  }, []);
  useEffect(() => { load(); }, [load]);

  const open = (line) => {
    markRead(line);
    const target = notificationTarget(line);
    if (target) { onClose(); navigate(target); }
  };
  const list = (rows) => <ul>{rows.map((line) => <NoticeLine key={line.id} line={line} onOpen={open} onAnswer={answer} />)}</ul>;
  const waiting = lines?.filter((line) => line.answer === "pending") || [];
  const rest = lines?.filter((line) => line.answer !== "pending").slice(0, Math.max(3, SHOWN - waiting.length)) || [];
  const name = t("Njoftimet", "Notifications");
  return <dialog ref={dialog} id="notices-panel" className="notices__panel" aria-label={name}
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="notices__sheet">
      <header><TrailTop /><h2>{name}</h2>
        <button type="button" className="notices__close" aria-label={t("Mbyll", "Close")} onClick={onClose}><X size={24} aria-hidden="true" /></button></header>
      <div className="notices__way">
        {failed ? <p role="alert">{t("Njoftimet nuk u ngarkuan.", "The notifications could not be loaded.")} <button type="button" onClick={() => load()}>{t("Provo përsëri", "Try again")}</button></p>
          : !lines ? <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>
            : !lines.length ? <p>{t("Ende nuk ka njoftime. Këtu do të shohësh detyrat, rezultatet dhe përgjigjet e shokëve.", "No notifications yet. Homework, results and replies from others will show up here.")}</p>
              : <>
                {waiting.length > 0 && <><h3>{t("Pret përgjigjen tënde", "Waiting for your answer")}</h3>{list(waiting)}</>}
                {byDay(rest).map(([sq, en, rows]) => <React.Fragment key={en}><h3>{t(sq, en)}</h3>{list(rows)}</React.Fragment>)}
              </>}
      </div>
      <footer><Link className="notices__all" to="/notifications" onClick={onClose}>{t("Shiko të gjitha", "See all")}</Link></footer>
    </div>
  </dialog>;
}

export default function NotificationBell() {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const load = () => axios.get(`${API}/auth/notifications/unread-count`, { headers: authHeaders() })
      .then(({ data }) => { if (active) setUnread(data?.unread_count ?? 0); }).catch(() => {});
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, 30000);
    const stop = onNoticesChanged(load);
    return () => { active = false; clearInterval(timer); stop(); };
  }, []);

  const name = t("Njoftimet", "Notifications");
  return <div className="notices">
    <button type="button" className="notices__bell" aria-haspopup="dialog" aria-expanded={open}
      aria-label={unread ? `${name}, ${unread} ${t("të palexuara", "unread")}` : name} onClick={() => setOpen(true)}>
      <Bell size={22} aria-hidden="true" />
      {unread > 0 && <span aria-hidden="true">{unread > 99 ? "99+" : unread}</span>}
    </button>
    {open && <Panel onClose={() => setOpen(false)} />}
  </div>;
}
