import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import Header from "./components/Header";
import SiteFooter from "./components/SiteFooter";
import MathRenderer from "./MathRenderer";
import TrailAhead from "./components/TrailAhead";
import ActivityHeatmap from "./components/ActivityHeatmap";
import { LevelPeak } from "./components/Landscape";
import { useAuth } from "./context/AuthContext";
import { useLanguage } from "./context/LanguageContext";
import { useSiteSettings } from "./hooks/useSiteSettings";
import { API, authHeaders } from "./catalogue";
import { competitionLabel } from "./competition";
import { utcMillis } from "./dates";
import { subjects, subjectLabel, subjectPath } from "./navigation";
import { comingLessons, daysUntil, nextCompetition, openWeekly, openWork, soon, soonInline, waypoints, workPath } from "./memberAgenda";
import "./routePages.css";
import "./Learning.css";
import "./MemberHome.css";

const SOURCES = {
  overview: "/learning/overview",
  items: "/core/courses/items",
  progress: "/experience/progress",
  weekly: "/core/weekly",
  rankings: "/core/weekly/rankings",
  children: "/experience/parent/links",
  problems: "/auth/problems/?page=1&limit=4",
};

/** Loads each part of the page on its own, so that one failure leaves the rest in place. */
function useMemberData() {
  const [data, setData] = useState({}), [failed, setFailed] = useState({}), [loaded, setLoaded] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    Promise.all(Object.entries(SOURCES).map(([key, path]) => axios.get(API + path, { headers: authHeaders() })
      .then((response) => { if (active) { setData((all) => ({ ...all, [key]: response.data })); setFailed((all) => ({ ...all, [key]: false })); } })
      .catch(() => { if (active) setFailed((all) => ({ ...all, [key]: true })); })))
      .then(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, [version]);
  const reload = useCallback(() => setVersion((value) => value + 1), []);
  return { data, failed, loaded, reload };
}

/** The time, kept current while the page stays open. */
function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** What to do first, as one sentence and one button. */
function firstStep({ lessons, work, weekly, incomplete, now, lang, t }) {
  const [lesson] = lessons, starts = lesson && Date.parse(lesson.starts_at);
  if (lesson && starts <= now) return {
    text: t(`Ora “${lesson.title}” ka filluar.`, `The lesson “${lesson.title}” has started.`),
    ...(lesson.meeting_url ? { href: lesson.meeting_url, action: t("Hyr në orë", "Join the lesson") } : { to: `/learning?room=${lesson.room.id}`, action: t("Hap grupin", "Open the classroom") }),
  };
  if (lesson && daysUntil(starts, now) < 2) return {
    text: t(`Ora e radhës: ${lesson.title}. ${soon(starts, lang, now)}.`, `Next lesson: ${lesson.title}. ${soon(starts, lang, now)}.`),
    to: `/learning?room=${lesson.room.id}`, action: t("Përgatitu për orën", "Get ready for the lesson"),
  };
  if (work.length) {
    const due = work[0].closes < Infinity ? t(` Afati i parë: ${soonInline(work[0].closes, lang, now)}.`, ` First deadline: ${soonInline(work[0].closes, lang, now)}.`) : "";
    return {
      text: (work.length === 1 ? t("Ke një punë për të dorëzuar.", "You have one piece of work to hand in.") : t(`Ke ${work.length} punë për të dorëzuar.`, `You have ${work.length} pieces of work to hand in.`)) + due,
      to: workPath(work[0]), action: t("Hap detyrat", "Open your work"),
    };
  }
  if (weekly) return {
    text: t(`Problemi i javës pret zgjidhjen tënde. Afati: ${soonInline(weekly.closes, lang, now)}.`, `The weekly problem is waiting for your solution. Deadline: ${soonInline(weekly.closes, lang, now)}.`),
    to: "/weekly", action: t("Zgjidh problemin e javës", "Solve the weekly problem"),
  };
  if (incomplete) return { text: t("Orët dhe detyrat nuk u ngarkuan. Provo përsëri pas pak.", "Your lessons and homework could not be loaded. Try again in a moment."), to: "/learning", action: t("Hap Mësimin", "Open Learning") };
  return { text: t("Nuk ke afate të hapura. Është kohë e mirë për një problem.", "You have no open deadlines. A good time for a problem."), to: "/feed", action: t("Zgjidh një problem", "Solve a problem") };
}

