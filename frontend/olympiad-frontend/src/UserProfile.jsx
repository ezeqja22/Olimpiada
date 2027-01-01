import React, { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { Link, useSearchParams } from "react-router-dom";
import RoutePage from "./components/RoutePage";
import MemberHeader from "./components/MemberHeader";
import ActivityHeatmap from "./components/ActivityHeatmap";
import ProfileDialog from "./components/ProfileDialog";
import ImageViewer from "./components/ImageViewer";
import ProblemCard from "./components/feed/ProblemCard";
import MathRenderer from "./MathRenderer";
import { LevelPeak } from "./components/Landscape";
import { useToast } from "./components/ToastProvider";
import { useConfirm } from "./components/ConfirmProvider";
import { useLanguage } from "./context/LanguageContext";
import { useProblemActions } from "./hooks/useProblemActions";
import { API, authHeaders } from "./catalogue";
import { shortDate, utcMillis } from "./dates";
import { subjectLabel } from "./navigation";
import "./Profile.css";
import "./SignupDetails.css";
import {EducationProfile} from "./EducationFields";

function Empty({ children, to, action }) {
  return <div className="profile-empty"><p>{children}</p>{to && <Link className="route-link" to={to}>{action}</Link>}</div>;
}

function Drafts({ drafts, onDelete }) {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  if (!drafts.length) return <Empty to="/create-problem?from=/profile" action={t("Shkruaj një problem", "Write a problem")}>{t("Nuk ke drafte. Ruaje një problem si draft kur do ta mbarosh më vonë.", "You have no drafts. Save a problem as a draft when you want to finish it later.")}</Empty>;
  return <>
    <p className="route-note">{t("Draftet i sheh vetëm ti.", "Only you can see your drafts.")}</p>
    <ul className="route-rows">{drafts.map((draft) => <li className="profile-row" key={draft.id}>
      <LevelPeak level={draft.competition_level} />
      <div>
        <h2><Link to={`/create-problem?draft=${draft.id}&from=/profile`}>{draft.title ? <MathRenderer text={draft.title} /> : t("Pa titull", "Untitled")}</Link></h2>
        <p className="route-note">{[subjectLabel(draft.subject, lang), draft.level !== "Any Level" && draft.level].filter(Boolean).join(", ")}</p>
        <p className="route-note">{t("Ndryshuar më", "Changed on")} {shortDate(utcMillis(draft.updated_at), lang)}</p>
      </div>
      <button type="button" className="route-text-button route-text-button--danger" onClick={() => onDelete(draft.id)}>{t("Fshi", "Delete")}</button>
    </li>)}</ul>
  </>;
}

function Comments({ comments }) {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const [onlySolutions, setOnlySolutions] = useState(false);
  if (!comments.length) return <Empty to="/feed" action={t("Shfleto problemet", "Browse problems")}>{t("Nuk ke komentuar ende.", "You have not commented yet.")}</Empty>;
  const solutions = comments.filter((comment) => comment.is_solution);
  const shown = onlySolutions ? solutions : comments;
  return <>
    {solutions.length > 0 && <label className="route-check"><input type="checkbox" checked={onlySolutions} onChange={(event) => setOnlySolutions(event.target.checked)} />{t("Vetëm zgjidhjet e pranuara", "Accepted solutions only")} ({solutions.length})</label>}
    <ul className="route-rows">{shown.map((comment) => <li className="profile-comment" key={comment.id}>
      <h2><Link to={`/problem/${comment.problem_id}?from=/profile&comment=${comment.id}#comment-${comment.id}`}><MathRenderer text={comment.problem?.title} /></Link></h2>
      <div className="profile-comment__text"><MathRenderer text={comment.text} /></div>
      <p className="route-note">{shortDate(utcMillis(comment.created_at), lang)}{comment.is_solution && `, ${t("zgjidhje e pranuar", "accepted solution")}`}</p>
    </li>)}</ul>
  </>;
}

export default function UserProfile() {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const [profile, setProfile] = useState(null);
  const [drafts, setDrafts] = useState([]);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [pictureOpen, setPictureOpen] = useState(false);
  const [params, setParams] = useSearchParams();
  const tab = ["bookmarks", "drafts", "comments"].includes(params.get("tab")) ? params.get("tab") : "problems";

  useEffect(() => {
    let active = true;
    setFailed(false);
    const getProfile = () => axios.get(API + "/auth/user/profile", {headers:authHeaders(), timeout:20000});
    getProfile().catch(async error => {
      if (!active || (error.response && error.response.status < 500)) throw error;
      await new Promise(resolve => setTimeout(resolve, 600));
      if (!active) throw error;
      return getProfile();
    })
      .then(({ data }) => { if (!active) return;
        if (!data?.user) { setFailed(true); return; }
        const rows = list => Array.isArray(list) ? list.filter(Boolean) : [];
        setProfile({...data, problems:rows(data.problems), bookmarks:rows(data.bookmarks), comments:rows(data.comments)}); }).catch(() => { if (active) setFailed(true); });
    axios.get(`${API}/auth/drafts`, { headers: authHeaders() })
      .then(({ data }) => { if (active && Array.isArray(data)) setDrafts(data.filter(Boolean)); }).catch(() => {});
    return () => { active = false; };
  }, [version]);

  const saved = useMemo(() => (profile?.bookmarks || []).map((bookmark) => bookmark.problem).filter(Boolean), [profile]);
  const ids = useMemo(() => [...new Set([...(profile?.problems || []), ...saved].map((problem) => problem.id))], [profile, saved]);
  const actions = useProblemActions(ids);
  const setEditing = (editing) => setParams((old) => { const next = new URLSearchParams(old); if (editing) next.set("edit", "1"); else next.delete("edit"); return next; }, { replace: true });

  if (!profile) return <RoutePage><div className="route-wrap profile-loading">
    {failed ? <p role="alert">{t("Profili nuk u ngarkua.", "The profile could not be loaded.")} <button type="button" className="route-text-button" onClick={() => setVersion((value) => value + 1)}>{t("Provo përsëri", "Try again")}</button></p>
      : <p role="status">{t("Duke ngarkuar profilin…", "Loading your profile…")}</p>}
  </div></RoutePage>;

  const { user, problems, comments } = profile;
  const deleteDraft = async (id) => {
    if (!await confirm({ title: t("Fshi draftin?", "Delete the draft?"), message: t("Drafti nuk mund të kthehet më.", "The draft cannot be recovered."), confirmText: t("Fshi", "Delete"), cancelText: t("Anulo", "Cancel"), variant: "danger" })) return;
    try {
      await axios.delete(`${API}/auth/drafts/${id}`, { headers: authHeaders() });
      setDrafts((old) => old.filter((draft) => draft.id !== id));
      showToast(t("Drafti u fshi.", "Draft deleted."), "success");
    } catch {
      showToast(t("Drafti nuk u fshi. Provo përsëri.", "The draft was not deleted. Please try again."), "error");
    }
  };
  const tabs = [["problems", t("Problemet e mia", "My problems"), problems.length], ["bookmarks", t("Të ruajtura", "Saved"), saved.length],
    ["drafts", t("Draftet", "Drafts"), drafts.length], ["comments", t("Komentet", "Comments"), comments.length]];
  const list = tab === "problems" ? problems.map((problem) => ({ ...problem, author: user })) : saved;

  return <RoutePage>
    <MemberHeader user={user} followers={user.follower_count} following={user.following_count}
      peaksTitle={t("Problemet dhe komentet e tua çdo muaj", "Your problems and comments each month")}
      dates={[...problems, ...comments].map((item) => item.created_at)} onPicture={user.profile_picture ? () => setPictureOpen(true) : undefined}>
      <button type="button" className="route-button route-button--line" onClick={() => setEditing(true)}>{t("Ndrysho profilin", "Edit profile")}</button>
    </MemberHeader>
    <div className="route-wrap route-body">
      <EducationProfile key={user.id} user={user} onSaved={fields=>setProfile(old=>({...old,user:{...old.user,...fields}}))}/>
      <ActivityHeatmap key={user.id} />
      <div className="profile-bar">
        <nav className="route-tabs" aria-label={t("Pjesët e profilit", "Profile sections")}>
          {tabs.map(([key, name, count]) => <Link key={key} to={key === "problems" ? "/profile" : `/profile?tab=${key}`} aria-current={tab === key ? "page" : undefined}>{name}<span>{count}</span></Link>)}
        </nav>
        <Link className="route-button" to="/create-problem?from=/profile">{t("Shto problem", "Add a problem")}</Link>
      </div>
      {tab === "drafts" ? <Drafts drafts={drafts} onDelete={deleteDraft} />
        : tab === "comments" ? <Comments comments={comments} />
          : list.length ? list.map((problem) => <ProblemCard key={problem.id} problem={problem} currentUser={user} {...actions} showFollow={false} problemHref={`/problem/${problem.id}?from=${encodeURIComponent(`/profile?tab=${tab}`)}`} />)
            : tab === "problems" ? <Empty to="/create-problem?from=/profile" action={t("Shkruaj të parin", "Write your first")}>{t("Nuk ke publikuar ende asnjë problem.", "You have not published any problems yet.")}</Empty>
              : <Empty to="/feed" action={t("Shfleto problemet", "Browse problems")}>{t("Nuk ke ruajtur ende asnjë problem.", "You have not saved any problems yet.")}</Empty>}
    </div>
    {params.has("edit") && <ProfileDialog user={user} onClose={() => setEditing(false)} onChange={(fields) => setProfile((old) => ({ ...old, user: { ...old.user, ...fields } }))} />}
    {pictureOpen && user.profile_picture && <ImageViewer images={[user.profile_picture]} index={0} onIndex={() => {}} onClose={() => setPictureOpen(false)} />}
  </RoutePage>;
}

