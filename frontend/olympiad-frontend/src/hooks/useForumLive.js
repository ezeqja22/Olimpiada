import { useCallback, useEffect, useRef, useState } from "react";
import { API } from "../catalogue";

const SPEAK_EVERY = 25_000;   // the server closes a silent connection after 75 seconds
const SILENT_FOR = 60_000;    // every sign of life is answered, so longer silence means a dead line
const PATIENCE = 3_000;       // a short break is mended without going back to regular requests
const HIDDEN_FOR = 60_000;    // a page nobody looks at gives its connection back
const CLOSED = { changed: 4001, signedOut: 4401, refused: 4403, tooMany: 4429 };

/**
 * Keeps one live connection to a forum while the page is visible (backend/forum_live.py).
 *
 * `session` is 0 while there is no connection; the page then has to ask the server regularly.
 * Every new connection brings a new number: load everything again, because events may have been missed.
 * `present` says that the reader, a member, has the chat on the screen.
 * `onAccess` is called when the reader's rights changed, with `true` if the forum is now closed to them.
 */
export function useForumLive(forumId, { present = false, onEvent, onAccess, onLeave }) {
  const [session, setSession] = useState(0);
  const latest = useRef({});
  latest.current = { present, onEvent, onAccess, onLeave };
  const line = useRef(null);
  const send = useCallback((data) => {
    if (line.current?.readyState !== 1) return false;
    line.current.send(JSON.stringify(data));
    return true;
  }, []);

  // Runs before the connection is closed below, so the server hears what was read.
  useEffect(() => (present ? () => { if (!send({ type: "leave" })) latest.current.onLeave?.(); } : undefined), [forumId, present, send]);

  useEffect(() => {
    if (!window.WebSocket) return undefined;
    let stopped = false, socket = null, attempts = 0, heard = 0, since = 0;
    let retry, beat, patience, hiding;

    const speak = () => {
      if (Date.now() - heard > SILENT_FOR) { lost(socket); return; }
      send({ type: latest.current.present && !document.hidden ? "here" : "ping" });
    };
    const lost = (closing, code) => {
      if (!closing || closing !== socket) return;
      socket = null;
      line.current = null;
      clearInterval(beat);
      closing.close();
      if (stopped) return;
      if (since && Date.now() - since > 30_000) attempts = 0;
      const refused = [CLOSED.signedOut, CLOSED.refused, CLOSED.tooMany].includes(code);
      since = 0;
      if (code === CLOSED.refused || code === CLOSED.changed) latest.current.onAccess?.(code === CLOSED.refused);
      if (document.hidden) return;
      if (refused) setSession(0);
      else patience ??= setTimeout(() => setSession(0), PATIENCE);
      // The random part keeps all pages from returning at the same moment after a restart.
      const wait = refused ? 60_000 : code === CLOSED.changed ? 200 : Math.min(30_000, 1000 * 2 ** attempts++);
      clearTimeout(retry);
      retry = setTimeout(connect, wait * (0.5 + Math.random()));
    };
    const connect = () => {
      clearTimeout(retry);
      const token = localStorage.getItem("token");
      if (stopped || socket || document.hidden || !token) return;
      let opening;
      try { opening = new WebSocket(`${API.replace(/^http/, "ws")}/auth/forums/${forumId}/live`); } catch { return; }
      socket = opening;
      const late = setTimeout(() => lost(opening), 10_000);
      opening.onopen = () => opening.send(JSON.stringify({ type: "hello", token }));
      opening.onclose = ({ code }) => { clearTimeout(late); lost(opening, code); };
      opening.onmessage = ({ data }) => {
        if (opening !== socket) return;
        heard = Date.now();
        const event = JSON.parse(data);
        if (event.type !== "ready") { latest.current.onEvent(event); return; }
        clearTimeout(late);
        clearTimeout(patience);
        patience = undefined;
        since = heard;
        line.current = opening;
        beat = setInterval(speak, SPEAK_EVERY);
        setSession(heard);
        speak();
      };
    };
    const onVisibility = () => {
      clearTimeout(hiding);
      if (document.hidden) {
        clearTimeout(patience);
        patience = undefined;
        hiding = setTimeout(() => lost(socket), HIDDEN_FOR);
        return;
      }
      if (socket) { speak(); return; }
      patience ??= setTimeout(() => setSession(0), PATIENCE);
      connect();
    };
    connect();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", connect);
    return () => {
      stopped = true;
      [retry, patience, hiding].forEach(clearTimeout);
      clearInterval(beat);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", connect);
      lost(socket);
      setSession(0);
    };
  }, [forumId, send]);

  // Presence starts once the page knows what was new, which may be after the connection opened.
  useEffect(() => { if (session && present) send({ type: "here" }); }, [session, present, send]);
  return { session, send };
}

const CHAT_LENGTH = 100;  // as many as the server sends

/** The messages after one event. Applying an event twice changes nothing. */
export function applyChatEvent(messages, event) {
  const change = (id, fields) => messages.map((message) => (message.id === id ? { ...message, ...fields } : message));
  switch (event.type) {
    case "message":
      if (messages.some((message) => message.id === event.message.id)) return messages;
      return [...messages, event.message].sort((a, b) => a.id - b.id).slice(-CHAT_LENGTH);
    case "edited": return change(event.id, { content: event.content, is_edited: true, edited_at: event.edited_at });
    case "replies": return change(event.id, { reply_count: event.count });
    case "pinned": return messages.map((message) => (message.is_pinned === (message.id === event.id) ? message : { ...message, is_pinned: message.id === event.id }));
    case "deleted": return messages.filter((message) => message.id !== event.id);
    default: return messages;
  }
}