function Failed({ retry, t }) {
  return <p role="alert">{t("Kjo pjesë nuk u ngarkua.", "This part could not be loaded.")} <button type="button" className="route-text-button" onClick={retry}>{t("Provo përsëri", "Try again")}</button></p>;
}

/** The classroom board: the next lesson, or how to get one. */
function Board({ lesson, overview, username, now, lang, t }) {
  if (lesson) return <section className="chalkboard" aria-label={t("Ora e radhës", "Next lesson")}>
    <p>{Date.parse(lesson.starts_at) <= now ? t("Tani", "Now") : soon(lesson.starts_at, lang, now)}</p>
    <h3>{lesson.title}</h3>
    <p>{lesson.room.title}, {lesson.room.teacher}</p>
    {lesson.objectives && <div className="chalkboard__text"><MathRenderer text={lesson.objectives} /></div>}
    {lesson.meeting_url && <a className="route-button" href={lesson.meeting_url} target="_blank" rel="noreferrer">{t("Hyr në orë", "Join the lesson")}</a>}
  </section>;
  if (overview.classrooms.length || overview.can_teach) return <section className="chalkboard">
    <h3>{t("Asnjë orë e planifikuar", "No lesson planned")}</h3>
    <p>{overview.can_teach ? t("Krijo një grup dhe cakto orën. Nxënësit e shohin këtu.", "Create a classroom and set a lesson. Your students see it here.") : t("Kur mësuesi cakton orën, ajo shfaqet këtu.", "When your teacher sets a lesson, it appears here.")}</p>
  </section>;
  return <section className="chalkboard">
    <h3>{t("Hyr në një grup mësimor", "Join a classroom")}</h3>
    <p>{t("Mësuesi të fton me emrin e përdoruesit. Jepi këtë:", "A teacher invites you by your username. Give them this:")}</p>
    <p className="member-board__name">{username}</p>
    <p>{t("Ftesa shfaqet këtu, bashkë me orët dhe detyrat e grupit.", "The invitation appears here, with the lessons and homework of the class.")}</p>
  </section>;
}

function StudentWork({ items, work, now, lang, t }) {
  const materials = items.filter((item) => item.kind === "material").slice(0, work.length ? 2 : 4);
  const kind = (item) => (item.kind === "test" ? t("Test", "Test") : t("Detyrë", "Homework"));
  const row = (item, note) => <li key={item.id}><Link to={workPath(item)}>{item.title}</Link><span>{note}</span></li>;
  return <>
    <section><h3>{t("Për t’u dorëzuar", "To hand in")}</h3>
      {work.length ? <ul className="member-rows">{work.slice(0, 4).map((item) => row(item, [kind(item), item.duration_minutes && `${item.duration_minutes} min`,
        item.closes < Infinity ? t("afati ", "due ") + soonInline(item.closes, lang, now) : t("pa afat", "no deadline")].filter(Boolean).join(", ")))}</ul>
        : <p>{t("Asgjë për momentin.", "Nothing right now.")}</p>}
      {work.length > 4 && <Link className="route-link" to="/learning?tab=materials">{t(`Shiko të gjitha (${work.length})`, `See all (${work.length})`)}</Link>}
    </section>
    <section><h3>{t("Materialet e fundit", "Latest materials")}</h3>
      {materials.length ? <ul className="member-rows">{materials.map((item) => row(item, subjectLabel(item.subject, lang)))}</ul>
        : <p>{t("Shfaqen këtu sapo një mësues t’i publikojë.", "They appear here as soon as a teacher publishes them.")}</p>}
    </section>
  </>;
}

function TeacherRooms({ rooms, t }) {
  return <section><h3>{t("Grupet e tua", "Your classrooms")}</h3>
    {rooms.length ? <ul className="member-rows">{rooms.slice(0, 5).map((room) => <li key={room.id}><Link to={`/learning?room=${room.id}`}>{room.title}</Link>
      <span>{room.members.length} {t("nxënës", room.members.length === 1 ? "student" : "students")}</span></li>)}</ul>
      : <p>{t("Ende nuk ke krijuar grup.", "You have not created a classroom yet.")}</p>}
    <div className="route-actions member-teach"><Link className="route-link" to="/learning?tab=publish">{t("Publiko materiale", "Publish materials")}</Link><Link className="route-link" to="/learning?tab=assessment">{t("Vlerëso punët", "Grade work")}</Link></div>
  </section>;
}

