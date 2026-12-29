import { useCallback, useState } from "react";
import axios from "axios";
import { useToast } from "./components/ToastProvider";
import { useLanguage } from "./context/LanguageContext";
import { API, authHeaders } from "./catalogue";
import { utcMillis } from "./dates";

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

// Albanian and English. {actor} and {subject} are filled in and stand out.
const SENTENCES = {
  comment: ["{actor} komentoi te {subject}", "{actor} commented on {subject}"],
  comment_reply: ["{actor} iu përgjigj komentit tënd te {subject}", "{actor} replied to your comment on {subject}"],
  forum_reply: ["{actor} iu përgjigj mesazhit tënd në {subject}", "{actor} replied to your message in {subject}"],
  follow: ["{actor} filloi të të ndjekë", "{actor} started following you"],
  forum_invitation: ["{actor} të fton në forumin {subject}", "{actor} invites you to the forum {subject}"],
  forum_invitation_accepted: ["{actor} pranoi ftesën për {subject}", "{actor} accepted your invitation to {subject}"],
  forum_join_request: ["{actor} kërkon të hyjë në {subject}", "{actor} wants to join {subject}"],
  classroom_invitation: ["{actor} të fton në grupin {subject}", "{actor} invites you to the class {subject}"],
  new_homework: ["Detyrë e re: {subject}", "New homework: {subject}"],
  new_test: ["Test i ri: {subject}", "New test: {subject}"],
  new_result: ["{subject} u vlerësua", "{subject} has been graded"],
  weekly_open: ["Problemi i ri i javës: {subject}", "The new problem of the week: {subject}"],
  weekly_result: ["Rezultatet e javës dolën: {subject}", "The weekly results are out: {subject}"],
};
// Their own sentence says everything, so the general title above it is left out.
const WHOLE_SENTENCE = new Set(["like", "comment", "comment_reply", "forum_reply", "follow", "forum_invitation",
  "forum_invitation_accepted", "forum_join_request", "forum_join_request_accepted", "forum_join_request_declined",
  "forum_deleted", "forum_approved", "forum_rejected", "new_report", "new_teacher_application"]);
const STAFF = new Set(["new_report", "new_teacher_application", "support_ticket"]);
const COMMUNITY = new Set(["like", "comment", "comment_reply", "follow", "moderation_warning"]);

/** "staff", "learning" or "community". */
export const noticeKind = ({ type }) => (STAFF.has(type) ? "staff" : COMMUNITY.has(type) || type.startsWith("forum_") ? "community" : "learning");

/** Joins the likes of one problem into a single line, where its newest like stands. */
export function joinLikes(items) {
  const liked = new Map();
  return items.flatMap((item) => {
    const line = { ...item, ids: [item.id], actors: item.actor ? [item.actor] : [] };
    if (item.type !== "like" || !item.subject) return [line];
    const first = liked.get(item.subject);
    if (!first) { liked.set(item.subject, line); return [line]; }
    first.ids.push(item.id);
    if (item.actor && !first.actors.includes(item.actor)) first.actors.push(item.actor);
    first.is_read = first.is_read && item.is_read;
    if (!first.data?.problem_id && item.data?.problem_id) first.data = item.data;
    return [];
  });
}

const fill = (text, values) => text.split(/(\{\w+\})/).filter(Boolean)
  .map((part, i) => (/^\{\w+\}$/.test(part) ? <b key={i}>{values[part.slice(1, -1)]}</b> : part));

function likesText({ actors, subject }, sq) {
  const others = actors.length - 2;
  const values = { a: actors[0], b: actors[1], subject };
  if (actors.length === 1) return fill(sq ? "{a} pëlqeu {subject}" : "{a} liked {subject}", values);
  if (!others) return fill(sq ? "{a} dhe {b} pëlqyen {subject}" : "{a} and {b} liked {subject}", values);
  return fill(sq ? `{a}, {b} dhe ${others} ${others === 1 ? "tjetër" : "të tjerë"} pëlqyen {subject}`
    : `{a}, {b} and ${others} ${others === 1 ? "other" : "others"} liked {subject}`, values);
}

