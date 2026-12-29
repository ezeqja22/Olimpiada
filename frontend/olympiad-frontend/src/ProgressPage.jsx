import React, { useEffect, useState } from "react";
import axios from "axios";
import { Link, useParams } from "react-router-dom";
import { useLanguage } from "./context/LanguageContext";
import { API, authHeaders } from "./catalogue";
import { shortDate, utcMillis } from "./dates";
import { subjectLabel } from "./navigation";
import "./Progress.css";
import ActivityHeatmap from "./components/ActivityHeatmap";

const day = (value, lang) => shortDate(utcMillis(value), lang);
const kindName = (kind, t) => (kind === "test" ? t("Test", "Test") : t("Detyrë", "Homework"));

/** The scores in the order they were earned, as a trail over the hills. The list below the chart holds the same values. */
function ScoreTrail({ rows, lang, t }) {
  const points = rows.map((row, index) => ({ ...row, x: rows.length === 1 ? 50 : (index / (rows.length - 1)) * 100 }));
  const path = points.map(({ x, score }) => `${x} ${100 - score}`).join("L");
  return <section className="score-trail">
    <h2>{t("Pikët me radhë", "Scores over time")}</h2>
    <div className="score-trail__plot">
      <div className="score-trail__scale" aria-hidden="true"><span>100</span><span>50</span><span>0</span></div>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <path d={`M0 100L${path}L100 100Z`} className="score-trail__hill" />
        <path d="M0 0H100M0 50H100M0 100H100" className="score-trail__grid" />
        <path d={`M${path}`} className="score-trail__line" />
      </svg>
      <ol>{points.map(({ id, title, score, submitted_at, x }) => <li key={id} tabIndex={0} style={{ left: `${x}%`, top: `${100 - score}%` }}
        data-side={x > 70 ? "left" : x < 30 ? "right" : undefined} aria-label={`${title}: ${score} ${t("nga 100", "out of 100")}, ${day(submitted_at, lang)}`}>
        <span aria-hidden="true"><strong>{score}</strong> {title}<small>{day(submitted_at, lang)}</small></span>
      </li>)}</ol>
    </div>
    <p className="score-trail__ends" aria-hidden="true"><span>{day(rows[0].submitted_at, lang)}</span><span>{day(rows.at(-1).submitted_at, lang)}</span></p>
  </section>;
}

function summary({ average, coursework, viewer }, lang) {
  const count = (state) => coursework.filter((row) => row.state === state).length;
  const graded = count("graded"), waiting = count("waiting"), missed = count("missed");
  if (!coursework.length) return "";
  const own = viewer === "self";
  const parts = lang === "sq" ? [
    graded ? `Mesatarja është ${average} nga 100, në ${graded} ${graded === 1 ? "punë të vlerësuar" : "punë të vlerësuara"}.` : "Ende nuk ka punë të vlerësuara.",
    waiting && `${waiting} ${waiting === 1 ? "pret" : "presin"} vlerësimin.`,
    missed && `${missed} nuk ${missed === 1 ? "u dorëzua" : "u dorëzuan"} në afat.`,
  ] : [
    graded ? `${own ? "Your" : "The"} average is ${average} out of 100, from ${graded} graded ${graded === 1 ? "piece" : "pieces"} of work.` : "Nothing has been graded yet.",
    waiting && `${waiting} ${waiting === 1 ? "is" : "are"} waiting for a grade.`,
    missed && `${missed} ${missed === 1 ? "was" : "were"} not handed in on time.`,
  ];
  return parts.filter(Boolean).join(" ");
}

function Results({ rows, lang, t }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 10);
  return <section>
    <h2>{t("Detyrat dhe testet", "Homework and tests")}</h2>
    {!rows.length ? <p className="route-note">{t("Asgjë nuk është dorëzuar ende.", "Nothing has been handed in yet.")}</p>
      : <ul className="route-rows">{shown.map((row) => <li className="result-row" key={row.id}>
        <div><h3>{row.title}</h3>
          <p className="route-note">{kindName(row.kind, t)}, {subjectLabel(row.subject, lang)}, {day(row.submitted_at, lang)}</p>
          {row.feedback && <p className="result-row__feedback">{row.feedback}</p>}</div>
        <p className="result-row__score">{row.state === "graded" ? <><strong>{row.score}</strong> {t("nga 100", "of 100")}</> : t("Pret vlerësimin", "Waiting for a grade")}</p>
      </li>)}</ul>}
    {rows.length > shown.length && <button type="button" className="route-text-button" onClick={() => setAll(true)}>{t(`Shfaq të gjitha (${rows.length})`, `Show all (${rows.length})`)}</button>}
  </section>;
}