function Weekly({ challenge, open, progress, rankings, username, now, lang, t }) {
  const me = rankings?.rankings?.find((row) => row.username === username);
  const sent = progress?.weekly?.some((week) => week.id === challenge?.id);
  const state = !challenge ? t("Problemi i radhës ende nuk është publikuar.", "The next problem has not been published yet.")
    : challenge.status === "published" ? t("Rezultatet dhe zgjidhja zyrtare janë publikuar.", "The results and the official solution are out.")
      : sent ? t("Zgjidhja jote u dërgua dhe pret vlerësimin.", "Your solution was sent and is waiting for a grade.")
        : challenge.status === "open" ? t("Afati: ", "Deadline: ") + soonInline(utcMillis(challenge.closes_at), lang, now)
          : t("Dërgimet janë mbyllur. Rezultatet dalin pas vlerësimit.", "Submissions are closed. Results come after grading.");
  return <section className="member-weekly"><h2>{t("Sfida e javës", "Weekly challenge")}</h2>
    {challenge && <h3><MathRenderer text={challenge.problem.title} /></h3>}
    <p>{state}</p>
    {me && <p>{t(`Je në vendin ${me.rank} me ${me.points} pikë gjithsej.`, `You are in place ${me.rank} with ${me.points} points in total.`)}</p>}
    <Link className="route-link" to="/weekly">{open ? t("Zgjidhe tani", "Solve it now") : t("Shiko sfidën dhe renditjen", "See the challenge and the ranking")}</Link>
  </section>;
}

function Progress({ progress, links, t }) {
  const graded = progress.coursework.filter((row) => row.state === "graded").sort((a, b) => utcMillis(b.submitted_at) - utcMillis(a.submitted_at));
  const connected = (links || []).filter((link) => link.status === "approved");
  return <section><h2>{t("Progresi yt", "Your progress")}</h2>
    {graded.length ? <><p>{t(`Mesatarja është ${progress.average} nga 100, në ${graded.length} ${graded.length === 1 ? "punë të vlerësuar" : "punë të vlerësuara"}.`, `Your average is ${progress.average} out of 100, from ${graded.length} graded ${graded.length === 1 ? "piece" : "pieces"} of work.`)}</p>
      <ul className="member-rows member-scores">{graded.slice(0, 3).map((row) => <li key={row.id}><span>{row.title}</span><strong>{row.score}</strong></li>)}</ul></>
      : <p>{t("Pikët dhe komentet e mësuesit shfaqen këtu pas detyrës së parë të vlerësuar.", "Your scores and the teacher’s comments appear here after your first graded work.")}</p>}
    <Link className="route-link" to="/progress">{t("Shiko progresin", "See your progress")}</Link>
    <ActivityHeatmap compact />
    {connected.length > 0 && <><h3 className="member-children">{t("Nxënësit që ndjek", "Students you follow")}</h3>
      <ul className="member-rows">{connected.map((link) => <li key={link.id}><Link to={`/progress/${link.student_id}`}>{link.student}</Link></li>)}</ul></>}
  </section>;
}

function LaterLessons({ lessons, now, lang, t }) {
  return <section><h2>{t("Orët e tjera", "Later lessons")}</h2>
    {lessons.length ? <ul className="member-rows">{lessons.slice(0, 4).map((lesson) => <li key={lesson.id}><Link to={`/learning?room=${lesson.room.id}`}>{lesson.title}</Link><span>{soon(lesson.starts_at, lang, now)}, {lesson.room.title}</span></li>)}</ul>
      : <p>{t("Nuk ke orë të tjera të planifikuara.", "You have no other lessons planned.")}</p>}
    <Link className="route-link" to="/learning?tab=calendar">{t("Hap kalendarin", "Open the calendar")}</Link>
  </section>;
}

