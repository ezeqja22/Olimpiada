import React, { useEffect, useState } from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import { useLanguage } from "./context/LanguageContext";
import { API, authHeaders } from "./catalogue";
import { accountError } from "./accountText";
import "./routePages.css";
import "./Help.css";

const states = {
  pending: { sq: "Pret përgjigjen e prindit", en: "Waiting for the parent" },
  parent_accepted: { sq: "Pret miratimin e nxënësit", en: "Waiting for the student" },
  approved: { sq: "Të lidhur", en: "Connected" },
  rejected: { sq: "Refuzuar", en: "Declined" },
};

export default function FamilyPage() {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const [links, setLinks] = useState(null);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    setFailed(false);
    Promise.all(["parent/links", "student/parent-links"].map((path) => axios.get(`${API}/experience/${path}`, { headers: authHeaders() })))
      .then(([parent, student]) => { if (active) setLinks({ parent: parent.data, student: student.data }); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [version]);
  const answer = async (path) => {
    setBusy(true); setNotice("");
    try {
      await axios.post(`${API}/experience/${path}`, {}, { headers: authHeaders() });
      setNotice(t("Përgjigjja u ruajt.", "Your answer was saved."));
      setVersion((value) => value + 1);
    } catch (error) {
      setNotice(accountError(error, lang, "Përgjigjja nuk u ruajt. Provo përsëri.", "Your answer was not saved. Please try again."));
    } finally { setBusy(false); }
  };
  const group = (kind, title, empty) => <section>
    <h2>{title}</h2>
    {!links[kind].length ? <p className="route-note">{empty}</p> : <ul className="route-rows">{links[kind].map((link) => <li className="family-link" key={link.id}>
      <div><strong>{kind === "parent" ? link.student || `${t("Nxënësi", "Student")} ${link.student_id}` : link.parent || `${t("Prindi", "Parent")} ${link.parent_id}`}</strong><span className="route-note">{states[link.status]?.[lang] || link.status}</span></div>
      {kind === "parent" && link.status === "pending" && <button type="button" className="route-button" disabled={busy} onClick={() => answer(`parent/links/${link.id}/accept`)}>{t("Prano lidhjen", "Accept")}</button>}
      {kind === "student" && link.status === "parent_accepted" && <div className="route-actions">
        <button type="button" className="route-button" disabled={busy} onClick={() => answer(`student/parent-links/${link.id}/approve?approve=true`)}>{t("Lejo", "Approve")}</button>
        <button type="button" className="route-button route-button--line" disabled={busy} onClick={() => answer(`student/parent-links/${link.id}/approve?approve=false`)}>{t("Refuzo", "Decline")}</button>
      </div>}
    </li>)}</ul>}
  </section>;

  return <main className="route-page"><div className="route-wrap route-body">
    <h1 className="route-title">{t("Prindër dhe raporte", "Parents and reports")}</h1>
    <div className="route-columns">
      <div className="family-groups">
        {notice && <p role="status">{notice}</p>}
        {failed ? <p role="alert">{t("Lidhjet nuk u ngarkuan.", "The connections could not be loaded.")} <button type="button" className="route-text-button" onClick={() => setVersion((value) => value + 1)}>{t("Provo përsëri", "Try again")}</button></p>
          : !links ? <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>
            : <>{group("parent", t("Fëmijët e mi", "My children"), t("Nuk je lidhur me asnjë nxënës.", "You are not connected to a student."))}
              {group("student", t("Prindërit e mi", "My parents"), t("Nuk je lidhur me asnjë prind.", "You are not connected to a parent."))}</>}
      </div>
      <aside className="route-aside"><section>
        <h2>{t("Si funksionon", "How it works")}</h2>
        <ol className="family-steps">
          <li>{t("Administratori krijon ftesën.", "An administrator creates the invitation.")}</li>
          <li>{t("Prindi e pranon.", "The parent accepts it.")}</li>
          <li>{t("Nxënësi e miraton. Vetëm pastaj prindi merr raporte.", "The student approves it. Only then does the parent receive reports.")}</li>
        </ol>
        <Link className="route-link" to="/support">{t("Kërko një lidhje", "Ask for a connection")}</Link>
      </section></aside>
    </div>
  </div></main>;
}
