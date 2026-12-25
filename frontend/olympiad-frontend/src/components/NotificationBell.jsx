import React, { useEffect, useRef, useState } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import { Bell, X } from "lucide-react";
import { useToast } from "./ToastProvider";
import { useLanguage } from "../context/LanguageContext";
import { API, authHeaders } from "../catalogue";
import { timeAgo } from "../dates";
import "./NotificationBell.css";

/** Where a notification leads, or null when there is nothing to open. */
export function notificationTarget({ type, data }) {
  if (data?.link) return /^\/(?!\/)/.test(data.link) ? data.link : null;
  if (["forum_deleted", "forum_rejected", "forum_invitation"].includes(type)) return null;
  if (data?.problem_id) return `/problem/${data.problem_id}`;
  if (data?.forum_id && data?.message_id) return `/forum/${data.forum_id}/thread/${data.message_id}`;
  if (data?.forum_id) return `/forum/${data.forum_id}`;
  if (type === "follow" && data?.username) return `/user/${encodeURIComponent(data.username)}`;
  return null;
}

/** The address that answers an invitation or a join request, or null for other notifications. */
function answerPath({ type, data }) {
  if (type === "forum_invitation" && data?.forum_id && data.invitation_id) return `/auth/forums/${data.forum_id}/invitations/${data.invitation_id}`;
  if (type === "forum_join_request" && data?.forum_id && data.request_id) return `/auth/forums/${data.forum_id}/join-requests/${data.request_id}`;
  return null;
}

function Notification({ item, onOpen, onAnswer }) {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const text = <>
    <strong>{item.title}{!item.is_read && <span className="visually-hidden">, {t("e palexuar", "unread")}</span>}</strong>
    <span>{item.message}</span>
    <time dateTime={item.created_at}>{timeAgo(item.created_at, lang)}</time>
  </>;
  return <li className={item.is_read ? undefined : "is-unread"}>
    {notificationTarget(item) || !item.is_read ? <button type="button" className="notices__item" onClick={() => onOpen(item)}>{text}</button> : <div className="notices__item">{text}</div>}
    {item.answer ? <p>{item.answer === "accept" ? t("E pranove.", "You accepted.") : t("E refuzove.", "You declined.")}</p>
      : answerPath(item) && <div className="notices__answers">
        <button type="button" onClick={() => onAnswer(item, "accept")}>{t("Prano", "Accept")}</button>
        <button type="button" onClick={() => onAnswer(item, "decline")}>{t("Refuzo", "Decline")}</button>
      </div>}
  </li>;
}

export default function NotificationBell() {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const { showToast } = useToast();
  const navigate = useNavigate();
  const root = useRef(null), bell = useRef(null);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const load = () => axios.get(`${API}/auth/notifications/unread-count`, { headers: authHeaders() })
      .then(({ data }) => { if (active) setUnread(data?.unread_count ?? 0); }).catch(() => {});
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, 30000);
    return () => { active = false; clearInterval(timer); };
  }, []);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (event) => { if (!root.current?.contains(event.target)) setOpen(false); };
    const onKey = (event) => { if (event.key === "Escape") { setOpen(false); bell.current?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const show = async () => {
    setOpen(true); setFailed(false);
    try {
      setItems((await axios.get(`${API}/auth/notifications`, { headers: authHeaders() })).data);
    } catch { setFailed(true); }
  };
  const change = (id, fields) => setItems((old) => old.map((item) => (item.id === id ? { ...item, ...fields } : item)));
  const markRead = (item) => {
    if (item.is_read) return;
    change(item.id, { is_read: true });
    setUnread((count) => Math.max(0, count - 1));
    axios.put(`${API}/auth/notifications/${item.id}/read`, {}, { headers: authHeaders() }).catch(() => {});
  };
  const openItem = (item) => {
    markRead(item);
    const target = notificationTarget(item);
    if (target) { setOpen(false); navigate(target); }
  };
  const answer = async (item, choice) => {
    try {
      await axios.post(`${API}${answerPath(item)}/${choice}`, {}, { headers: authHeaders() });
      change(item.id, { answer: choice });
      markRead(item);
    } catch (error) {
      showToast(error.response?.status === 404 ? t("Kësaj kërkese i është përgjigjur tashmë.", "This request has already been answered.")
        : t("Përgjigjja nuk u ruajt. Provo përsëri.", "Your answer was not saved. Please try again."), "error");
    }
  };
  const markAll = async () => {
    try {
      await axios.put(`${API}/auth/notifications/mark-all-read`, {}, { headers: authHeaders() });
      setItems((old) => old?.map((item) => ({ ...item, is_read: true })));
      setUnread(0);
    } catch { showToast(t("Ndryshimi nuk u ruajt. Provo përsëri.", "The change was not saved. Please try again."), "error"); }
  };

  const name = t("Njoftimet", "Notifications");
  return <div className="notices" ref={root}>
    <button ref={bell} type="button" className="notices__bell" aria-expanded={open} aria-controls="notices-panel"
      aria-label={unread ? `${name}, ${unread} ${t("të palexuara", "unread")}` : name} onClick={() => (open ? setOpen(false) : show())}>
      <Bell size={22} aria-hidden="true" />
      {unread > 0 && <span aria-hidden="true">{unread > 99 ? "99+" : unread}</span>}
    </button>
    {open && <section id="notices-panel" className="notices__panel" aria-label={name}>
      <header><h2>{name}</h2>
        {unread > 0 && <button type="button" onClick={markAll}>{t("Shëno si të lexuara", "Mark all as read")}</button>}
        <button type="button" className="notices__close" aria-label={t("Mbyll", "Close")} onClick={() => { setOpen(false); bell.current?.focus(); }}><X size={22} aria-hidden="true" /></button></header>
      {failed ? <p role="alert">{t("Njoftimet nuk u ngarkuan.", "The notifications could not be loaded.")}</p>
        : !items ? <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>
          : !items.length ? <p>{t("Nuk ka njoftime.", "There are no notifications.")}</p>
            : <ul>{items.map((item) => <Notification key={item.id} item={item} onOpen={openItem} onAnswer={answer} />)}</ul>}
    </section>}
  </div>;
}
