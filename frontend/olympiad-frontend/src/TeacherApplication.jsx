import React, { useEffect, useRef, useState } from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import ApplicationAnswers from "./components/ApplicationAnswers";
import SitePageIntro from "./components/SitePageIntro";
import { PeakScene } from "./components/Landscape";
import { useAuth } from "./context/AuthContext";
import { useLanguage } from "./context/LanguageContext";
import { loginIntent, subjects, subjectLabel } from "./navigation";
import { API, authHeaders } from "./catalogue";
import { accountError } from "./accountText";
import { shortDate, utcMillis } from "./dates";
import { fullAddress, teachingLevels } from "./teacherApplication";
import "./routePages.css";
import "./TeacherApplication.css";

const EMPTY = {
  first_name: "", last_name: "", birth_date: "", phone: "", city: "", subject: "Mathematics", levels: [], school: "",
  years_teaching: "", qualifications: "", olympiad_experience: "", profile_link: "", bio: "",
};
// The profile shows this much of the introduction.
const BIO_LENGTH = 250;

/** The last unsent answers of this visit, else what the applicant sent before, else an empty form. */
function startingAnswers(draftKey, sent) {
  try {
    const draft = JSON.parse(sessionStorage.getItem(draftKey));
    if (draft) return { ...EMPTY, ...draft };
  } catch { /* An unreadable draft is ignored. */ }
  const known = Object.fromEntries(Object.entries(sent || {}).filter(([name, value]) => name in EMPTY && value != null));
  return { ...EMPTY, ...known, bio: (known.bio || "").slice(0, BIO_LENGTH) };
}

