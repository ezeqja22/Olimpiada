import React, { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { Navigate, useParams } from "react-router-dom";
import RoutePage, { BackLink } from "./components/RoutePage";
import MemberHeader from "./components/MemberHeader";
import FollowButton from "./components/FollowButton";
import ImageViewer from "./components/ImageViewer";
import ProblemCard from "./components/feed/ProblemCard";
import ReportModal from "./ReportModal";
import { useAuth } from "./context/AuthContext";
import { useLanguage } from "./context/LanguageContext";
import { useToast } from "./components/ToastProvider";
import { useFeatureSettings } from "./hooks/useFeatureSettings";
import { useProfileVisibility } from "./hooks/useProfileVisibility";
import { useProblemActions } from "./hooks/useProblemActions";
import { API, authHeaders } from "./catalogue";
import { isDeletedUser } from "./utils";
import "./Profile.css";

export default function PublicUserProfile() {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const { username } = useParams();
  const { currentUser } = useAuth();
  const { showToast } = useToast();
  const { checkFeatureEnabled, showFeatureDisabledAlert } = useFeatureSettings();
  const { canViewProblems } = useProfileVisibility();
  const [profile, setProfile] = useState(null);
  const [problem, setProblem] = useState("");
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [pictureOpen, setPictureOpen] = useState(false);

  useEffect(() => {
    let active = true;
    setProfile(null); setProblem("");
    axios.get(`${API}/auth/user/${encodeURIComponent(username)}`, { headers: authHeaders() })
      .then(({ data }) => { if (active) setProfile(data); })
      .catch((error) => { if (active) setProblem(error.response?.status === 404 ? "missing" : "failed"); });
    return () => { active = false; };
  }, [username, version]);

  const ids = useMemo(() => (profile?.problems || []).map((item) => item.id), [profile]);
  const actions = useProblemActions(ids);

  if (!profile) return <RoutePage><div className="route-wrap profile-loading">
    {problem === "missing" ? <><h1>{t("Ky anëtar nuk u gjet", "Member not found")}</h1><BackLink to="/feed" /></>
      : problem ? <p role="alert">{t("Profili nuk u ngarkua.", "The profile could not be loaded.")} <button type="button" className="route-text-button" onClick={() => setVersion((value) => value + 1)}>{t("Provo përsëri", "Try again")}</button></p>
        : <p role="status">{t("Duke ngarkuar profilin…", "Loading the profile…")}</p>}
  </div></RoutePage>;

  const { user, is_following: following } = profile;
  if (currentUser?.id === user.id) return <Navigate to="/profile" replace />;
  const visible = canViewProblems(user, currentUser, following, profile.is_followed_by_profile_owner);
  const toggleFollow = async () => {
    if (!checkFeatureEnabled("following_enabled")) { showFeatureDisabledAlert("Following"); return; }
    setBusy(true);
    try {
      await axios({ method: following ? "delete" : "post", url: `${API}/auth/follow/${user.id}`, data: {}, headers: authHeaders() });
      setProfile((old) => ({ ...old, is_following: !following, follower_count: old.follower_count + (following ? -1 : 1) }));
    } catch {
      showToast(t("Ndryshimi nuk u ruajt. Provo përsëri.", "The change was not saved. Please try again."), "error");
    } finally { setBusy(false); }
  };

  return <RoutePage>
    <MemberHeader user={user} followers={profile.follower_count} following={profile.following_count}
      peaksTitle={t("Problemet e publikuara çdo muaj", "Problems published each month")} dates={visible ? profile.problems.map((item) => item.created_at) : []}
      onPicture={user.profile_picture ? () => setPictureOpen(true) : undefined}>
      <FollowButton isFollowing={following} onFollow={toggleFollow} onUnfollow={toggleFollow} loading={busy} size="lg" isDeletedUser={isDeletedUser(user.username)} />
      <button type="button" className="route-text-button" onClick={() => setReporting(true)}>{t("Raporto", "Report")}</button>
    </MemberHeader>
    <div className="route-wrap route-body">
      <h2 className="profile-heading">{t("Problemet e publikuara", "Published problems")}</h2>
      {!visible ? <div className="profile-empty"><p>{t("Problemet i shohin vetëm anëtarët që ndjekin njëri-tjetrin.", "Only members who follow each other can see these problems.")}</p></div>
        : profile.problems.length === 0 ? <div className="profile-empty"><p>{t("Ky anëtar nuk ka publikuar ende probleme.", "This member has not published any problems yet.")}</p></div>
          : profile.problems.map((item) => <ProblemCard key={item.id} problem={{ ...item, author: user }} currentUser={currentUser} {...actions} showFollow={false} problemHref={`/problem/${item.id}?from=user&username=${encodeURIComponent(username)}`} />)}
    </div>
    {reporting && <ReportModal isOpen onClose={() => setReporting(false)} reportType="user" targetId={user.id} targetUser={user} />}
    {pictureOpen && <ImageViewer images={[user.profile_picture]} index={0} onIndex={() => {}} onClose={() => setPictureOpen(false)} />}
  </RoutePage>;
}