export default function ProgressPage() {
  const { studentId } = useParams();
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState("");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    setFailed(""); setData(null);
    axios.get(`${API}/experience/progress${studentId ? `/${encodeURIComponent(studentId)}` : ""}`, { headers: authHeaders() })
      .then((response) => { if (active) setData(response.data); })
      .catch((error) => { if (active) setFailed([404, 422].includes(error.response?.status) ? "missing" : "error"); });
    return () => { active = false; };
  }, [studentId, version]);

  if (!data) return <main className="route-page"><div className="route-wrap route-body">
    <h1 className="route-title">{t("Progresi", "Progress")}</h1>
    {failed === "missing" ? <><p role="alert">{t("Nuk mund ta shohësh progresin e këtij nxënësi. Lidhja duhet të jetë pranuar nga prindi dhe nxënësi.", "You cannot see this student's progress. The parent and the student must both have agreed to the connection.")}</p><Link className="route-link" to="/family">{t("Prindër dhe raporte", "Parents and reports")}</Link></>
      : failed ? <p role="alert">{t("Progresi nuk u ngarkua.", "The progress could not be loaded.")} <button type="button" className="route-text-button" onClick={() => setVersion((value) => value + 1)}>{t("Provo përsëri", "Try again")}</button></p>
        : <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>}
  </div></main>;

  const own = data.viewer === "self", teacher = data.viewer === "teacher";
  const submitted = data.coursework.filter((row) => row.submitted_at).sort((a, b) => utcMillis(b.submitted_at) - utcMillis(a.submitted_at));
  const trail = submitted.filter((row) => row.state === "graded").slice(0, 12).reverse();
  const due = (row) => (row.due_at ? utcMillis(row.due_at) : Infinity);
  const open = data.coursework.filter((row) => row.state === "open").sort((a, b) => due(a) - due(b));
  const missed = data.coursework.filter((row) => row.state === "missed");
  const lead = summary(data, lang);
  return <main className="route-page progress-page"><div className="route-wrap route-body">
    <h1 className="route-title">{own ? t("Progresi im", "My progress") : t(`Progresi i nxënësit ${data.student.username}`, `Progress of ${data.student.username}`)}</h1>
    {lead && <p className="progress-lead">{lead}</p>}
    {teacher && <p className="route-note">{t("Sheh vetëm punët që mund t’i vlerësosh ti.", "You see only the work that you can grade.")}</p>}
    <ActivityHeatmap key={studentId || "self"} studentId={studentId} />
    <div className="route-columns">
      <div className="progress-main">
        {trail.length > 2 && <ScoreTrail rows={trail} lang={lang} t={t} />}
        <Results rows={submitted} lang={lang} t={t} />
        {own && !submitted.length && <Link className="route-button progress-start" to="/learning?tab=materials">{t("Shiko detyrat dhe testet", "See homework and tests")}</Link>}
      </div>
      <aside className="route-aside">
        {data.subjects.length > 0 && <section><h2>{t("Sipas lëndës", "By subject")}</h2>
          <ul className="subject-scores">{data.subjects.map(({ subject, average, count }) => <li key={subject}>
            <span>{subjectLabel(subject, lang)}</span><strong>{average}</strong>
            <i aria-hidden="true"><b style={{ width: `${average}%` }} /></i>
            <small>{count} {count === 1 ? t("punë e vlerësuar", "graded piece") : t("punë të vlerësuara", "graded pieces")}</small>
          </li>)}</ul></section>}
        {open.length > 0 && <section><h2>{t("Për t’u dorëzuar", "To hand in")}</h2>
          <ul className="route-rows">{open.map((row) => <li key={row.id}><strong>{row.title}</strong><p className="route-note">{row.due_at ? t(`Deri më ${day(row.due_at, lang)}`, `Due ${day(row.due_at, lang)}`) : t("Pa afat", "No deadline")}</p></li>)}</ul></section>}
        {missed.length > 0 && <section><h2>{t("Nuk u dorëzuan në afat", "Not handed in on time")}</h2>
          <ul className="route-rows">{missed.map((row) => <li key={row.id}><strong>{row.title}</strong><p className="route-note">{kindName(row.kind, t)}{row.due_at && `, ${day(row.due_at, lang)}`}</p></li>)}</ul></section>}
        {!teacher && <section><h2>{t("Sfida e javës", "Weekly challenge")}</h2>
          {!data.weekly.length ? <p className="route-note">{t("Ende pa pjesëmarrje.", "Not entered yet.")}</p>
            : <ul className="route-rows">{data.weekly.map((week) => <li key={week.id}><strong>{week.title}</strong>
              <p className="route-note">{shortDate(`${week.week_date}T12:00:00`, lang)}, {week.score != null ? t(`${week.score} nga 10`, `${week.score} of 10`) : week.state === "rejected" ? t("nuk mori pikë", "no points") : week.state === "approved" ? t("e pranuar", "accepted") : t("pret rezultatin", "waiting for the result")}</p></li>)}</ul>}
        </section>}
        {own && <p className="route-note">{t("Prindi sheh të njëjtën faqe vetëm nëse e fton dhe ai pranon.", "A parent sees this same page only if you invite them and they accept.")} <Link to="/family">{t("Fto prindin", "Invite a parent")}</Link></p>}
      </aside>
    </div>
  </div></main>;
}
