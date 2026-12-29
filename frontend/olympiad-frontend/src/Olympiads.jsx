import React, { useEffect, useState } from "react";
import axios from "axios";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import { useLanguage } from "./context/LanguageContext";
import { competitionLabel } from "./competition";
import { guideSubjectLabel, subjects, subjectLabel } from "./navigation";
import { API, authHeaders, CatalogueState, textKey, useCatalogue } from "./catalogue";
import MathRenderer from "./MathRenderer";
import SitePageIntro from "./components/SitePageIntro";
import { LevelPeak } from "./components/Landscape";
import { OlympiadRange, SnowPeak } from "./components/OlympiadRange";
import { Roadmap, EditorialFacts } from "./OlympiadEditorial";
import OlympiadPreparation from "./OlympiadPreparation";
import { olympiadHead } from "./seo.mjs";
import "./Olympiads.css";

const scopeOrder = ["national", "regional", "international"];
const scopes = { national: ["Kombëtare", "National"], regional: ["Rajonale", "Regional"], international: ["Ndërkombëtare", "International"] };
const levelOf = { national: "national", regional: "balkan_european", international: "international" };

/** Problems from the same subject and level as the competition. Only members can search them. */
function PracticeProblems({ guide }) {
  const { lang } = useLanguage();
  const { currentUser } = useAuth();
  const [problems, setProblems] = useState([]);
  const subject = subjects.find((value) => subjectLabel(value, "sq") === guide.subject);
  const competition = levelOf[guide.scope];
  useEffect(() => {
    setProblems([]);
    if (!currentUser || !subject) return undefined;
    let active = true;
    axios.get(API + "/auth/search/advanced", { params: { subjects: subject, competition, limit: 4 }, headers: authHeaders() })
      .then(({ data }) => { if (active) setProblems(data.problems || []); })
      .catch(() => {});
    return () => { active = false; };
  }, [currentUser?.id, subject, competition]);
  if (!problems.length) return null;
  return <section>
    <h2>{lang === "sq" ? "Ushtrime nga platforma" : "Platform problems"}</h2>
    <ul className="route-rows guide-problems">{problems.map((problem) => <li key={problem.id}>
      <Link to={"/problem/" + problem.id}><LevelPeak level={problem.competition_level} label={competitionLabel(problem.competition_level, lang)} /><span><MathRenderer text={problem.title} /></span></Link>
    </li>)}</ul>
  </section>;
}

function Guide({ guide }) {
  const sq = useLanguage().lang === "sq";
  const photo = guide.editorial?.photo_url;
  return <>
    <header className="sun-head guide-head">
      {!photo && <SnowPeak className="guide-head__peak" />}
      <div className="route-wrap">
        <Link className="route-link" to="/olympiads">{sq ? "Të gjitha olimpiadat" : "All olympiads"}</Link>
        <h1 data-long={guide.acronym.length > 6 || undefined} data-page-title={olympiadHead(guide).title}>{guide.acronym}</h1>
        <p>{guide.name}</p>
        {photo && <img className="sun-head__photo" src={photo} alt={guide.name} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} />}
      </div>
    </header>
    <section className="guide-climb"><Roadmap row={guide} sq={sq} heading={sq ? "Rruga për të marrë pjesë" : "How to take part"} /></section>
    <div className="route-wrap route-body route-columns">
      <article className="guide-text">
        <EditorialFacts row={guide} sq={sq} />
        <h2>{sq ? "Pse ka rëndësi" : "Why it matters"}</h2><p>{guide.importance}</p>
        <h2>{sq ? "Historiku" : "History"}</h2><p>{guide.history}</p>
        <OlympiadPreparation guide={guide} />
      </article>
      <aside className="route-aside">
        <section><h2>{sq ? "Kush merr pjesë" : "Who can take part"}</h2><p>{guide.audience}</p></section>
        <section className="guide-links">
          <h2>{sq ? "Njoftimet zyrtare" : "Official information"}</h2>
          <a className="route-link" href={guide.source_url} target="_blank" rel="noreferrer">{sq ? "Faqja e garës" : "Competition site"}</a>
          {guide.local_url && guide.local_url !== guide.source_url && <a className="route-link" href={guide.local_url} target="_blank" rel="noreferrer">{sq ? "Njoftimet në Shqipëri" : "Albanian announcements"}</a>}
          {guide.editorial?.organizers?.map(([name, url]) => <a className="route-link" key={url} href={url} target="_blank" rel="noreferrer">{name}</a>)}
        </section>
        <PracticeProblems guide={guide} />
      </aside>
    </div>
  </>;
}

export default function Olympiads() {
  const sq = useLanguage().lang === "sq";
  const catalogue = useCatalogue("/public/olympiads");
  const [query, setQuery] = useState("");
  const { slug } = useParams();
  const rows = catalogue.rows || [];
  const selected = rows.find((row) => row.slug === slug);
  if (selected) return <main className="olympiads-page"><Guide key={selected.id} guide={selected} /></main>;

  const found = rows.filter((row) => textKey([row.name, row.acronym, row.subject, row.importance].join(" ")).includes(textKey(query.trim())))
    .sort((a, b) => scopeOrder.indexOf(a.scope) - scopeOrder.indexOf(b.scope));
  const groups = [...new Set(found.map((row) => row.subject))].sort((a, b) => found.filter((row) => row.subject === b).length - found.filter((row) => row.subject === a).length);
  return <main className="olympiads-page">
    <SitePageIntro contentKey="page_olympiads" title={sq ? "Olimpiadat" : "Olympiads"} subtitle={sq ? "Nga gara kombëtare deri te ajo botërore. Zgjidh një majë dhe shiko si merret pjesë." : "From the national competition to the world one. Pick a peak to see how to take part."}>
      <OlympiadRange guides={rows} />
    </SitePageIntro>
    <div className="route-wrap route-body">
      {slug && catalogue.rows && <p role="status">{sq ? "Olimpiada nuk u gjet." : "Olympiad not found."}</p>}
      {!catalogue.rows ? <CatalogueState state={catalogue} /> : <>
        <div className="olympiads-tools">
          <h2>{sq ? "Sipas lëndës" : "By subject"}</h2>
          <label className="route-field"><span className="visually-hidden">{sq ? "Kërko olimpiadat" : "Search olympiads"}</span>
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={sq ? "Emri i garës, p.sh. IMO" : "Competition name, e.g. IMO"} /></label>
        </div>
        {!found.length && <p role="status">{sq ? "Nuk u gjet asnjë olimpiadë." : "No olympiads found."}</p>}
        <div className="route-rows">{groups.map((subject) => <section className="olympiad-row" key={subject}>
          <h3>{guideSubjectLabel(subject, sq ? "sq" : "en")}</h3>
          <ul>{found.filter((row) => row.subject === subject).map((row) => <li key={row.id}>
            <Link to={"/olympiads/" + row.slug}><strong>{row.scope === "national" ? scopes.national[sq ? 0 : 1] : row.acronym}</strong><span>{row.name}</span></Link>
          </li>)}</ul>
        </section>)}</div>
      </>}
    </div>
  </main>;
}
