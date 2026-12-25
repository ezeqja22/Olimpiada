import React from "react";
import { Link } from "react-router-dom";
import { UserAvatar } from "./problem-detail/commentUi";
import { useLanguage } from "../context/LanguageContext";
import { monthName, utcMillis } from "../dates";
import { getDisplayName } from "../utils";
import "./MemberHeader.css";

/** How many of the dates fall in each of the last six months, oldest month first. */
export function lastMonths(dates, now = new Date()) {
  const months = Array.from({ length: 6 }, (_, index) => ({ start: new Date(now.getFullYear(), now.getMonth() - 5 + index, 1), count: 0 }));
  dates.forEach((value) => {
    const date = new Date(utcMillis(value));
    const month = months.find(({ start }) => start.getFullYear() === date.getFullYear() && start.getMonth() === date.getMonth());
    if (month) month.count += 1;
  });
  return months;
}

/** A mountain for each month: the more the member did, the higher it is. */
function MonthPeaks({ title, months }) {
  const { lang } = useLanguage();
  const most = Math.max(...months.map(({ count }) => count));
  return <section className="month-peaks">
    <div className="route-wrap">
      <h2>{title}</h2>
      <ol>{months.map(({ start, count }) => {
        const share = count / most;
        return <li key={start.getTime()}>
          <strong style={{ bottom: `calc(${share} * var(--reach) + 52px)` }}>{count}</strong>
          {count > 0 && <svg viewBox="0 0 240 200" preserveAspectRatio="none" style={{ height: `calc(${share} * var(--reach) + 8px)` }} aria-hidden="true" focusable="false">
            <path className="month-peaks__face" d="M0 200 46 118 62 110 120 0 164 74 180 82 240 200Z" />
            <path className="month-peaks__shade" d="M120 0 164 74 180 82 240 200H150L134 128 146 82Z" />
            {share > 0.6 && <path d="M120 0 146 44 134 38 124 56 112 40 98 50 101 36Z" fill="#fffaf0" />}
          </svg>}
          <span>{monthName(start, lang).slice(0, 3)}<i>{monthName(start, lang).slice(3)}</i></span>
        </li>;
      })}</ol>
    </div>
  </section>;
}

/** Top of a profile: who it is, what they wrote about themselves and their last six months. */
export default function MemberHeader({ user, followers, following, peaksTitle, dates, onPicture, children }) {
  const { lang } = useLanguage(), sq = lang === "sq";
  const months = lastMonths(dates);
  const active = months.some(({ count }) => count > 0);
  return <header className={active ? "sun-head member-head" : "sun-head member-head member-head--quiet"}>
    <div className="route-wrap member-head__top">
      {onPicture ? <button type="button" className="member-head__picture" onClick={onPicture} aria-label={sq ? "Shiko fotografinë" : "View the picture"}><UserAvatar user={user} size={104} /></button> : <UserAvatar user={user} size={104} />}
      <div className="member-head__about">
        <h1>{getDisplayName(user.username, lang)}</h1>
        {user.bio && <p>{user.bio}</p>}
        <nav aria-label={sq ? "Lidhjet" : "Connections"}>
          <Link to={`/followers/${user.id}`}><strong>{followers}</strong> {sq ? "ndjekës" : followers === 1 ? "follower" : "followers"}</Link>
          <Link to={`/following/${user.id}`}><strong>{following}</strong> {sq ? "të ndjekur" : "following"}</Link>
        </nav>
      </div>
      <div className="member-head__actions">{children}</div>
    </div>
    {active && <MonthPeaks title={peaksTitle} months={months} />}
  </header>;
}
