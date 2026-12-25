import React, { useEffect, useState } from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import MathRenderer from "../MathRenderer";
import ImageViewer from "./ImageViewer";
import { LevelPeak } from "./Landscape";
import { UserAvatar } from "./problem-detail/commentUi";
import { API, authHeaders } from "../catalogue";
import { subjectLabel } from "../navigation";
import { dateTime, utcMillis } from "../dates";
import { getDisplayName } from "../utils";
import { useLanguage } from "../context/LanguageContext";

function SharedProblem({ id, forumId }) {
  const { lang } = useLanguage(), sq = lang === "sq";
  const [problem, setProblem] = useState(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let active = true;
    axios.get(`${API}/auth/problems/id/${id}`, { headers: authHeaders() })
      .then(({ data }) => { if (active) setProblem(data); })
      .catch(() => { if (active) setMissing(true); });
    return () => { active = false; };
  }, [id]);
  if (missing) return <p className="route-note">{sq ? "Ky problem nuk është më i disponueshëm." : "This problem is no longer available."}</p>;
  if (!problem) return <p className="route-note">{sq ? "Duke ngarkuar problemin…" : "Loading the problem…"}</p>;
  const facts = [subjectLabel(problem.subject, lang), problem.level !== "Any Level" && problem.level, problem.year].filter(Boolean);
  return <div className="forum-problem">
    <LevelPeak level={problem.competition_level} />
    <div><h3><Link to={`/problem/${problem.id}?from=forum&forumId=${forumId}`}><MathRenderer text={problem.title} /></Link></h3>
      <div className="forum-problem__text"><MathRenderer text={problem.description} /></div>
      <p className="route-note">{facts.join(", ")}</p></div>
  </div>;
}

/** What a message says: text with formulas, a picture or a shared problem. */
export function MessageBody({ message, forumId }) {
  const { lang } = useLanguage();
  const [open, setOpen] = useState(false);
  const picture = message.message_type === "image" ? message.content : message.attachment_type?.startsWith("image") ? message.attachment_url : null;
  if (message.message_type === "problem" && message.problem_id) return <SharedProblem id={message.problem_id} forumId={forumId} />;
  return <>
    {message.message_type !== "image" && message.content && <div className="forum-text"><MathRenderer text={message.content} /></div>}
    {picture && <button type="button" className="forum-picture" onClick={() => setOpen(true)}><img src={picture} alt={lang === "sq" ? "Hap figurën" : "Open the picture"} loading="lazy" /></button>}
    {open && <ImageViewer images={[picture]} index={0} onIndex={() => {}} onClose={() => setOpen(false)} />}
  </>;
}

/** A message or a reply with its author and time. `children` are its actions. */
export default function ForumMessage({ message, forumId, className = "", children, ...rest }) {
  const { lang } = useLanguage();
  return <article className={`forum-message ${className}`.trim()} {...rest}>
    <UserAvatar user={message.author} size={42} />
    <div>
      <header><strong>{getDisplayName(message.author?.username, lang)}</strong> <time className="route-note" dateTime={message.created_at}>{dateTime(utcMillis(message.created_at), lang)}</time></header>
      <MessageBody message={message} forumId={forumId} />
      {children}
    </div>
  </article>;
}
