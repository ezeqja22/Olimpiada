import React, { useEffect, useState } from "react";
import axios from "axios";
import { Link, useLocation } from "react-router-dom";
import { useLanguage } from "./context/LanguageContext";
import { useConfirm } from "./components/ConfirmProvider";
import { API, authHeaders } from "./catalogue";
import { accountError } from "./accountText";
import "./routePages.css";
import "./Help.css";

const states = {
  parent: {
    pending: { sq: "Të ka ftuar të ndjekësh progresin", en: "Invited you to follow their progress" },
    parent_accepted: { sq: "Pret miratimin e nxënësit", en: "Waiting for the student" },
    approved: { sq: "Të lidhur", en: "Connected" },
    declined: { sq: "E refuzove", en: "You declined" },
    rejected: { sq: "Nxënësi e refuzoi", en: "The student declined" },
  },
  student: {
    pending: { sq: "Pret përgjigjen e prindit", en: "Waiting for the parent" },
    parent_accepted: { sq: "Kërkon të shohë progresin tënd", en: "Asks to see your progress" },
    approved: { sq: "Sheh progresin tënd dhe merr raporte", en: "Sees your progress and receives reports" },
    declined: { sq: "E refuzoi", en: "Declined" },
    rejected: { sq: "E refuzove", en: "You declined" },
  },
};

