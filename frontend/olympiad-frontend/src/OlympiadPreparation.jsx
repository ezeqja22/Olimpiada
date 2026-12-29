import React, { useEffect, useState } from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import { BookOpen, ChevronDown, ExternalLink } from "lucide-react";
import { useAuth } from "./context/AuthContext";
import { useLanguage } from "./context/LanguageContext";
import { API, authHeaders } from "./catalogue";
import { loginIntent } from "./navigation";
import MathRenderer from "./MathRenderer";

export default function OlympiadPreparation({ guide }) {
  const sq = useLanguage().lang === "sq";
  const { currentUser, authLoading } = useAuth();
  const userId = currentUser?.id;
  const summary = guide.preparation;
  const [result, setResult] = useState(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!summary || userId == null) return;
    let active = true;
    setResult(null);
    axios.get(API + "/core/olympiads/" + guide.slug + "/practice", { headers: authHeaders() })
      .then(({ data }) => {
        if (active) setResult({ userId, slug: guide.slug, groups: data.groups, failed: !Array.isArray(data.groups) });
      }).catch(() => {
        if (active) setResult({ userId, slug: guide.slug, failed: true });
      });
    return () => { active = false; };
  }, [guide.slug, summary, userId, version]);
  if (!summary) return null;
  const state = result?.userId === userId && result?.slug === guide.slug ? result : null;
  const projects = summary.kind === "projects";
  const destination = "/olympiads/" + guide.slug;
  return <section className="guide-preparation" aria-labelledby="preparation-heading">
    <div className="guide-preparation__intro">
      <div><h2 id="preparation-heading">{sq ? "Përgatitu për garën" : "Prepare for the competition"}</h2>
        <p>{summary.level}</p></div>
      <div className="guide-preparation__count"><BookOpen size={20} aria-hidden="true" /><strong>{summary.count}</strong> {sq ? (projects ? "detyra model" : "ushtrime model") : (projects ? "practice tasks" : "practice exercises")}</div>
    </div>
    <p className="guide-preparation__note">{sq
      ? "Materiale origjinale orientuese, jo teza zyrtare të viteve të mëparshme."
      : "Original introductory practice, not official past papers."}</p>
    {summary.archives?.length > 0 && <div className="guide-preparation__archives">
      <h3>{sq ? "Teza, modele dhe arkiva" : "Past papers, samples and archives"}</h3>
      <ul>{summary.archives.map(({ title, url }) => <li key={url}><a className="route-link" href={url} target="_blank" rel="noreferrer">{title} <ExternalLink size={13} aria-hidden="true" /></a></li>)}</ul>
    </div>}
    {!currentUser ? <>
      <ul className="guide-preparation__preview">{summary.groups.map(group => <li key={group.title}><span>{group.title}</span><span>{group.count} {sq ? "detyra" : "tasks"}</span></li>)}</ul>
      {authLoading ? <p role="status">{sq ? "Duke ngarkuar…" : "Loading…"}</p> :
        <div className="route-actions guide-preparation__actions">
          <Link className="route-button" to="/login" state={loginIntent(destination)}>{sq ? "Hyr për të parë ushtrimet" : "Sign in to view exercises"}</Link>
          <Link className="route-button route-button--line" to="/signup" state={loginIntent(destination)}>{sq ? "Krijo llogari" : "Create an account"}</Link>
        </div>}
    </> : state?.failed ? <p role="alert">{sq ? "Materialet nuk u ngarkuan." : "The practice materials could not be loaded."} <button className="route-text-button" type="button" onClick={() => setVersion(v => v + 1)}>{sq ? "Provo përsëri" : "Retry"}</button></p>
      : !state?.groups ? <p role="status">{sq ? "Duke ngarkuar ushtrimet…" : "Loading exercises…"}</p>
      : <div className="guide-preparation__groups">{state.groups.map((group, i) => <details key={group.title}>
          <summary><span>{group.title}</span><span className="guide-preparation__group-count">{group.items.length} {sq ? "detyra" : "tasks"} <ChevronDown size={18} aria-hidden="true" /></span></summary>
          <ol start={1 + state.groups.slice(0, i).reduce((count, g) => count + g.items.length, 0)}>{group.items.map((item, j) => <li key={j}><MathRenderer text={item} /></li>)}</ol>
        </details>)}</div>}
  </section>;
}
