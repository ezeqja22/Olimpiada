import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Ellipsis, FilePlus, Image, Pin, Sigma } from "lucide-react";
import { MessageBody } from "./ForumMessage";
import { UserAvatar } from "./problem-detail/commentUi";
import { useConfirm } from "./ConfirmProvider";
import { useToast } from "./ToastProvider";
import ForumProblemModal from "../ForumProblemModal";
import MathEditor from "../MathEditor";
import MathRenderer from "../MathRenderer";
import ReportModal from "../ReportModal";
import { clock, dateTime, shortDate, utcMillis } from "../dates";
import { forumRequest } from "../forums";
import { useForumActions, useRepeated, useText } from "../hooks/useForum";
import { applyChatEvent } from "../hooks/useForumLive";
import { getDisplayName } from "../utils";
import "../MathEditor.css";

/** Number of replies for the messages that came without it, asked again only when messages arrive or leave. */
function useReplyCounts(forumId, messages) {
  const [counts, setCounts] = useState({});
  const ids = (messages || []).filter((message) => message.reply_count == null).map((message) => message.id).join(",");
  useEffect(() => {
    let active = true;
    (async () => {
      const queue = ids ? ids.split(",") : [];
      while (active && queue.length) {
        const batch = queue.splice(-6);
        const rows = await Promise.all(batch.map((id) => forumRequest("get", `/${forumId}/messages/${id}/reply-count`).then((data) => [id, data.reply_count]).catch(() => [id, 0])));
        if (active) setCounts((current) => ({ ...current, ...Object.fromEntries(rows) }));
      }
    })();
    return () => { active = false; };
  }, [forumId, ids]);
  return counts;
}

const sameDay = (a, b) => a.toDateString() === b.toDateString();
const FIVE_MINUTES = 5 * 60 * 1000;

const TYPING_SHOWN = 6000;  // the writer's page repeats the sign every 3 seconds

/** Names of those who write now, from live events. Each name goes by itself if no new sign comes. */
function useTyping(ownId) {
  const [typing, setTyping] = useState([]);
  const timers = useRef({});
  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), []);
  const stop = (id) => {
    clearTimeout(timers.current[id]);
    setTyping((current) => (current.some((user) => user.user_id === id) ? current.filter((user) => user.user_id !== id) : current));
  };
  const note = ({ user_id, username, active }) => {
    if (user_id === ownId) return;
    if (!active) { stop(user_id); return; }
    clearTimeout(timers.current[user_id]);
    timers.current[user_id] = setTimeout(() => stop(user_id), TYPING_SHOWN);
    setTyping((current) => (current.some((user) => user.user_id === user_id) ? current : [...current, { user_id, username }]));
  };
  return { typing, setTyping, note, stop };
}

/**
 * The conversation: messages as bubbles, the reader's own on the right, and the writing box.
 * `live` is the connection from useForumLive. Its events arrive through `feed`, which this component fills.
 */