/** What a line says: its sentence and, for some, a second line below it. */
export function noticeText(line, lang) {
  const sq = lang === "sq", { type, message, title } = line;
  if (type === "like" && line.actors.length && line.subject) return { text: likesText(line, sq) };
  const sentence = SENTENCES[type]?.[sq ? 0 : 1];
  if (sentence && (!sentence.includes("{actor}") || line.actor) && (!sentence.includes("{subject}") || line.subject)) {
    return { text: fill(sentence, line), detail: type === "new_result" ? message : "" };
  }
  return WHOLE_SENTENCE.has(type) ? { text: message || title } : { text: <b>{title}</b>, detail: message };
}

/** Sends the answer to an invitation or a request. */
function sendAnswer({ type, data }, accept) {
  const headers = { headers: authHeaders() }, choice = accept ? "accept" : "decline";
  if (type === "classroom_invitation") return axios.post(`${API}/learning/invitations/${data.invitation_id}`, { accept }, headers);
  const path = type === "forum_invitation" ? `invitations/${data.invitation_id}` : `join-requests/${data.request_id}`;
  return axios.post(`${API}/auth/forums/${data.forum_id}/${path}/${choice}`, {}, headers);
}

const CHANGED = "olimpiada:notices";
/** Calls back when a notification was read anywhere on the page, so that the bell and the full page agree. */
export function onNoticesChanged(callback) {
  window.addEventListener(CHANGED, callback);
  return () => window.removeEventListener(CHANGED, callback);
}
const announce = () => window.dispatchEvent(new Event(CHANGED));

export const PAGE_SIZE = 100;

/** The member's notifications, with what can be done to them. `items` stays null until they arrive. */
export function useNotices() {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const { showToast } = useToast();
  const [state, setState] = useState({ items: null, more: false, offset: 0, failed: false });
  const { items } = state;

  const load = useCallback(async (offset = 0) => {
    setState((old) => ({ ...old, failed: false }));
    try {
      const { data } = await axios.get(`${API}/auth/notifications`, { params: { limit: PAGE_SIZE, offset }, headers: authHeaders() });
      setState((old) => {
        // New notifications push the older ones down, so the next part can repeat a few.
        const known = new Set(offset ? old.items.map((item) => item.id) : []);
        return { items: [...(offset ? old.items : []), ...data.filter((item) => !known.has(item.id))],
          more: data.length === PAGE_SIZE, offset: offset + data.length, failed: false };
      });
    } catch { setState((old) => ({ ...old, failed: true })); }
  }, []);
  const change = (ids, fields) => setState((old) => ({ ...old, items: old.items.map((item) => (ids.includes(item.id) ? { ...item, ...fields } : item)) }));

  const markRead = (line) => {
    if (line.is_read) return;
    change(line.ids, { is_read: true });
    axios.put(`${API}/auth/notifications/read`, { ids: line.ids }, { headers: authHeaders() }).then(announce, () => {});
  };
  const answer = async (line, accept) => {
    try {
      await sendAnswer(line, accept);
      change(line.ids, { answer: accept ? "accepted" : "declined" });
      markRead(line);
    } catch (error) {
      showToast(error.response?.status === 404 ? t("Kësaj kërkese i është përgjigjur tashmë.", "This request has already been answered.")
        : t("Përgjigjja nuk u ruajt. Provo përsëri.", "Your answer was not saved. Please try again."), "error");
    }
  };
  const markAll = async () => {
    try {
      await axios.put(`${API}/auth/notifications/mark-all-read`, {}, { headers: authHeaders() });
      setState((old) => ({ ...old, items: old.items?.map((item) => ({ ...item, is_read: true })) ?? null }));
      announce();
    } catch { showToast(t("Ndryshimi nuk u ruajt. Provo përsëri.", "The change was not saved. Please try again."), "error"); }
  };
  return { ...state, lines: items && joinLikes(items), load, loadMore: () => load(state.offset), markRead, answer, markAll };
}

/** The lines under "today", "yesterday" and "earlier", without the empty ones. */
export function byDay(lines, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getTime();
  const days = [["Sot", "Today", []], ["Dje", "Yesterday", []], ["Më herët", "Earlier", []]];
  for (const line of lines) {
    const at = utcMillis(line.created_at);
    days[at >= today ? 0 : at >= yesterday ? 1 : 2][2].push(line);
  }
  return days.filter(([, , rows]) => rows.length);
}
