import React, { useEffect, useRef, useState } from "react";
import axios from "axios";
import { Link, useParams } from "react-router-dom";
import RoutePage from "./components/RoutePage";
import ForumMessage from "./components/ForumMessage";
import { API, authHeaders } from "./catalogue";
import { forumCan } from "./forums";
import { useLanguage } from "./context/LanguageContext";
import { applyChatEvent, useForumLive } from "./hooks/useForumLive";
import "./Forums.css";

/** One message of a forum with its replies. */
export default function ThreadPage() {
  const { forumId, messageId } = useParams();
  const { lang } = useLanguage();
  const t = (sq, en) => (lang === "sq" ? sq : en);
  const base = `${API}/auth/forums/${forumId}`, thread = `${base}/messages/${messageId}`;
  const get = (url) => axios.get(url, { headers: authHeaders() }).then(({ data }) => data);
  const [state, setState] = useState("loading");
  const [forum, setForum] = useState(null);
  const [user, setUser] = useState(null);
  const [message, setMessage] = useState(null);
  const [replies, setReplies] = useState([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const end = useRef(null), justSent = useRef(false);

  const load = async () => {
    setState("loading");
    try {
      const [me, forumData, messages, replyRows] = await Promise.all([get(`${API}/auth/me`), get(base), get(`${base}/messages?limit=200`), get(`${thread}/replies`)]);
      // Only members may read the member list; it tells the reader's own role.
      const members = await get(`${base}/members`).catch(() => []);
      const original = messages.find((row) => row.id === Number(messageId));
      setUser({ ...me, forumRole: members.find((member) => member.user_id === me.id)?.role });
      setForum(forumData);
      setMessage(original || null);
      setReplies(replyRows);
      setState(original ? "ready" : "missing");
    } catch {
      setState("failed");
    }
  };
  useEffect(() => { load(); }, [forumId, messageId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (justSent.current) end.current?.scrollIntoView({ block: "nearest" });
    justSent.current = false;
  }, [replies]);

  // Only the newest question counts: an older answer may arrive later.
  const asked = useRef(0);
  const refresh = () => {
    const turn = ++asked.current;
    return get(`${thread}/replies`).then((rows) => { if (turn === asked.current) setReplies(rows); }).catch(() => setError(t("Përgjigjet e reja nuk u ngarkuan.", "New replies could not be loaded.")));
  };
  const { session } = useForumLive(forumId, {
    onEvent: (event) => {
      if (event.id !== Number(messageId)) return;
      if (event.type === "replies") refresh();
      else if (event.type === "deleted") setState("missing");
      else setMessage((current) => current && applyChatEvent([current], event)[0]);
    },
    onAccess: (refused) => { if (refused) load(); },
  });
  useEffect(() => { if (session) refresh(); }, [session]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = async (event) => {
    event?.preventDefault();
    if (!draft.trim() || sending) return;
    setSending(true);
    setError("");
    try {
      await axios.post(`${thread}/replies`, { content: draft, parent_message_id: Number(messageId) }, { headers: authHeaders() });
      justSent.current = true;
      setDraft("");
      await refresh();
    } catch {
      setError(t("Përgjigjja nuk u dërgua. Teksti yt është ende këtu, provo përsëri.", "Your reply was not sent. Your text is still here; please try again."));
    } finally {
      setSending(false);
    }
  };
  const remove = async (id) => {
    setError("");
    try {
      await axios.delete(`${base}/replies/${id}`, { headers: authHeaders() });
      await refresh();
    } catch {
      setError(t("Përgjigjja nuk u fshi. Provo përsëri.", "The reply could not be deleted. Please try again."));
    }
  };

  return <RoutePage className="thread-page"><div className="route-wrap route-body">
    <Link className="route-back" to={`/forum/${forumId}`}>{forum ? `${t("Kthehu te", "Back to")} ${forum.title}` : t("Kthehu në forum", "Back to forum")}</Link>
    <h1>{t("Diskutimi", "Discussion")}</h1>
    {state === "loading" && <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>}
    {state === "missing" && <p role="alert">{t("Ky mesazh nuk është më i disponueshëm.", "This message is no longer available.")}</p>}
    {state === "failed" && <p role="alert">{t("Diskutimi nuk u ngarkua.", "The discussion could not be loaded.")} <button type="button" className="route-text-button" onClick={load}>{t("Provo përsëri", "Try again")}</button></p>}
    {state === "ready" && <>
      <ForumMessage className="thread-question" message={message} forumId={forumId} />
      <h2>{replies.length ? `${replies.length} ${replies.length === 1 ? t("përgjigje", "reply") : t("përgjigje", "replies")}` : t("Ende nuk ka përgjigje", "No replies yet")}</h2>
      {replies.map((reply) => <ForumMessage key={reply.id} className="thread-reply" message={reply} forumId={forumId}>
        {(reply.author_id === user?.id || forumCan(user, user?.forumRole, "moderate")) && <footer><button type="button" onClick={() => remove(reply.id)} aria-label={t("Fshi përgjigjen", "Delete reply")}>{t("Fshi", "Delete")}</button></footer>}
      </ForumMessage>)}
      <div ref={end} />
      <form className="thread-composer route-form" onSubmit={send}>
        <label className="route-field">{t("Përgjigjja jote", "Your reply")}<textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={4} /></label>
        <p className="route-note">{t("Formulat shkruhen mes shenjave $, p.sh. $x^2$.", "Write formulas between $ signs, e.g. $x^2$.")}</p>
        {error && <p className="route-error" role="alert">{error}</p>}
        <button type="submit" className="route-button" disabled={!draft.trim() || sending}>{sending ? t("Duke dërguar…", "Sending…") : t("Përgjigju", "Reply")}</button>
      </form>
    </>}
  </div></RoutePage>;
}
