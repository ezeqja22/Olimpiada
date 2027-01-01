import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Menu, Info, X } from "lucide-react";
import Layout from "./components/Layout";
import RoutePage from "./components/RoutePage";
import ForumChat from "./components/ForumChat";
import ForumForm from "./components/ForumForm";
import { Banned, Members, Problems } from "./components/ForumLists";
import ForumRail from "./components/ForumRail";
import { LevelPeak, PeakScene } from "./components/Landscape";
import { UserAvatar } from "./components/problem-detail/commentUi";
import { useConfirm } from "./components/ConfirmProvider";
import { useToast } from "./components/ToastProvider";
import { useAuth } from "./context/AuthContext";
import { forumCan, forumRequest, isSiteStaff } from "./forums";
import { useDialogFocus } from "./hooks/useDialogFocus";
import { useForumActions, useRepeated, useText } from "./hooks/useForum";
import { useForumLive } from "./hooks/useForumLive";
import { subjectLabel } from "./navigation";
import ForumInviteModal from "./ForumInviteModal";
import MathRenderer from "./MathRenderer";
import "./Forums.css";
import "./ForumRoom.css";

export default function ForumDetail() {
  const { forumId } = useParams();
  const [forums, setForums] = useState(null);
  // The list outlives a change of forum, so it does not blink while the next chat loads.
  const loadForums = () => forumRequest("get", "/my-forums").then(setForums).catch(() => setForums((current) => current || []));
  // New messages in the other forums arrive over the open forum's connection.
  const [session, setSession] = useState(0);
  useRepeated(loadForums, session ? 120 : 20, true, session);
  const change = useCallback((id, fields) => setForums((current) => current && current.map((item) => (String(item.id) === String(id) ? { ...item, ...fields(item) } : item))), []);
  useEffect(() => () => change(forumId, () => ({ unread_count: 0 })), [forumId, change]);
  const onActivity = ({ forum_id, last_message, own }) => change(forum_id, (item) => ({
    last_message, unread_count: own || String(forum_id) === forumId ? item.unread_count : (item.unread_count || 0) + 1,
  }));
  return <Forum key={forumId} forumId={forumId} forums={forums} onJoined={loadForums} onSession={setSession} onActivity={onActivity} />;
}

