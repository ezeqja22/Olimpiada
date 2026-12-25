import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import RoutePage, { BackLink } from "./components/RoutePage";
import ForumForm from "./components/ForumForm";
import ForumMessage from "./components/ForumMessage";
import { LevelPeak } from "./components/Landscape";
import { UserAvatar } from "./components/problem-detail/commentUi";
import { useConfirm } from "./components/ConfirmProvider";
import { useToast } from "./components/ToastProvider";
import { useAuth } from "./context/AuthContext";
import { useLanguage } from "./context/LanguageContext";
import { textKey } from "./catalogue";
import { shortDate } from "./dates";
import { forumCan, forumRequest, isSiteStaff, problemText, roleNames } from "./forums";
import { subjects, subjectLabel } from "./navigation";
import { getDisplayName } from "./utils";
import ForumInviteModal from "./ForumInviteModal";
import ForumProblemModal from "./ForumProblemModal";
import MathEditor from "./MathEditor";
import MathRenderer from "./MathRenderer";
import ReportModal from "./ReportModal";
import "./MathEditor.css";
import "./Forums.css";

const useText = () => {
  const { lang } = useLanguage();
  return { lang, t: (sq, en) => (lang === "sq" ? sq : en) };
};

/** Shows a refusal of the server as a toast. */
function useForumActions() {
  const { lang } = useText();
  const { showToast } = useToast();
  return async (call, sq, en) => {
    try {
      await call();
      return true;
    } catch (error) {
      showToast(problemText(error, lang, sq, en), "error");
      return false;
    }
  };
}

/** Calls `task` now and then every `seconds`, but not while the browser tab is hidden. */
function useRepeated(task, seconds, enabled = true) {
  const latest = useRef(task);
  latest.current = task;
  useEffect(() => {
    if (!enabled) return undefined;
    latest.current();
    const timer = setInterval(() => { if (!document.hidden) latest.current(); }, seconds * 1000);
    return () => clearInterval(timer);
  }, [seconds, enabled]);
}

export default function ForumDetail() {
  const { forumId } = useParams();
  return <Forum key={forumId} forumId={forumId} />;
}

