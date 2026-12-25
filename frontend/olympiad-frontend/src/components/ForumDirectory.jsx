import React from "react";
import { Link } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext";
import { subjectLabel } from "../navigation";
import "../Forums.css";

const pine = (x, y, h) => <path key={x} d={`M${x - h * 0.24} ${y}L${x} ${y - h}L${x + h * 0.24} ${y}Z`} fill="#0b2a21" />;
/** Tents and a campfire at the right end of the forums heading. */
export function CampScene() {
  return <svg className="camp-scene" viewBox="0 130 700 240" aria-hidden="true" focusable="false">
    <path d="M-900 300 -700 270 -320 235 0 262 150 160 280 240 430 140 600 250 700 200 900 270 1500 190V430H-900Z" fill="#2f735a" />
    <path d="M-900 345Q-300 292 0 310 350 275 700 310H1500V430H-900Z" fill="#123c2f" />
    {[[50, 320, 120], [110, 318, 86], [650, 320, 130]].map((tree) => pine(...tree))}
    <path d="M130 350 220 220 310 350Z" fill="#f5cf7a" /><path d="M220 220 310 350H262Z" fill="#e2b567" /><path d="M198 350 220 278 242 350Z" fill="#123c2f" />
    <path d="M470 350 550 235 630 350Z" fill="#b93f20" /><path d="M550 235 630 350H588Z" fill="#8f2f18" />
    <g className="camp-fire"><path d="M385 285c6 22 30 30 30 56 0 18-14 27-30 27s-30-9-30-27c0-24 26-32 30-56Z" fill="#e0592f" /><path d="M386 318c3 12 14 18 14 30 0 10-7 15-15 15s-14-5-14-14c0-12 12-18 15-31Z" fill="#f5cf7a" /></g>
    <path d="M340 372 432 358M340 358 432 372" stroke="#a87b3c" strokeWidth="10" strokeLinecap="round" />
  </svg>;
}

/** One forum in a list. `children` are its actions. */
export function ForumRow({ forum, to, children }) {
  const { lang } = useLanguage(), sq = lang === "sq";
  const facts = [
    subjectLabel(forum.subject, lang),
    forum.level,
    forum.is_private && (sq ? "Forum privat" : "Private forum"),
    forum.is_approved === false && (sq ? "Në pritje të miratimit" : "Waiting for approval"),
    forum.member_count !== undefined && `${forum.member_count} ${forum.member_count === 1 ? (sq ? "anëtar" : "member") : (sq ? "anëtarë" : "members")}`,
  ].filter(Boolean);
  return <li className="forum-row">
    <div>
      <h2>{to ? <Link to={to}>{forum.title}</Link> : forum.title}</h2>
      {forum.description && <p>{forum.description}</p>}
      <p className="route-note">{facts.join(", ")}</p>
    </div>
    <div className="forum-row__actions">{children}</div>
  </li>;
}
