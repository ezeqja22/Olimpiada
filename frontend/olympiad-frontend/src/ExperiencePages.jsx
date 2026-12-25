import React, { useEffect, useState } from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import SitePageIntro from "./components/SitePageIntro";
import { PeakScene } from "./components/Landscape";
import { useAuth } from "./context/AuthContext";
import { useLanguage } from "./context/LanguageContext";
import { loginIntent, subjects, subjectLabel } from "./navigation";
import { API, authHeaders } from "./catalogue";
import { accountError } from "./accountText";
import "./routePages.css";
import "./Help.css";

export { default as TeacherWorkspace } from "./TeacherWorkspace";

function ApplicationForm({ email, rejected, onSent }) {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const [form, setForm] = useState({ first_name: "", last_name: "", birth_date: "", subject: "Mathematics", bio: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const field = (name) => ({ required: true, value: form[name], onChange: (event) => setForm({ ...form, [name]: event.target.value }) });
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      onSent((await axios.post(`${API}/experience/teacher/apply`, form, { headers: authHeaders() })).data);
    } catch (failure) {
      setError(accountError(failure, lang, "Aplikimi nuk u dërgua. Kontrollo të dhënat dhe provo përsëri.", "The application was not sent. Check your details and try again."));
      setBusy(false);
    }
  };
  return <form className="route-form help-form" onSubmit={submit}>
    {rejected && <div><h2>{t("Aplikimi nuk u miratua", "Your application was not approved")}</h2><p>{rejected.review_note} {t("Mund ta korrigjosh dhe të aplikosh përsëri.", "You can correct it and apply again.")}</p></div>}
    <div className="route-pair">
      <label className="route-field">{t("Emri", "First name")}<input autoComplete="given-name" minLength={2} maxLength={90} {...field("first_name")} /></label>
      <label className="route-field">{t("Mbiemri", "Last name")}<input autoComplete="family-name" minLength={2} maxLength={90} {...field("last_name")} /></label>
    </div>
    <div className="route-pair">
      <label className="route-field">{t("Datëlindja", "Date of birth")}<input type="date" max={new Date().toISOString().slice(0, 10)} {...field("birth_date")} /></label>
      <label className="route-field">{t("Lënda", "Subject")}<select {...field("subject")}>{subjects.map((subject) => <option key={subject} value={subject}>{subjectLabel(subject, lang)}</option>)}</select></label>
    </div>
    <label className="route-field">{t("Përvoja jote", "Your experience")}<textarea rows={6} minLength={25} maxLength={6000} {...field("bio")} /></label>
    <p className="route-note">{t("Do të të përgjigjemi te", "We will reply to")} {email}.</p>
    {error && <p role="alert" className="route-error">{error}</p>}
    <div className="route-actions"><button className="route-button" disabled={busy}>{busy ? t("Duke dërguar…", "Sending…") : t("Dërgo aplikimin", "Send application")}</button></div>
  </form>;
}

export function TeacherApplicationPage() {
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

  const content = () => {
    if (!currentUser) return <p><Link to="/signup" state={loginIntent("/teacher/apply")}>{t("Krijo llogari", "Create an account")}</Link> {t("ose", "or")} <Link to="/login" state={loginIntent("/teacher/apply")}>{t("hyr", "sign in")}</Link> {t("për të aplikuar.", "to apply.")}</p>;
    if (failed) return <p role="alert">{t("Aplikimi nuk u ngarkua.", "Your application could not be loaded.")} <button type="button" className="route-text-button" onClick={() => setVersion((value) => value + 1)}>{t("Provo përsëri", "Try again")}</button></p>;
    if (!application) return <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>;
    if (application.status === "approved") return <div className="help-form"><h2>{t("Aplikimi u miratua", "Your application was approved")}</h2><p>{application.review_note}</p><Link className="route-link" to="/learning?tab=classrooms">{t("Hap klasat e mia", "Open my classes")}</Link></div>;
    if (application.status === "pending") return <div className="help-form" role="status"><h2>{t("Aplikimi u dërgua", "Your application was sent")}</h2><p>{t("Po e shqyrtojmë. Do të të njoftojmë kur të ketë një përgjigje.", "We are reviewing it. We will let you know when there is an answer.")}</p></div>;
    return <ApplicationForm email={currentUser.email} rejected={application.status === "rejected" ? application : null} onSent={setApplication} />;
  };
  return <main className="route-page">
    <SitePageIntro contentKey="page_teacher_application" scene={<PeakScene />} title={t("Apliko si mësues", "Apply as a teacher")} />
    <div className="route-wrap route-body route-columns">
      <div>{content()}</div>
      <aside className="route-aside"><section>
        <h2>{t("Si funksionon", "How it works")}</h2>
        <ol className="family-steps">
          <li>{t("Na trego lëndën dhe përvojën tënde.", "Tell us your subject and experience.")}</li>
          <li>{t("Një administrator e shqyrton aplikimin.", "An administrator reviews the application.")}</li>
          <li>{t("Pas miratimit mund të krijosh klasa dhe materiale.", "Once approved, you can create classes and materials.")}</li>
        </ol>
        <Link className="route-link" to="/support">{t("Na pyet", "Ask us")}</Link>
      </section></aside>
    </div>
  </main>;
}
