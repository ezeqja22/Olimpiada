import React from "react";
import { Link } from "react-router-dom";
import Layout from "../Layout";
import SiteFooter from "../SiteFooter";
import { LevelPeak, PeakScene } from "../Landscape";
import { useLanguage } from "../../context/LanguageContext";
import { subjects, subjectLabel, subjectPath } from "../../navigation";
import "./ProblemsPage.css";

/** Shared page for the list of all problems and the list of one subject. */
export default function ProblemsFrame({ title, intro, subject = null, createTo, children }) {
  const { lang } = useLanguage(), sq = lang === "sq";
  const reaches = sq ? ["Shkollë", "Kombëtare", "Rajonale", "Botërore"] : ["School", "National", "Regional", "World"];
  return <Layout isFullWidth className="problems-page">
    <header className="problems-head">
      <PeakScene />
      <div className="route-wrap"><h1>{title}</h1><p>{intro}</p></div>
    </header>
    <div className="route-wrap problems-body">
      <div className="problems-bar">
        <nav aria-label={sq ? "Lëndët" : "Subjects"}>
          <Link to="/feed" aria-current={subject ? undefined : "page"}>{sq ? "Të gjitha" : "All"}</Link>
          {subjects.map(item => <Link key={item} to={subjectPath(item)} aria-current={item === subject ? "page" : undefined}>{subjectLabel(item, lang)}</Link>)}
        </nav>
        <Link className="route-button" to={createTo}>{sq ? "Shto problem" : "Add a problem"}</Link>
      </div>
      <div className="problems-columns">
        <section className="problems-results" aria-label={sq ? "Lista e problemeve" : "Problem list"}>{children}</section>
        <aside className="problems-aside">
          <section><h2>{sq ? "Niveli i garës" : "Competition level"}</h2>
            <ul className="problems-legend">{reaches.map((label, i) => <li key={label}><LevelPeak reach={i + 1} />{label}</li>)}</ul></section>
          <section><h2>{sq ? "Sfida e javës" : "Weekly challenge"}</h2>
            <p>{sq ? "Një problem i ri çdo javë." : "A new problem every week."}</p>
            <Link className="route-link" to="/weekly">{sq ? "Shiko problemin" : "View the problem"}</Link></section>
          <section><h2>{sq ? "Të tuat" : "Yours"}</h2>
            <Link to="/profile?tab=drafts">{sq ? "Draftet" : "Drafts"}</Link>
            <Link to="/profile?tab=bookmarks">{sq ? "Problemet e ruajtura" : "Saved problems"}</Link></section>
        </aside>
      </div>
    </div>
    <SiteFooter />
  </Layout>;
}