function Forum({ forumId }) {
  const { lang, t } = useText();
  const { currentUser } = useAuth();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const attempt = useForumActions();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [forum, setForum] = useState(null);
  const [error, setError] = useState(null);
  const [members, setMembers] = useState(null);
  const [problems, setProblems] = useState(null);
  const [online, setOnline] = useState(null);
  const [dialog, setDialog] = useState(null);

  const loadForum = useCallback(() => {
    setError(null);
    return forumRequest("get", `/${forumId}`).then(setForum).catch((failure) => setError(failure.response?.status || 500));
  }, [forumId]);
  const loadMembers = useCallback(() => forumRequest("get", `/${forumId}/members`).then(setMembers).catch(() => setMembers(null)), [forumId]);
  const loadProblems = useCallback(() => forumRequest("get", `/${forumId}/problems?limit=200`).then(setProblems).catch(() => setProblems([])), [forumId]);
  useEffect(() => { loadForum(); loadProblems(); loadMembers(); }, [loadForum, loadProblems, loadMembers]);

  const role = forum?.user_role || (forum && forum.creator_id === currentUser?.id ? "creator" : null);
  const isMember = Boolean(forum?.is_member);
  const takesPart = isMember || isSiteStaff(currentUser);
  const manages = role === "creator" || isSiteStaff(currentUser);
  const can = (permission) => forumCan(currentUser, role, permission);
  // Presence lasts one minute on the server, so it is renewed twice a minute.
  useRepeated(async () => {
    try {
      await forumRequest("post", `/${forumId}/online`);
      setOnline((await forumRequest("get", `/${forumId}/online-count`)).online_count);
    } catch { /* The count stays as it was. */ }
  }, 30, isMember);
  useEffect(() => (isMember ? () => { forumRequest("delete", `/${forumId}/online`).catch(() => {}); } : undefined), [forumId, isMember]);

  if (error) return <RoutePage><div className="route-wrap route-body">
    <h1>{error === 403 ? t("Ky forum është privat", "This forum is private") : error === 404 ? t("Forumi nuk u gjet", "Forum not found") : t("Forumi nuk u ngarkua", "The forum could not be loaded")}</h1>
    <p>{error === 403 ? t("Për të hyrë duhet një ftesë ose miratimi i krijuesit.", "You need an invitation or the creator's approval to enter.") : error === 404 ? t("Mund të jetë fshirë.", "It may have been deleted.") : t("Kontrollo lidhjen dhe provo përsëri.", "Check your connection and try again.")}</p>
    <div className="route-actions">{error !== 403 && error !== 404 && <button type="button" className="route-button" onClick={loadForum}>{t("Provo përsëri", "Try again")}</button>}<Link className="route-link" to="/forums">{t("Të gjitha forumet", "All forums")}</Link></div>
  </div></RoutePage>;
  if (!forum) return <RoutePage><p className="route-wrap route-body" role="status">{t("Duke ngarkuar…", "Loading…")}</p></RoutePage>;

  const tabs = [
    ["discussion", t("Diskutimi", "Discussion")],
    ["problems", t("Problemet", "Problems"), problems?.length],
    ["members", t("Anëtarët", "Members"), forum.member_count],
    ...(manages ? [["banned", t("Të përjashtuar", "Banned")]] : []),
  ];
  const tab = tabs.some(([id]) => id === params.get("tab")) ? params.get("tab") : "discussion";
  const refresh = () => { loadForum(); loadMembers(); };
  const join = async () => {
    if (await attempt(() => forumRequest("post", `/${forumId}/join`), "Nuk u bashkove dot në forum.", "You could not join the forum.")) refresh();
  };
  const leave = async () => {
    if (!await confirm({ title: t("Të dalësh nga forumi?", "Leave this forum?"), message: t("Mund të bashkohesh përsëri më vonë.", "You can join again later."), confirmText: t("Dil nga forumi", "Leave forum"), cancelText: t("Anulo", "Cancel") })) return;
    if (await attempt(() => forumRequest("delete", `/${forumId}/leave`), "Nuk dole dot nga forumi.", "You could not leave the forum.")) navigate("/forums");
  };
  const remove = async () => {
    if (!await confirm({ title: t("Ta fshish forumin?", "Delete this forum?"), message: t("Fshihen përgjithmonë të gjitha mesazhet dhe anëtarësimet. Problemet u kthehen autorëve si drafte.", "All messages and memberships are deleted for good. Problems return to their authors as drafts."), confirmText: t("Fshi forumin", "Delete forum"), cancelText: t("Anulo", "Cancel") })) return;
    if (await attempt(() => forumRequest("delete", `/${forumId}`), "Forumi nuk u fshi.", "The forum could not be deleted.")) {
      showToast(t("Forumi u fshi.", "The forum was deleted."), "success");
      navigate("/forums");
    }
  };
  const save = async (data) => {
    if (!await attempt(() => forumRequest("put", `/${forumId}`, data), "Ndryshimet nuk u ruajtën.", "The changes were not saved.")) return;
    setDialog(null);
    loadForum();
  };
  const facts = [subjectLabel(forum.subject, lang), forum.level, forum.is_private ? t("forum privat", "private forum") : t("forum publik", "public forum")].filter(Boolean).join(", ");
  const topics = String(forum.tags || "").split(",").map((tag) => tag.trim()).filter(Boolean).join(", ");

  return <RoutePage className="forum-page">
    <header className="forum-head"><div className="route-wrap">
      <BackLink to="/forums">{t("Të gjitha forumet", "All forums")}</BackLink>
      <h1>{forum.title}</h1>
      <p>{facts}</p>
    </div></header>
    <div className="route-wrap route-body route-columns">
      <section>
        <nav className="route-tabs forum-tabs" aria-label={t("Pjesët e forumit", "Forum sections")}>
          {tabs.map(([id, label, count]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => setParams(id === "discussion" ? {} : { tab: id }, { replace: true })}>{label}{count > 0 && <span>{count}</span>}</button>)}
        </nav>
        {tab === "discussion" && <Discussion forumId={forumId} takesPart={takesPart} canType={isMember} can={can} currentUser={currentUser} onJoin={forum.is_private ? null : join} onProblemAdded={loadProblems} />}
        {tab === "problems" && <Problems problems={problems} forumId={forumId} />}
        {tab === "members" && (members ? <Members members={members} forumId={forumId} can={can} manages={manages} currentUser={currentUser} onChange={refresh} />
          : <p>{t("Lista e anëtarëve shihet pasi të bashkohesh në forum.", "You can see the members after you join the forum.")}</p>)}
        {tab === "banned" && <Banned forumId={forumId} onChange={refresh} />}
      </section>
      <aside className="route-aside">
        <section><h2>{t("Rreth forumit", "About this forum")}</h2>
          <p>{forum.description || t("Krijuesi nuk ka shkruar ende një përshkrim.", "The creator has not written a description yet.")}</p>
          {topics && <p className="route-note forum-topics">{t("Temat", "Topics")}: {topics}</p>}
          <p className="route-note">{forum.member_count} {t("nga", "of")} {forum.max_members} {t("anëtarë", "members")}{online > 0 && `, ${online} ${t("në linjë tani", "online now")}`}</p>
          {!isMember && !forum.is_private && <button type="button" className="route-button" onClick={join}>{t("Bashkohu në forum", "Join the forum")}</button>}
        </section>
        {(manages || (isMember && role !== "creator")) && <section className="forum-manage"><h2>{t("Veprime", "Actions")}</h2>
          {manages && <><button type="button" className="route-text-button" onClick={() => setDialog("invite")}>{t("Fto anëtarë", "Invite members")}</button>
            <button type="button" className="route-text-button" onClick={() => setDialog("edit")}>{t("Ndrysho forumin", "Edit forum")}</button></>}
          {isMember && role !== "creator" && <button type="button" className="route-text-button" onClick={leave}>{t("Dil nga forumi", "Leave forum")}</button>}
          {manages && <button type="button" className="route-text-button route-text-button--danger" onClick={remove}>{t("Fshi forumin", "Delete forum")}</button>}
        </section>}
      </aside>
    </div>
    {dialog === "invite" && <ForumInviteModal forumId={forumId} onClose={() => setDialog(null)} onInvite={refresh} />}
    {dialog === "edit" && <ForumForm forum={forum} onSave={save} onClose={() => setDialog(null)} />}
  </RoutePage>;
}