/** The homepage of a member who is signed in: what comes next, their lessons, and where they stand. */
export default function MemberHome() {
  const { currentUser } = useAuth();
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const { siteSettings } = useSiteSettings();
  const { data, failed, loaded, reload } = useMemberData();
  const now = useNow();
  useEffect(() => { document.title = siteSettings.site_name || "Olimpiada"; }, [siteSettings.site_name]);

  const { overview, items, progress, rankings, children } = data;
  const teaching = overview?.can_teach === true;
  const lessons = comingLessons(overview, now);
  const work = teaching ? [] : openWork(items, now);
  const challenge = data.weekly?.challenge || null;
  const weekly = teaching ? null : openWeekly(challenge, progress);
  const step = loaded && firstStep({ lessons, work, weekly, incomplete: failed.overview || (failed.items && !teaching), now, lang, t });
  const invitations = overview?.invitations || [];
  const problems = data.problems?.problems || [];
  const loading = <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>;

  return <div className="home-route member-home">
    <Header />
    <main id="main-content" tabIndex={-1}>
      <TrailAhead points={loaded ? waypoints({ lessons, work, weekly }) : []} summit={loaded ? nextCompetition(overview, now) : null} ready={loaded} now={now} lang={lang} t={t}>
        <h1>{t("Përshëndetje", "Hello")}, {currentUser.username}</h1>
        {step ? <><p>{step.text}</p><div className="home-actions">
          {step.href ? <a className="route-button" href={step.href} target="_blank" rel="noreferrer">{step.action}</a> : <Link className="route-button" to={step.to}>{step.action}</Link>}
        </div></> : loading}
      </TrailAhead>

      <section className="member-learning" aria-labelledby="member-learning-title"><div className="route-wrap">
        <header><h2 id="member-learning-title">{t("Mësimi", "Learning")}</h2><Link className="route-button" to="/learning">{t("Hap Mësimin", "Open Learning")}</Link></header>
        {invitations.length > 0 && <div className="member-invitation">{invitations.map((invitation) => <p key={invitation.id}>{t(`${invitation.teacher} të fton në grupin `, `${invitation.teacher} invites you to `)}<strong>{invitation.title}</strong>. <Link to="/learning">{t("Përgjigju ftesës", "Answer the invitation")}</Link></p>)}</div>}
        <div className="member-learning__columns">
          {overview ? <Board lesson={lessons[0]} overview={overview} username={currentUser.username} now={now} lang={lang} t={t} /> : failed.overview ? <Failed retry={reload} t={t} /> : loading}
          <div className="member-work">
            {teaching ? <TeacherRooms rooms={overview.classrooms.filter((room) => room.manage)} t={t} />
              : items && (overview || failed.overview) ? <StudentWork items={items} work={work} now={now} lang={lang} t={t} />
                : failed.items ? <Failed retry={reload} t={t} /> : loading}
          </div>
        </div>
      </div></section>

      <div className="route-wrap member-standing">
        {data.weekly ? <Weekly challenge={challenge} open={Boolean(weekly)} progress={progress} rankings={rankings} username={currentUser.username} now={now} lang={lang} t={t} />
          : <section><h2>{t("Sfida e javës", "Weekly challenge")}</h2>{failed.weekly ? <Failed retry={reload} t={t} /> : loading}</section>}
        {teaching ? <LaterLessons lessons={lessons.slice(1)} now={now} lang={lang} t={t} /> : progress ? <Progress progress={progress} links={children} t={t} />
          : <section><h2>{t("Progresi yt", "Your progress")}</h2>{failed.progress ? <Failed retry={reload} t={t} /> : loading}</section>}
      </div>

      <section className="member-problems" aria-labelledby="member-problems-title"><div className="route-wrap">
        <h2 id="member-problems-title">{t("Probleme të reja", "New problems")}</h2>
        {failed.problems && <Failed retry={reload} t={t} />}
        <ul>{problems.map((problem) => <li key={problem.id}><LevelPeak level={problem.competition_level} label={competitionLabel(problem.competition_level, lang)} />
          <div><h3><Link to={`/problem/${problem.id}`}><MathRenderer text={problem.title} /></Link></h3><p>{[subjectLabel(problem.subject, lang), competitionLabel(problem.competition_level, lang)].filter(Boolean).join(", ")}</p></div></li>)}</ul>
        <nav aria-label={t("Lëndët", "Subjects")}><Link to="/feed">{t("Të gjitha", "All")}</Link>{subjects.map((subject) => <Link to={subjectPath(subject)} key={subject}>{subjectLabel(subject, lang)}</Link>)}</nav>
      </div></section>
    </main>
    <SiteFooter siteName={siteSettings.site_name} />
  </div>;
}