function ApplicationForm({ user, sent, onSent }) {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const draftKey = `olimpiada_teacher_application_${user.id}`;
  const [form, setForm] = useState(() => startingAnswers(draftKey, sent));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const levels = useRef(null);
  const change = (name, value) => {
    const next = { ...form, [name]: value };
    setForm(next);
    try { sessionStorage.setItem(draftKey, JSON.stringify(next)); } catch { /* The form works without a draft. */ }
  };
  const field = (name) => ({ required: true, value: form[name], onChange: (event) => change(name, event.target.value) });
  const optional = <small>{t("Jo e detyrueshme.", "Optional.")}</small>;
  const submit = async (event) => {
    event.preventDefault();
    if (!form.levels.length) {
      setError(t("Zgjidh të paktën një nivel.", "Choose at least one level."));
      levels.current.querySelector("input").focus();
      return;
    }
    setBusy(true); setError("");
    try {
      const { data } = await axios.post(`${API}/experience/teacher/apply`, { ...form, years_teaching: Number(form.years_teaching), profile_link: fullAddress(form.profile_link) }, { headers: authHeaders() });
      sessionStorage.removeItem(draftKey);
      onSent(data);
      window.scrollTo?.({ top: 0 });
    } catch (failure) {
      setError(accountError(failure, lang, "Aplikimi nuk u dërgua. Kontrollo të dhënat dhe provo përsëri.", "The application was not sent. Check your details and try again."));
      setBusy(false);
    }
  };
  return <form className="route-form teacher-form" onSubmit={submit}>
    <fieldset>
      <legend>{t("Të dhënat e tua", "About you")}</legend>
      <div className="route-pair">
        <label className="route-field">{t("Emri", "First name")}<input autoComplete="given-name" minLength={2} maxLength={90} {...field("first_name")} /></label>
        <label className="route-field">{t("Mbiemri", "Last name")}<input autoComplete="family-name" minLength={2} maxLength={90} {...field("last_name")} /></label>
      </div>
      <div className="route-pair">
        <label className="route-field">{t("Datëlindja", "Date of birth")}<input type="date" autoComplete="bday" max={new Date().toISOString().slice(0, 10)} {...field("birth_date")} /></label>
        <label className="route-field">{t("Qyteti", "City")}<input autoComplete="address-level2" minLength={2} maxLength={90} {...field("city")} /></label>
      </div>
      <label className="route-field">{t("Telefoni", "Phone")}<input type="tel" autoComplete="tel" maxLength={30} pattern="[+]?[0-9 \(\)\/.\-]{6,29}" title={t("Vetëm numra, p.sh. +355 69 123 4567", "Numbers only, for example +355 69 123 4567")} {...field("phone")} />
        <small>{t("E përdorim vetëm nëse duhet të sqarojmë diçka për aplikimin.", "We use it only if we need to clarify something in your application.")}</small></label>
    </fieldset>
    <fieldset>
      <legend>{t("Mësimdhënia", "Your teaching")}</legend>
      <div className="route-pair">
        <label className="route-field">{t("Lënda", "Subject")}<select {...field("subject")}>{subjects.map((subject) => <option key={subject} value={subject}>{subjectLabel(subject, lang)}</option>)}</select></label>
        <label className="route-field">{t("Vite mësimdhënie", "Years of teaching")}<input type="number" inputMode="numeric" min={0} max={60} step={1} {...field("years_teaching")} /></label>
      </div>
      <div className="teacher-levels" role="group" aria-labelledby="teacher-levels-label" ref={levels}>
        <span id="teacher-levels-label">{t("Kujt i jep mësim?", "Who do you teach?")}</span>
        <div>{teachingLevels.map(([value, sq, en]) => <label className="route-check" key={value}>
          <input type="checkbox" checked={form.levels.includes(value)} onChange={(event) => change("levels", event.target.checked ? [...form.levels, value] : form.levels.filter((level) => level !== value))} />{t(sq, en)}
        </label>)}</div>
      </div>
      <label className="route-field">{t("Shkolla ku jep mësim", "School where you teach")}<input autoComplete="organization" maxLength={160} {...field("school")} required={false} />{optional}</label>
    </fieldset>
    <fieldset>
      <legend>{t("Përgatitja dhe përvoja", "Training and experience")}</legend>
      <label className="route-field">{t("Kualifikimet", "Qualifications")}<textarea rows={4} minLength={5} maxLength={2000} {...field("qualifications")} />
        <small>{t("Diploma, licenca, trajnime dhe vendet ku ke dhënë mësim.", "Degrees, licences, training and places where you have taught.")}</small></label>
      <label className="route-field">{t("Përvoja me olimpiadat", "Olympiad experience")}<textarea rows={4} maxLength={3000} {...field("olympiad_experience")} required={false} />
        <small>{t("Jo e detyrueshme. Nxënës që ke përgatitur, gara ku ke marrë pjesë ose rezultate.", "Optional. Students you have prepared, competitions you took part in, or results.")}</small></label>
      <label className="route-field">{t("Lidhje te CV-ja ose profili yt", "Link to your CV or profile")}<input inputMode="url" autoComplete="url" spellCheck={false} maxLength={280} placeholder="linkedin.com/in/…" pattern="\s*(https?:\/\/)?[^\s:\/]+\.[^\s]+\s*" title={t("Një adresë interneti, p.sh. linkedin.com/in/emri", "A web address, for example linkedin.com/in/name")} {...field("profile_link")} required={false} />{optional}</label>
    </fieldset>
    <fieldset>
      <legend>{t("Prezantimi për nxënësit", "Introduction for students")}</legend>
      <label className="route-field">{t("Disa fjali për veten", "A few sentences about yourself")}<textarea rows={4} minLength={25} maxLength={BIO_LENGTH} {...field("bio")} />
        <small>{t("Ky tekst shfaqet në faqe dhe në profilin tënd pas miratimit.", "This text appears on the site and on your profile once you are approved.")} {form.bio.length}/{BIO_LENGTH}</small></label>
    </fieldset>
    <div className="teacher-form__end">
      <p className="route-note">{t("Pas miratimit, në faqe shfaqen edhe emri, mbiemri dhe lënda. Përgjigjet e tjera i shohin vetëm administratorët. Do të të përgjigjemi te", "Once you are approved, the site also shows your name and subject. Only administrators see your other answers. We will reply to")} {user.email}.</p>
      {error && <p role="alert" className="route-error">{error}</p>}
      <div className="route-actions"><button className="route-button" disabled={busy}>{busy ? t("Duke dërguar…", "Sending…") : t("Dërgo aplikimin", "Send application")}</button></div>
    </div>
  </form>;
}

/** The way from no account to the first class. `current` is the step the reader is on, counted from 0. */
function Steps({ current, brief = false }) {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const steps = [
    [t("Krijo një llogari falas", "Create a free account"), t("Mësuesit nisin me të njëjtën llogari si të gjithë. Me të lidhim aplikimin dhe klasat e tua.", "Teachers start with the same account as everyone. It keeps your application and your classes together.")],
    [t("Verifiko emailin", "Verify your email"), t("Të dërgojmë një kod. Pasi ta shkruash, kthehesh vetë te ky aplikim.", "We send you a code. Once you enter it, you come straight back to this application.")],
    [t("Plotëso aplikimin", "Fill in the application"), t("Na trego për lëndën, kualifikimet dhe përvojën tënde.", "Tell us about your subject, qualifications and experience.")],
    [t("Prit përgjigjen", "Wait for the answer"), t("Një administrator e lexon aplikimin. Përgjigjja të vjen me email dhe te njoftimet në faqe.", "An administrator reads your application. The answer comes by email and in your notifications on the site.")],
    [t("Hap klasën tënde", "Open your class"), t("Pas miratimit krijon klasa dhe u jep nxënësve materiale, detyra dhe teste.", "Once approved, you create classes and give students materials, homework and tests.")],
  ];
  return <ol className="teacher-steps">{steps.map(([title, text], index) => <li key={title} className={index < current ? "is-done" : undefined} aria-current={index === current ? "step" : undefined}>
    <strong>{title}{index < current && <span className="visually-hidden">, {t("e kryer", "done")}</span>}</strong>
    {(!brief || index === current) && <p>{text}</p>}
  </li>)}</ol>;
}

