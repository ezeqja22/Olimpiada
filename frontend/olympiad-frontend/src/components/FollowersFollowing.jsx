import React, { useEffect, useState } from "react";
import axios from "axios";
import { Link, useParams } from "react-router-dom";
import RoutePage, { BackLink } from "./RoutePage";
import FollowButton from "./FollowButton";
import { UserAvatar } from "./problem-detail/commentUi";
import { useToast } from "./ToastProvider";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { useFeatureSettings } from "../hooks/useFeatureSettings";
import { API, authHeaders } from "../catalogue";
import { getDisplayName, isDeletedUser } from "../utils";
import "../Profile.css";

export default function FollowersFollowing({ type }) {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const { userId } = useParams();
  const { currentUser } = useAuth();
  const { showToast } = useToast();
  const { checkFeatureEnabled, showFeatureDisabledAlert } = useFeatureSettings();
  const [lists, setLists] = useState(null);
  const [followed, setFollowed] = useState({});
  const [busy, setBusy] = useState(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    const headers = authHeaders();
    setLists(null); setFailed(false);
    Promise.all([axios.get(`${API}/auth/followers/${userId}`, { headers }), axios.get(`${API}/auth/following/${userId}`, { headers })])
      .then(async ([followers, following]) => {
        const ids = [...new Set([...followers.data, ...following.data].map((user) => user.id))];
        const status = ids.length ? await axios.post(`${API}/auth/follow/status/bulk`, ids, { headers }).catch(() => ({ data: {} })) : { data: {} };
        if (!active) return;
        setFollowed(status.data || {});
        setLists({ followers: followers.data, following: following.data });
      })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [userId, version]);

  const toggle = async (id) => {
    if (!checkFeatureEnabled("following_enabled")) { showFeatureDisabledAlert("Following"); return; }
    setBusy(id);
    try {
      await axios({ method: followed[id] ? "delete" : "post", url: `${API}/auth/follow/${id}`, data: {}, headers: authHeaders() });
      setFollowed((old) => ({ ...old, [id]: !old[id] }));
    } catch {
      showToast(t("Ndryshimi nuk u ruajt. Provo përsëri.", "The change was not saved. Please try again."), "error");
    } finally { setBusy(null); }
  };

  const titles = { followers: t("Ndjekësit", "Followers"), following: t("Të ndjekurit", "Following") };
  const users = lists?.[type];
  return <RoutePage><div className="route-wrap route-body"><div className="connections-page">
    <BackLink to="/profile" />
    <h1 className="route-title">{titles[type]}</h1>
    <nav className="route-tabs" aria-label={t("Lidhjet", "Connections")}>
      {Object.keys(titles).map((key) => <Link key={key} to={`/${key}/${userId}`} replace aria-current={type === key ? "page" : undefined}>{titles[key]}{lists && <span>{lists[key].length}</span>}</Link>)}
    </nav>
    {failed ? <p role="alert">{t("Lista nuk u ngarkua.", "The list could not be loaded.")} <button type="button" className="route-text-button" onClick={() => setVersion((value) => value + 1)}>{t("Provo përsëri", "Try again")}</button></p>
      : !users ? <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>
        : !users.length ? <p>{type === "followers" ? t("Ende nuk ka ndjekës.", "No followers yet.") : t("Ende nuk ndjek askënd.", "Not following anyone yet.")}</p>
          : <ul className="route-rows">{users.map((user) => <li className="connection" key={user.id}>
            <Link to={currentUser?.id === user.id ? "/profile" : `/user/${encodeURIComponent(user.username)}`}>
              <UserAvatar user={user} size={52} />
              <span><strong>{getDisplayName(user.username, lang)}</strong>{user.bio && <span className="route-note">{user.bio}</span>}</span>
            </Link>
            {currentUser && currentUser.id !== user.id && <FollowButton isFollowing={Boolean(followed[user.id])} onFollow={() => toggle(user.id)} onUnfollow={() => toggle(user.id)} loading={busy === user.id} isDeletedUser={isDeletedUser(user.username)} />}
          </li>)}</ul>}
  </div></div></RoutePage>;
}