export default function ForumChat({ forumId, forumTitle, takesPart, canType, lastSeen, can, currentUser, live, feed, onJoin, onMessages, onProblemAdded }) {
  const { lang, t } = useText();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const attempt = useForumActions();
  const [messages, setMessages] = useState(null);
  const [failed, setFailed] = useState(false);
  const { typing, setTyping, note, stop } = useTyping(currentUser?.id);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [reported, setReported] = useState(null);
  const [unseen, setUnseen] = useState(false);
  const [actionsFor, setActionsFor] = useState(null);
  const list = useRef(null), input = useRef(null), file = useRef(null);
  const atEnd = useRef(true), lastId = useRef(null), typingSince = useRef(0);
  const replies = useReplyCounts(forumId, messages);

  // An answer may be older than an event that arrived while it was on its way, so those events are applied to it again.
  const loading = useRef(0), meanwhile = useRef([]);
  const apply = (event) => {
    if (loading.current) meanwhile.current.push(event);
    setMessages((current) => current && applyChatEvent(current, event));
  };
  const load = async () => {
    if (!loading.current++) meanwhile.current = [];
    try {
      const rows = meanwhile.current.reduce(applyChatEvent, (await forumRequest("get", `/${forumId}/messages`)).reverse());
      // Unchanged answers keep the same list, so nothing on the page is drawn again.
      setMessages((current) => (JSON.stringify(current) === JSON.stringify(rows) ? current : rows));
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      loading.current--;
    }
  };
  // With a live connection this only catches up: at once on every new connection, then rarely.
  useRepeated(load, live.session ? 60 : 3, true, live.session);
  feed.current = (event) => {
    if (event.type === "typing") { note(event); return; }
    if (event.type === "message") {
      stop(event.message.author_id);
      if (event.message.author_id === currentUser?.id) atEnd.current = true;
      if (event.message.message_type === "problem") onProblemAdded();
    }
    apply(event);
  };
  useRepeated(() => forumRequest("get", `/${forumId}/typing`).then((data) => setTyping(data.typing_users || [])).catch(() => {}), 3, canType && !live.session);
  useEffect(() => { setTyping([]); }, [live.session, setTyping]);

  const report = useRef(onMessages);
  report.current = onMessages;
  useEffect(() => { if (messages) report.current(messages); }, [messages]);

  const toEnd = () => {
    const box = list.current;
    if (box) box.scrollTop = box.scrollHeight;
    setUnseen(false);
  };
  const ready = Boolean(messages) && lastSeen !== undefined;
  // What was new on arrival stays marked for as long as the chat is open.
  const [firstNew, setFirstNew] = useState(null);
  useEffect(() => {
    const newest = ready && messages.at(-1)?.id;
    if (!newest || newest === lastId.current) return;
    const arriving = lastId.current === null, key = `forum_${forumId}_target_message`;
    const fresh = arriving && lastSeen && messages.find((message) => message.author_id !== currentUser?.id && utcMillis(message.created_at) > utcMillis(lastSeen));
    // The "New" line takes its place first, then the list moves to it.
    if (fresh && firstNew !== fresh.id) { setFirstNew(fresh.id); return; }
    lastId.current = newest;
    if (arriving) {
      const target = sessionStorage.getItem(key) || fresh?.id;
      sessionStorage.removeItem(key);
      const place = target && list.current.querySelector(`[data-message-id="${target}"]`);
      if (place) list.current.scrollTop = Math.max(0, place.offsetTop - 80);
      else toEnd();
      const box = list.current;
      atEnd.current = box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
    } else if (atEnd.current) toEnd();
    else setUnseen(true);
  }, [messages, ready, lastSeen, firstNew, forumId, currentUser?.id]);
  // Formulas, pictures and shared problems grow after they load; the newest message stays in view.
  useEffect(() => {
    if (!ready || !window.ResizeObserver) return undefined;
    const observer = new ResizeObserver(() => { if (atEnd.current) toEnd(); });
    observer.observe(list.current.firstElementChild);
    return () => observer.disconnect();
  }, [ready]);
  const onScroll = ({ currentTarget: box }) => {
    atEnd.current = box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
    if (atEnd.current) setUnseen(false);
  };

  const tellTyping = (active) => {
    if (!canType || (active && Date.now() - typingSince.current < 3000) || (!active && !typingSince.current)) return;
    typingSince.current = active ? Date.now() : 0;
    if (live.send({ type: "typing", active })) return;
    const form = new FormData();
    form.append("is_typing", String(active));
    forumRequest("post", `/${forumId}/typing`, form).catch(() => {});
  };
  const post = (content, type = "text") => attempt(async () => {
    const message = await forumRequest("post", `/${forumId}/messages`, { content, message_type: type });
    atEnd.current = true;
    if (message?.id) apply({ type: "message", message });
    else await load();
  }, "Mesazhi nuk u dërgua. Teksti yt është ende këtu.", "The message was not sent. Your text is still here.");
  const send = async (event) => {
    event?.preventDefault();
    const content = draft.trim();
    if (!content || sending) return;
    setSending(true);
    if (await post(content)) { setDraft(""); tellTyping(false); }
    setSending(false);
    input.current?.focus();
  };
  const sendPicture = async (event) => {
    const picture = event.target.files[0];
    event.target.value = "";
    if (!picture) return;
    if (picture.size > 5 * 1024 * 1024) { showToast(t("Figura duhet të jetë deri në 5 MB.", "The picture can be up to 5 MB."), "error"); return; }
    setSending(true);
    const form = new FormData();
    form.append("file", picture);
    form.append("forum_id", forumId);
    let url;
    await attempt(async () => { url = (await forumRequest("post", "/upload-image", form)).file_path; }, "Figura nuk u ngarkua.", "The picture could not be uploaded.") && await post(url, "image");
    setSending(false);
  };
  const pin = async (message) => {
    if (await attempt(() => forumRequest(message ? "post" : "delete", message ? `/${forumId}/messages/${message.id}/pin` : `/${forumId}/messages/unpin`), "Mesazhi i fiksuar nuk u ndryshua.", "The pinned message could not be changed.")) apply({ type: "pinned", id: message?.id ?? null });
  };
  const remove = async (message) => {
    if (!await confirm({ title: t("Ta fshish mesazhin?", "Delete this message?"), message: t("Bashkë me të fshihen edhe përgjigjet.", "Its replies are deleted too."), confirmText: t("Fshi", "Delete"), cancelText: t("Anulo", "Cancel") })) return;
    if (await attempt(() => forumRequest("delete", `/${forumId}/messages/${message.id}`), "Mesazhi nuk u fshi.", "The message could not be deleted.")) apply({ type: "deleted", id: message.id });
  };
  const dayName = (date) => {
    const now = new Date(), yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    return sameDay(date, now) ? t("Sot", "Today") : sameDay(date, yesterday) ? t("Dje", "Yesterday") : shortDate(date.toISOString(), lang);
  };
  const pinned = messages?.find((message) => message.is_pinned);
  if (!ready) return <div className="room-list">{failed ? <p role="alert">{t("Biseda nuk u ngarkua.", "The chat could not be loaded.")} <button type="button" className="route-text-button" onClick={load}>{t("Provo përsëri", "Try again")}</button></p>
    : <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>}</div>;
  return <div className="room-chat">
    {pinned && <div className="room-pinned">
      <Pin size={18} aria-hidden="true" />
      <button type="button" onClick={() => list.current?.querySelector(`[data-message-id="${pinned.id}"]`)?.scrollIntoView({ block: "center" })}>
        <strong>{t("Mesazhi i fiksuar", "Pinned message")}</strong><span>{pinned.message_type === "text" ? <MathRenderer text={pinned.content} /> : getDisplayName(pinned.author?.username, lang)}</span></button>
      {can("pin") && <button type="button" className="route-text-button" onClick={() => pin(null)}>{t("Hiqe", "Unpin")}</button>}
    </div>}
    <div className="room-messages" ref={list} onScroll={onScroll} tabIndex={0} role="log" aria-label={t("Mesazhet", "Messages")}><div>
      {!messages.length && <p className="room-empty">{t("Ende nuk ka mesazhe. Nis bisedën me një pyetje.", "No messages yet. Start with a question.")}</p>}
      {messages.map((message, index) => {
        const own = message.author_id === currentUser?.id, count = message.reply_count ?? replies[message.id];
        const date = new Date(utcMillis(message.created_at)), before = messages[index - 1];
        const newDay = !before || !sameDay(date, new Date(utcMillis(before.created_at)));
        const follows = !newDay && message.id !== firstNew && before.author_id === message.author_id && date - utcMillis(before.created_at) < FIVE_MINUTES;
        const open = actionsFor === message.id;
        return <React.Fragment key={message.id}>
          {newDay && <p className="room-day">{dayName(date)}</p>}
          {message.id === firstNew && <p className="room-new"><span>{t("Të reja", "New")}</span></p>}
          <article className={["bubble", own && "bubble--own", follows && "bubble--follows", message.message_type !== "text" && "bubble--open"].filter(Boolean).join(" ")} data-message-id={message.id}>
            {!own && (follows ? <span className="bubble__space" /> : <UserAvatar user={message.author} size={40} />)}
            <div>
              {follows ? <span className="visually-hidden">{getDisplayName(message.author?.username, lang)}</span>
                : <header>{own ? <strong className="visually-hidden">{t("Ti", "You")}</strong> : <strong>{getDisplayName(message.author?.username, lang)}</strong>} <time dateTime={message.created_at} title={dateTime(utcMillis(message.created_at), lang)}>{clock(date)}</time></header>}
              <div className="bubble__body"><MessageBody message={message} forumId={forumId} /></div>
              <footer className={open || count > 0 ? "is-shown" : undefined}>
                <Link to={`/forum/${forumId}/thread/${message.id}`} onClick={() => sessionStorage.setItem(`forum_${forumId}_target_message`, String(message.id))}>{count > 0 ? `${count} ${count === 1 ? t("përgjigje", "reply") : t("përgjigje", "replies")}` : t("Përgjigju", "Reply")}</Link>
                {open && <>
                  {can("pin") && !message.is_pinned && <button type="button" onClick={() => { setActionsFor(null); pin(message); }}>{t("Fikso", "Pin")}</button>}
                  {!own && <button type="button" onClick={() => { setActionsFor(null); setReported(message); }}>{t("Raporto", "Report")}</button>}
                  {(own || can("moderate")) && <button type="button" onClick={() => { setActionsFor(null); remove(message); }}>{t("Fshi", "Delete")}</button>}
                </>}
                <button type="button" className="bubble__more" aria-expanded={open} onClick={() => setActionsFor(open ? null : message.id)} aria-label={t("Veprime të tjera", "More actions")}><Ellipsis size={18} aria-hidden="true" /></button>
              </footer>
            </div>
          </article>
        </React.Fragment>;
      })}
    </div></div>
    {unseen && <button type="button" className="room-unseen" onClick={toEnd}>{t("Ka mesazhe të reja", "New messages")}</button>}
    <p className="room-typing" aria-live="polite">{typing.length === 1 ? `${typing[0].username} ${t("po shkruan…", "is typing…")}` : typing.length > 1 ? t(`${typing.length} anëtarë po shkruajnë…`, `${typing.length} people are typing…`) : ""}</p>
    {takesPart ? <form className="room-composer" onSubmit={send}>
      <label className="visually-hidden" htmlFor="forum-message">{t("Mesazhi", "Message")}</label>
      <textarea id="forum-message" ref={input} rows={1} value={draft} placeholder={t(`Shkruaj në ${forumTitle}`, `Write in ${forumTitle}`)}
        onChange={(event) => { setDraft(event.target.value); tellTyping(true); }} onBlur={() => tellTyping(false)}
        onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && window.matchMedia("(pointer:fine)").matches) send(event); }} />
      <div>
        <button type="button" onClick={() => setDialog("math")}><Sigma size={20} aria-hidden="true" /><span>{t("Formulë", "Formula")}</span></button>
        <button type="button" onClick={() => file.current.click()} disabled={sending}><Image size={20} aria-hidden="true" /><span>{t("Figurë", "Picture")}</span></button>
        <button type="button" onClick={() => setDialog("problem")}><FilePlus size={20} aria-hidden="true" /><span>{t("Problem", "Problem")}</span></button>
        <input ref={file} type="file" accept="image/*" hidden onChange={sendPicture} />
        <button type="submit" className="route-button" disabled={!draft.trim() || sending}>{t("Dërgo", "Send")}</button></div>
    </form> : <p className="room-join">{t("Bashkohu në forum për të shkruar.", "Join the forum to write.")} {onJoin && <button type="button" className="route-button" onClick={onJoin}>{t("Bashkohu", "Join")}</button>}</p>}
    {dialog === "math" && <MathEditor isOpen onClose={() => setDialog(null)} onInsert={(formula) => setDraft((text) => `${text}${text && !text.endsWith(" ") ? " " : ""}${formula}`)} />}
    {dialog === "problem" && <ForumProblemModal forumId={forumId} onClose={() => setDialog(null)} onCreated={() => { atEnd.current = true; load(); onProblemAdded(); }} />}
    {reported && <ReportModal isOpen onClose={() => setReported(null)} reportType="message" targetId={reported.id} targetUser={reported.author} />}
  </div>;
}