function Forum({ forumId, forums, onJoined, onSession, onActivity }) {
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
  const [lastSeen, setLastSeen] = useState(undefined);
  const [messages, setMessages] = useState(null);
  const [panel, setPanel] = useState(null);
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
  const present = isMember && lastSeen !== undefined;
  const feed = useRef(null);
  const live = useForumLive(forumId, {
    present,
    onEvent: (event) => {
      if (event.type === "online") setOnline(event);
      else if (event.type === "activity") onActivity({ ...event, own: event.author_id === currentUser?.id });
      else feed.current?.(event);
    },
    // Joined, removed, banned, another role, or the forum is gone: ask again, and show what is true now.
    onAccess: () => { loadForum(); loadMembers(); },
    onLeave: () => { forumRequest("delete", `/${forumId}/online`).catch(() => {}); },
  });
  const { session } = live;
  useEffect(() => { onSession(session); }, [session, onSession]);
  // Presence lasts one minute on the server, so it is renewed twice a minute. The live connection does it too.
  useRepeated(async () => {
    try {
      const answer = await forumRequest("post", `/${forumId}/online`);
      setLastSeen((current) => (current === undefined ? answer?.last_seen || null : current));
      setOnline(await forumRequest("get", `/${forumId}/online-count`));
    } catch {
      setLastSeen((current) => current || null);
    }
  }, 30, isMember && !(session && present));

  const closePanel = useCallback(() => setPanel(null), []);
  const pane = useDialogFocus(panel === "about", closePanel);

  if (error) return <RoutePage><div className="route-wrap route-body">
    <h1>{error === 403 ? t("Ky forum është privat", "This forum is private") : error === 404 ? t("Forumi nuk u gjet", "Forum not found") : t("Forumi nuk u ngarkua", "The forum could not be loaded")}</h1>
    <p>{error === 403 ? t("Për të hyrë duhet një ftesë ose miratimi i krijuesit.", "You need an invitation or the creator's approval to enter.") : error === 404 ? t("Mund të jetë fshirë.", "It may have been deleted.") : t("Kontrollo lidhjen dhe provo përsëri.", "Check your connection and try again.")}</p>
    <div className="route-actions">{error !== 403 && error !== 404 && <button type="button" className="route-button" onClick={loadForum}>{t("Provo përsëri", "Try again")}</button>}<Link className="route-link" to="/forums">{t("Të gjitha forumet", "All forums")}</Link></div>
  </div></RoutePage>;
  if (!forum) return <Layout isFullWidth className="route-page forum-room"><div className="room">
    <ForumRail forums={forums} currentId={forumId} open={false} onClose={closePanel} />
    <section className="room-main"><header className="room-bar" /><p className="room-list" role="status">{t("Duke ngarkuar…", "Loading…")}</p></section>
    <aside className="room-pane" />
  </div></Layout>;

  const tabs = [
    ["about", t("Forumi", "Forum")],
    ["problems", t("Problemet", "Problems"), problems?.length],
    ["members", t("Anëtarët", "Members"), forum.member_count],
    ...(manages ? [["banned", t("Të përjashtuar", "Banned")]] : []),
  ];
  const tab = tabs.some(([id]) => id === params.get("tab")) ? params.get("tab") : "about";
  const refresh = () => { loadForum(); loadMembers(); };
  const join = async () => {
    if (await attempt(() => forumRequest("post", `/${forumId}/join`), "Nuk u bashkove dot në forum.", "You could not join the forum.")) { refresh(); onJoined(); }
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

  const latest = messages?.at(-1);
  const listed = forums?.map((item) => (String(item.id) !== forumId ? item : {
    ...item, unread_count: 0,
    last_message: latest ? { author: latest.author?.username, message_type: latest.message_type, text: latest.content, created_at: latest.created_at } : item.last_message,
  }));
  const shared = messages?.findLast((message) => message.message_type === "problem")?.problem_id;
  const topic = problems?.find((problem) => problem.id === shared) || problems?.[0];
  const people = `${forum.member_count} ${forum.member_count === 1 ? t("anëtar", "member") : t("anëtarë", "members")}`;
  const here = online?.online_count > 0 ? `, ${online.online_count} ${t("në bisedë tani", "in the chat now")}` : "";

  return <Layout isFullWidth className="route-page forum-room"><div className="room">
    <ForumRail forums={listed} currentId={forumId} open={panel === "forums"} onClose={closePanel} />
    <section className="room-main" aria-label={forum.title}>
      <header className="room-bar">
        <button type="button" className="room-icon room-open-rail" onClick={() => setPanel("forums")} aria-label={t("Hap listën e forumeve", "Open the list of forums")}><Menu size={24} aria-hidden="true" /></button>
        <div><h1>{forum.title}</h1><p>{people}{here}</p></div>
        <PeakScene />
        <button type="button" className="room-icon room-open-pane" onClick={() => setPanel("about")} aria-label={t("Rreth forumit", "About this forum")}><Info size={24} aria-hidden="true" /></button>
      </header>
      {topic && <Link className="room-strip" to={`/problem/${topic.id}?from=forum&forumId=${forumId}`}>
        <LevelPeak level={topic.competition_level} /><span>{t("Problemi i bisedës", "Problem under discussion")}<strong><MathRenderer text={topic.title} /></strong></span></Link>}
      <ForumChat forumId={forumId} forumTitle={forum.title} takesPart={takesPart} canType={isMember} lastSeen={isMember ? lastSeen : null} can={can} currentUser={currentUser} live={live} feed={feed}
        onJoin={forum.is_private ? null : join} onMessages={setMessages} onProblemAdded={loadProblems} />
    </section>
    <aside className={`room-pane${panel === "about" ? " is-open" : ""}`} ref={pane} tabIndex={-1} aria-label={t("Rreth forumit", "About this forum")}>
      <button type="button" className="room-icon room-close" onClick={closePanel} aria-label={t("Mbyll", "Close")}><X size={22} aria-hidden="true" /></button>
      <nav className="room-tabs" aria-label={t("Pjesët e forumit", "Forum sections")}>
        {tabs.map(([id, label, count]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => setParams(id === "about" ? {} : { tab: id }, { replace: true })}>{label}{count > 0 && ` (${count})`}</button>)}
      </nav>
      {tab === "problems" && <Problems problems={problems} forumId={forumId} />}
      {tab === "members" && (members ? <Members members={members} forumId={forumId} can={can} manages={manages} currentUser={currentUser} onChange={refresh} />
        : <p>{t("Lista e anëtarëve shihet pasi të bashkohesh në forum.", "You can see the members after you join the forum.")}</p>)}
      {tab === "banned" && <Banned forumId={forumId} onChange={refresh} />}
      {tab === "about" && <>
        {topic && <section className="room-topic"><h2>{t("Problemi i bisedës", "Problem under discussion")}</h2>
          <LevelPeak level={topic.competition_level} />
          <h3><Link to={`/problem/${topic.id}?from=forum&forumId=${forumId}`}><MathRenderer text={topic.title} /></Link></h3>
          <div className="room-topic__text"><MathRenderer text={topic.description} /></div>
          <p className="route-note">{[subjectLabel(topic.subject, lang), topic.level !== "Any Level" && topic.level, topic.year].filter(Boolean).join(", ")}</p>
        </section>}
        {online?.members?.length > 0 && <section><h2>{t("Në bisedë", "In the chat")}</h2>
          <ul className="room-faces">{online.members.slice(0, 7).map((member) => <li key={member.id} title={member.username}><UserAvatar user={member} size={44} /><span className="visually-hidden">{member.username}</span></li>)}
            {online.members.length > 7 && <li className="room-faces__more">+{online.members.length - 7}</li>}</ul></section>}
        <section><h2>{t("Rreth forumit", "About this forum")}</h2>
          <p>{forum.description || t("Krijuesi nuk ka shkruar ende një përshkrim.", "The creator has not written a description yet.")}</p>
          {topics && <p className="route-note">{t("Temat", "Topics")}: {topics}</p>}
          <p className="route-note">{facts}, {forum.member_count} {t("nga", "of")} {forum.max_members} {t("vende të zëna", "places taken")}</p>
          {!isMember && !forum.is_private && <button type="button" className="route-button" onClick={join}>{t("Bashkohu në forum", "Join the forum")}</button>}
        </section>
        {(manages || (isMember && role !== "creator")) && <section className="forum-manage"><h2>{t("Veprime", "Actions")}</h2>
          {manages && <><button type="button" className="route-text-button" onClick={() => setDialog("invite")}>{t("Fto anëtarë", "Invite members")}</button>
            <button type="button" className="route-text-button" onClick={() => setDialog("edit")}>{t("Ndrysho forumin", "Edit forum")}</button></>}
          {isMember && role !== "creator" && <button type="button" className="route-text-button" onClick={leave}>{t("Dil nga forumi", "Leave forum")}</button>}
          {currentUser?.can_delete_forums && <button type="button" className="route-text-button route-text-button--danger" onClick={remove}>{t("Fshi forumin", "Delete forum")}</button>}
        </section>}
      </>}
    </aside>
    {panel && <button type="button" className="room-shade" tabIndex={-1} aria-label={t("Mbyll", "Close")} onClick={closePanel} />}
    {dialog === "invite" && <ForumInviteModal forumId={forumId} onClose={() => setDialog(null)} onInvite={refresh} />}
    {dialog === "edit" && <ForumForm forum={forum} onSave={save} onClose={() => setDialog(null)} />}
  </div></Layout>;
}