function StartWithAccount() {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  return <>
    <h2>{t("Si bëhesh mësues", "How to become a teacher")}</h2>
    <Steps />
    <div className="teacher-start route-actions">
      <Link className="route-button" to="/signup" state={loginIntent("/teacher/apply")}>{t("Krijo llogari dhe apliko", "Create an account and apply")}</Link>
      <Link className="route-link" to="/login" state={loginIntent("/teacher/apply")}>{t("Kam llogari, hyr", "I have an account, sign in")}</Link>
    </div>
  </>;
}

export default function TeacherApplicationPage() {
  const { currentUser } = useAuth();
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const [application, setApplication] = useState(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!currentUser) return undefined;
    let active = true;
    setFailed(false);
    axios.get(`${API}/experience/teacher/me`, { headers: authHeaders() })
      .then(({ data }) => { if (active) setApplication(data); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [currentUser, version]);

  const status = application?.status;
  const note = application?.review_note;
  const canApply = [undefined, null, "student", "user"].includes(currentUser?.role);
  const content = () => {
    if (!currentUser) return <StartWithAccount />;
    if (failed) return <p role="alert">{t("Aplikimi nuk u ngarkua.", "Your application could not be loaded.")} <button type="button" className="route-text-button" onClick={() => setVersion((value) => value + 1)}>{t("Provo përsëri", "Try again")}</button></p>;
    if (!application) return <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>;
    if (status === "approved") return <div className="teacher-answer"><h2>{t("Aplikimi u miratua", "Your application was approved")}</h2>{note && <p>{note}</p>}<Link className="route-link" to="/learning?tab=classrooms">{t("Hap klasat e mia", "Open my classes")}</Link></div>;
    if (status === "pending") return <>
      <div className="teacher-answer" role="status"><h2>{t("Aplikimi u dërgua", "Your application was sent")}</h2><p>{t("Po e shqyrtojmë. Do të të njoftojmë me email dhe në faqe kur të ketë një përgjigje.", "We are reviewing it. We will let you know by email and on the site when there is an answer.")}</p></div>
      {application.answers && <section className="teacher-sent"><h3>{t("Çfarë dërgove më", "What you sent on")} {shortDate(utcMillis(application.submitted_at), lang)}</h3><ApplicationAnswers answers={application.answers} /></section>}
    </>;
    if (!canApply) return <p>{t("Kjo llogari ka tashmë një rol tjetër, prandaj nuk mund të aplikojë.", "This account already has another role, so it cannot apply.")} <Link to="/support">{t("Na shkruaj", "Write to us")}</Link> {t("nëse do të japësh mësim me të.", "if you want to teach with it.")}</p>;
    return <>
      {status === "rejected" && <div className="teacher-answer"><h2>{t("Aplikimi nuk u miratua", "Your application was not approved")}</h2>{note && <p>{note}</p>}<p>{t("Mund ta korrigjosh më poshtë dhe ta dërgosh përsëri.", "You can correct it below and send it again.")}</p></div>}
      <ApplicationForm user={currentUser} sent={application.answers} onSent={setApplication} />
    </>;
  };
  const step = { pending: 3, approved: 4 }[status] ?? 2;
  return <main className="route-page">
    <SitePageIntro contentKey="page_teacher_application" scene={<PeakScene />} title={t("Apliko si mësues", "Apply as a teacher")} />
    <div className="route-wrap route-body route-columns teacher-apply">
      <div>{content()}</div>
      <aside className="route-aside">
        {currentUser ? canApply || status !== "not_applied" ? <section><h2>{t("Si funksionon", "How it works")}</h2><Steps current={step} brief /></section> : null
          : <section><h2>{t("Çfarë do të të pyesim", "What we will ask you")}</h2>
            <p>{t("Të dhënat dhe telefonin, lëndën dhe nivelin, kualifikimet, vitet e mësimdhënies dhe përvojën me olimpiadat. Mund të shtosh edhe një lidhje te CV-ja.", "Your details and phone, subject and level, qualifications, years of teaching and olympiad experience. You can also add a link to your CV.")}</p></section>}
        <section><h2>{t("Kush i sheh të dhënat", "Who sees your details")}</h2>
          <p>{t("Pas miratimit, faqja shfaq emrin, mbiemrin, lëndën dhe prezantimin tënd. Të tjerat i shihni vetëm ti dhe administratorët.", "Once you are approved, the site shows your first and last name, subject and introduction. Only you and the administrators see the rest.")}</p></section>
        <section><h2>{t("Ke një pyetje?", "Have a question?")}</h2><Link className="route-link" to="/support">{t("Na pyet", "Ask us")}</Link></section>
      </aside>
    </div>
  </main>;
}