export default function FamilyPage() {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const { confirm } = useConfirm();
  // A parent who just signed up lands here. Asking them for their own parent's email would make no sense.
  const asParent = new URLSearchParams(useLocation().search).get("view") === "parent";
  const [links, setLinks] = useState(null);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    setFailed(false);
    Promise.all(["parent/links", "student/parent-links"].map((path) => axios.get(`${API}/experience/${path}`, { headers: authHeaders() })))
      .then(([parent, student]) => { if (active) setLinks({ parent: parent.data, student: student.data }); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [version]);
  const send = async (request, done) => {
    setBusy(true); setNotice("");
    try {
      await request();
      setNotice(done);
      return true;
    } catch (error) {
      setNotice(accountError(error, lang, "Përgjigjja nuk u ruajt. Provo përsëri.", "Your answer was not saved. Please try again."));
      return false;
    } finally { setBusy(false); setVersion((value) => value + 1); }
  };
  const answer = (path) => send(() => axios.post(`${API}/experience/${path}`, {}, { headers: authHeaders() }), t("Përgjigjja u ruajt.", "Your answer was saved."));
  const invite = (address) => send(() => axios.post(`${API}/experience/student/parent-invitations`, { email: address }, { headers: authHeaders() }),
    t(`Ftesa u dërgua te ${address}.`, `The invitation was sent to ${address}.`));
  const remove = async (link) => {
    if (await confirm({ title: t("Ta heqim prindin?", "Remove this parent?"), message: t(`${link.parent} nuk do ta shohë më progresin tënd dhe nuk do të marrë raporte.`, `${link.parent} will no longer see your progress or receive reports.`), confirmText: t("Hiq", "Remove") }))
      send(() => axios.delete(`${API}/experience/student/parent-links/${link.id}`, { headers: authHeaders() }), t("Prindi u hoq.", "The parent was removed."));
  };
  const stop = async (link) => {
    if (await confirm({ title: t("T’i ndalim raportet?", "Stop the reports?"), message: t(`Nuk do ta shohësh më progresin e ${link.student}. Për ta rikthyer mund ta pranosh përsëri këtu.`, `You will no longer see the progress of ${link.student}. You can accept again here later.`), confirmText: t("Ndalo", "Stop") }))
      answer(`parent/links/${link.id}/decline`);
  };
  const submit = async (event) => {
    event.preventDefault();
    if (await invite(email.trim())) setEmail("");
  };
  const row = (kind, link, name, actions) => <li className="family-link" key={link.id}>
    <div><strong>{name}</strong><span className="route-note">{kind === "student" && link.status === "pending" && link.expired ? t("Ftesa skadoi", "The invitation expired")
      : kind === "student" && link.status === "pending" && link.email_sent === false && link.email ? t("Emaili nuk u dërgua ende", "The email has not been sent yet") : states[kind][link.status]?.[lang] || link.status}</span></div>
    <div className="route-actions">{actions}</div>
  </li>;
  const button = (label, onClick, kind = "") => <button type="button" className={kind.startsWith("text") ? `route-text-button ${kind === "text-danger" ? "route-text-button--danger" : ""}`.trim() : `route-button ${kind}`.trim()} disabled={busy} onClick={onClick}>{label}</button>;

  return <main className="route-page"><div className="route-wrap route-body">
    <h1 className="route-title">{t("Prindër dhe raporte", "Parents and reports")}</h1>
    <div className="route-columns">
      <div className="family-groups">
        {notice && <p role="status">{notice}</p>}
        {failed ? <p role="alert">{t("Lidhjet nuk u ngarkuan.", "The connections could not be loaded.")} <button type="button" className="route-text-button" onClick={() => setVersion((value) => value + 1)}>{t("Provo përsëri", "Try again")}</button></p>
          : !links ? <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>
            : <>
              {links.parent.length > 0 && <section><h2>{t("Fëmijët e mi", "My children")}</h2>
                <ul className="route-rows">{links.parent.map((link) => row("parent", link, link.student, <>
                  {link.status === "approved" && <><Link className="route-button" to={`/progress/${link.student_id}`}>{t("Shiko progresin", "See progress")}</Link>{button(t("Ndalo raportet", "Stop reports"), () => stop(link), "text-danger")}</>}
                  {["pending", "declined"].includes(link.status) && button(t("Prano", "Accept"), () => answer(`parent/links/${link.id}/accept`), link.status === "declined" ? "route-button--line" : "")}
                  {link.status === "pending" && button(t("Refuzo", "Decline"), () => answer(`parent/links/${link.id}/decline`), "route-button--line")}
                </>))}</ul></section>}
              {asParent && !links.parent.length && <section><h2>{t("Fëmijët e mi", "My children")}</h2>
                <p>{t("Ende nuk je i lidhur me asnjë nxënës. Kërkoji fëmijës të të ftojë nga faqja “Prindër dhe raporte” me emailin e llogarisë tënde. Ftesa do të shfaqet këtu.", "You are not connected to a student yet. Ask your child to invite you from the “Parents and reports” page, using the email of your account. The invitation will appear here.")}</p></section>}
              {(!asParent || links.student.length > 0) && <section><h2>{t("Prindërit e mi", "My parents")}</h2>
                {links.student.length > 0 && <ul className="route-rows">{links.student.map((link) => row("student", link, link.parent, <>
                  {link.status === "parent_accepted" && <>{button(t("Lejo", "Approve"), () => answer(`student/parent-links/${link.id}/approve?approve=true`))}{button(t("Mos lejo", "Do not approve"), () => answer(`student/parent-links/${link.id}/approve?approve=false`), "route-button--line")}</>}
                  {link.status === "pending" && link.email && button(t("Dërgoje përsëri", "Send again"), () => invite(link.email), "text")}
                  {["pending", "approved", "rejected"].includes(link.status) && button(t("Hiq", "Remove"), () => remove(link), "text-danger")}
                </>))}</ul>}
                <form className="family-invite" onSubmit={submit}>
                  <label className="route-field">{t("Emaili i prindit", "Parent's email")}<input type="email" autoComplete="off" spellCheck={false} maxLength={254} required disabled={busy} value={email} onChange={(event) => setEmail(event.target.value)} /></label>
                  <button className="route-button" disabled={busy}>{t("Fto prindin", "Invite parent")}</button>
                </form>
              </section>}
            </>}
      </div>
      <aside className="route-aside"><section>
        <h2>{t("Si funksionon", "How it works")}</h2>
        <ol className="family-steps">
          <li>{asParent ? t("Fëmija shkruan emailin tënd.", "Your child enters your email.") : t("Shkruan emailin e prindit.", "You enter your parent's email.")}</li>
          <li>{asParent ? t("E pranon ftesën këtu ose nga emaili.", "You accept the invitation here or from the email.") : t("Prindi e pranon ftesën nga emaili, edhe pa llogari.", "Your parent accepts from the email, even without an account.")}</li>
          <li>{asParent ? t("Shikon pikët e fëmijës dhe merr një email për çdo rezultat të publikuar të detyrave dhe testeve.", "You see your child's scores and receive an email for each published homework and test result.") : t("Vetëm pas pranimit prindi merr me email çdo rezultat të detyrave dhe testeve. Me një llogari sheh edhe progresin tënd.", "Only after accepting does your parent receive each homework and test result by email. With an account they can also see your progress.")}</li>
        </ol>
        {!asParent && <><p>{t("Je prind? Kërkoji fëmijës të të ftojë me emailin e llogarisë tënde.", "Are you a parent? Ask your child to invite you with the email of your account.")}</p>
        <Link className="route-link" to="/progress">{t("Shiko progresin tënd", "See your own progress")}</Link></>}
      </section></aside>
    </div>
  </div></main>;
}
