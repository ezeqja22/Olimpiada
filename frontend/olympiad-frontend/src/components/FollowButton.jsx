import React from "react";
import { useLanguage } from "../context/LanguageContext";
import "./FollowButton.css";

export default function FollowButton({ isFollowing, onFollow, onUnfollow, loading = false, size = "md", isDeletedUser = false }) {
  const { lang } = useLanguage(), sq = lang === "sq";
  // A deleted account can only be unfollowed.
  if (isDeletedUser && !isFollowing) return null;
  const label = isFollowing ? (sq ? "Duke ndjekur" : "Following") : sq ? "Ndiq" : "Follow";
  return <button
    type="button"
    className={`follow-button follow-button--${size}`}
    aria-pressed={Boolean(isFollowing)}
    title={isFollowing ? (sq ? "Mos e ndiq më" : "Unfollow") : undefined}
    disabled={loading}
    onClick={(event) => { event.stopPropagation(); (isFollowing ? onUnfollow : onFollow)(); }}
  >{label}</button>;
}