/** Number of replies per message, asked again only when messages arrive or leave. */
function useReplyCounts(forumId, messages) {
  const [counts, setCounts] = useState({});
  const ids = (messages || []).map((message) => message.id).join(",");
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

function Discussion({ forumId, takesPart, canType, can, currentUser, onJoin, onProblemAdded }) {
  const { lang, t } = useText();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const attempt = useForumActions();
  const [messages, setMessages] = useState(null);
  const [failed, setFailed] = useState(false);
  const [typing, setTyping] = useState([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [reported, setReported] = useState(null);
  const [unseen, setUnseen] = useState(false);
  const list = useRef(null), input = useRef(null), file = useRef(null);
  const atEnd = useRef(true), lastId = useRef(null), typingSince = useRef(0);
  const replies = useReplyCounts(forumId, messages);

  const load = async () => {
    try {
      const rows = (await forumRequest("get", `/${forumId}/messages`)).reverse();
      // Unchanged answers keep the same list, so nothing on the page is drawn again.
      setMessages((current) => (JSON.stringify(current) === JSON.stringify(rows) ? current : rows));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };
  useRepeated(load, 3);
  useRepeated(() => forumRequest("get", `/${forumId}/typing`).then((data) => setTyping(data.typing_users || [])).catch(() => {}), 3, canType);

  const toEnd = () => {
    const box = list.current;
    if (box) box.scrollTop = box.scrollHeight;
    setUnseen(false);
  };
  useEffect(() => {
    const newest = messages?.at(-1)?.id;
    if (!newest || newest === lastId.current) return;
    const returnTo = lastId.current === null && sessionStorage.getItem(`forum_${forumId}_target_message`);
    lastId.current = newest;
    const target = returnTo && list.current?.querySelector(`[data-message-id="${returnTo}"]`);
    if (returnTo) sessionStorage.removeItem(`forum_${forumId}_target_message`);
    if (target) { list.current.scrollTop = target.offsetTop - list.current.offsetTop - 80; atEnd.current = false; }
    else if (atEnd.current) toEnd();
    else setUnseen(true);
  }, [messages, forumId]);
  // Formulas, pictures and shared problems grow after they load; the newest message stays in view.
  const loaded = Boolean(messages);
  useEffect(() => {
    if (!loaded || !window.ResizeObserver) return undefined;
    const observer = new ResizeObserver(() => { if (atEnd.current) toEnd(); });
    observer.observe(list.current.firstElementChild);
    return () => observer.disconnect();
  }, [loaded]);
  const onScroll = ({ currentTarget: box }) => {
    atEnd.current = box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
    if (atEnd.current) setUnseen(false);
  };

  const tellTyping = (active) => {
    if (!canType || (active && Date.now() - typingSince.current < 3000) || (!active && !typingSince.current)) return;
    typingSince.current = active ? Date.now() : 0;
    const form = new FormData();
    form.append("is_typing", String(active));
    forumRequest("post", `/${forumId}/typing`, form).catch(() => {});
  };
  const post = (content, type = "text") => attempt(() => forumRequest("post", `/${forumId}/messages`, { content, message_type: type }), "Mesazhi nuk u dërgua. Teksti yt është ende këtu.", "The message was not sent. Your text is still here.");
  const send = async (event) => {
    event?.preventDefault();
    const content = draft.trim();
    if (!content || sending) return;
    setSending(true);
    if (await post(content)) { setDraft(""); atEnd.current = true; tellTyping(false); await load(); }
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
    if (await attempt(async () => { url = (await forumRequest("post", "/upload-image", form)).file_path; }, "Figura nuk u ngarkua.", "The picture could not be uploaded.") && await post(url, "image")) { atEnd.current = true; await load(); }
    setSending(false);
  };
  const pin = async (message) => {
    if (await attempt(() => forumRequest(message ? "post" : "delete", message ? `/${forumId}/messages/${message.id}/pin` : `/${forumId}/messages/unpin`), "Mesazhi i fiksuar nuk u ndryshua.", "The pinned message could not be changed.")) load();
  };
  const remove = async (message) => {
    if (!await confirm({ title: t("Ta fshish mesazhin?", "Delete this message?"), message: t("Bashkë me të fshihen edhe përgjigjet.", "Its replies are deleted too."), confirmText: t("Fshi", "Delete"), cancelText: t("Anulo", "Cancel") })) return;
    if (await attempt(() => forumRequest("delete", `/${forumId}/messages/${message.id}`), "Mesazhi nuk u fshi.", "The message could not be deleted.")) load();
  };
  const rememberPlace = (id) => sessionStorage.setItem(`forum_${forumId}_target_message`, String(id));

  const pinned = messages?.find((message) => message.is_pinned);
  if (!messages) return failed ? <p role="alert">{t("Diskutimi nuk u ngarkua.", "The discussion could not be loaded.")} <button type="button" className="route-text-button" onClick={load}>{t("Provo përsëri", "Try again")}</button></p>
    : <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>;
  return <div className="forum-discussion">
    {pinned && <div className="forum-pinned">
      <button type="button" onClick={() => list.current?.querySelector(`[data-message-id="${pinned.id}"]`)?.scrollIntoView({ block: "center" })}>
        <strong>{t("Mesazhi i fiksuar", "Pinned message")}</strong><span>{pinned.message_type === "text" ? <MathRenderer text={pinned.content} /> : getDisplayName(pinned.author?.username, lang)}</span></button>
      {can("pin") && <button type="button" className="route-text-button" onClick={() => pin(null)}>{t("Hiqe", "Unpin")}</button>}
    </div>}
    <div className="forum-messages" ref={list} onScroll={onScroll} tabIndex={0} role="log" aria-label={t("Mesazhet", "Messages")}><div>
      {!messages.length && <p>{t("Ende nuk ka mesazhe. Nis bisedën me një pyetje.", "No messages yet. Start with a question.")}</p>}
      {messages.map((message) => {
        const own = message.author_id === currentUser?.id, count = replies[message.id];
        return <ForumMessage key={message.id} message={message} forumId={forumId} data-message-id={message.id}>
          <footer>
            <Link to={`/forum/${forumId}/thread/${message.id}`} onClick={() => rememberPlace(message.id)}>{count > 0 ? `${count} ${count === 1 ? t("përgjigje", "reply") : t("përgjigje", "replies")}` : t("Përgjigju", "Reply")}</Link>
            {can("pin") && !message.is_pinned && <button type="button" onClick={() => pin(message)}>{t("Fikso", "Pin")}</button>}
            {!own && <button type="button" onClick={() => setReported(message)}>{t("Raporto", "Report")}</button>}
            {(own || can("moderate")) && <button type="button" onClick={() => remove(message)}>{t("Fshi", "Delete")}</button>}
          </footer>
        </ForumMessage>;
      })}
    </div></div>
    {unseen && <button type="button" className="forum-unseen" onClick={toEnd}>{t("Ka mesazhe të reja", "New messages")}</button>}
    <p className="forum-typing route-note" aria-live="polite">{typing.length === 1 ? `${typing[0].username} ${t("po shkruan…", "is typing…")}` : typing.length > 1 ? t(`${typing.length} anëtarë po shkruajnë…`, `${typing.length} people are typing…`) : ""}</p>
    {takesPart ? <form className="forum-composer" onSubmit={send}>
      <label className="visually-hidden" htmlFor="forum-message">{t("Mesazhi", "Message")}</label>
      <textarea id="forum-message" ref={input} rows={2} value={draft} placeholder={t("Shkruaj një mesazh", "Write a message")}
        onChange={(event) => { setDraft(event.target.value); tellTyping(true); }} onBlur={() => tellTyping(false)}
        onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && window.matchMedia("(pointer:fine)").matches) send(event); }} />
      <div><button type="button" className="route-text-button" onClick={() => setDialog("math")}>{t("Simbole", "Symbols")}</button>
        <button type="button" className="route-text-button" onClick={() => file.current.click()} disabled={sending}>{t("Figurë", "Picture")}</button>
        <button type="button" className="route-text-button" onClick={() => setDialog("problem")}>{t("Problem", "Problem")}</button>
        <input ref={file} type="file" accept="image/*" hidden onChange={sendPicture} />
        <button type="submit" className="route-button" disabled={!draft.trim() || sending}>{t("Dërgo", "Send")}</button></div>
    </form> : <p>{t("Bashkohu në forum për të shkruar.", "Join the forum to write.")} {onJoin && <button type="button" className="route-text-button" onClick={onJoin}>{t("Bashkohu", "Join")}</button>}</p>}
    {dialog === "math" && <MathEditor isOpen onClose={() => setDialog(null)} onInsert={(formula) => setDraft((text) => `${text}${text && !text.endsWith(" ") ? " " : ""}${formula}`)} />}
    {dialog === "problem" && <ForumProblemModal forumId={forumId} onClose={() => setDialog(null)} onCreated={() => { atEnd.current = true; load(); onProblemAdded(); }} />}
    {reported && <ReportModal isOpen onClose={() => setReported(null)} reportType="message" targetId={reported.id} targetUser={reported.author} />}
  </div>;
}

function Problems({ problems, forumId }) {
  const { lang, t } = useText();
  const blank = { subject: "", level: "", year: "", tag: "" };
  const [filters, setFilters] = useState(blank);
  const [order, setOrder] = useState("newest");
  if (!problems) return <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>;
  if (!problems.length) return <p>{t("Ende nuk ka probleme. Shtoji nga diskutimi, me butonin “Problem”.", "No problems yet. Add them from the discussion with the “Problem” button.")}</p>;
  const field = (name) => ({ value: filters[name], onChange: (event) => setFilters({ ...filters, [name]: event.target.value }) });
  const visible = problems.filter((problem) => (!filters.subject || problem.subject === filters.subject)
    && textKey(problem.level).includes(textKey(filters.level)) && (!filters.year || String(problem.year) === filters.year)
    && textKey(problem.tags).includes(textKey(filters.tag)));
  if (order === "oldest") visible.reverse();
  return <>
    <div className="forum-filters">
      <label className="route-field">{t("Lënda", "Subject")}<select {...field("subject")}><option value="">{t("Të gjitha", "All")}</option>{subjects.map((subject) => <option key={subject} value={subject}>{subjectLabel(subject, lang)}</option>)}</select></label>
      <label className="route-field">{t("Niveli", "Level")}<input {...field("level")} /></label>
      <label className="route-field">{t("Viti", "Year")}<input type="number" {...field("year")} /></label>
      <label className="route-field">{t("Tema", "Topic")}<input {...field("tag")} /></label>
      <label className="route-field">{t("Renditja", "Order")}<select value={order} onChange={(event) => setOrder(event.target.value)}><option value="newest">{t("Më të rejat", "Newest first")}</option><option value="oldest">{t("Më të vjetrat", "Oldest first")}</option></select></label>
    </div>
    {visible.length ? <ul className="route-rows">{visible.map((problem) => <li key={problem.id} className="forum-problem">
      <LevelPeak level={problem.competition_level} />
      <div><h3><Link to={`/problem/${problem.id}?from=forum&forumId=${forumId}`}><MathRenderer text={problem.title} /></Link></h3>
        <div className="forum-problem__text"><MathRenderer text={problem.description} /></div>
        <p className="route-note">{[subjectLabel(problem.subject, lang), problem.level !== "Any Level" && problem.level, problem.year, getDisplayName(problem.author?.username, lang), shortDate(problem.created_at, lang)].filter(Boolean).join(", ")}</p></div>
    </li>)}</ul> : <p>{t("Asnjë problem nuk përputhet me këto filtra.", "No problems match these filters.")} <button type="button" className="route-text-button" onClick={() => setFilters(blank)}>{t("Hiqi filtrat", "Clear filters")}</button></p>}
  </>;
}

function Members({ members, forumId, can, manages, currentUser, onChange }) {
  const { lang, t } = useText();
  const { confirm } = useConfirm();
  const attempt = useForumActions();
  const setRole = async (member, role) => {
    if (await attempt(() => forumRequest("post", `/${forumId}/members/${member.id}/assign-role`, { role }), "Roli nuk u ndryshua.", "The role could not be changed.")) onChange();
  };
  const remove = async (member, ban) => {
    const name = getDisplayName(member.user?.username, lang);
    const accepted = await confirm(ban
      ? { title: t(`Ta përjashtosh ${name}?`, `Ban ${name}?`), message: t("Nuk do të mund të hyjë më në forum derisa ta lejosh përsëri.", "They cannot enter the forum again until you allow it."), confirmText: t("Përjashto", "Ban"), cancelText: t("Anulo", "Cancel") }
      : { title: t(`Ta heqësh ${name} nga forumi?`, `Remove ${name} from the forum?`), message: t("Mund të bashkohet përsëri më vonë.", "They can join again later."), confirmText: t("Hiqe", "Remove"), cancelText: t("Anulo", "Cancel") });
    if (!accepted) return;
    if (await attempt(() => forumRequest(ban ? "post" : "delete", `/${forumId}/members/${member.id}${ban ? "/ban" : ""}`), "Anëtari nuk u hoq.", "The member could not be removed.")) onChange();
  };
  return <ul className="route-rows">{members.map((member) => {
    const name = getDisplayName(member.user?.username, lang), changeable = member.role !== "creator" && member.user_id !== currentUser?.id;
    return <li key={member.id} className="forum-member">
      <UserAvatar user={member.user} size={42} />
      <div><strong>{name}</strong><span className="route-note">{t("Që nga", "Since")} {shortDate(member.joined_at, lang)}</span></div>
      {manages && changeable ? <select aria-label={`${t("Roli i", "Role of")} ${name}`} value={member.role} onChange={(event) => setRole(member, event.target.value)}>
        {["member", "helper", "moderator"].map((role) => <option key={role} value={role}>{roleNames[role][lang]}</option>)}</select>
        : <span>{(roleNames[member.role] || roleNames.member)[lang]}</span>}
      {changeable && can("kick") && (manages || member.role !== "moderator") && <button type="button" className="route-text-button" onClick={() => remove(member, false)}>{t("Hiqe", "Remove")}</button>}
      {changeable && manages && <button type="button" className="route-text-button route-text-button--danger" onClick={() => remove(member, true)}>{t("Përjashto", "Ban")}</button>}
    </li>;
  })}</ul>;
}

function Banned({ forumId, onChange }) {
  const { lang, t } = useText();
  const attempt = useForumActions();
  const [members, setMembers] = useState(null);
  const load = useCallback(() => forumRequest("get", `/${forumId}/banned-members`).then(setMembers).catch(() => setMembers([])), [forumId]);
  useEffect(() => { load(); }, [load]);
  const allow = async (member) => {
    if (await attempt(() => forumRequest("post", `/${forumId}/members/${member.id}/unban`), "Anëtari nuk u lejua.", "The member could not be allowed back.")) { load(); onChange(); }
  };
  if (!members) return <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>;
  if (!members.length) return <p>{t("Askush nuk është përjashtuar.", "Nobody is banned.")}</p>;
  return <ul className="route-rows">{members.map((member) => <li key={member.id} className="forum-member">
    <UserAvatar user={member.user} size={42} /><div><strong>{getDisplayName(member.user?.username, lang)}</strong></div>
    <button type="button" className="route-text-button" onClick={() => allow(member)}>{t("Lejo përsëri", "Allow back")}</button>
  </li>)}</ul>;
}
