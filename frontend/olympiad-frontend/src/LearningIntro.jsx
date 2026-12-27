import React from "react";
import { Link } from "react-router-dom";
import RoutePage from "./components/RoutePage";
import { useLanguage } from "./context/LanguageContext";
import { loginIntent } from "./navigation";
import classroom from "./assets/journey/classroom.webp";
import "./Learning.css";
import "./LearningIntro.css";

/** What Learning is, for visitors without an account. */
export default function LearningIntro() {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const parts = [
    [t("Grupet", "Classrooms"), t("Mësuesi krijon grupin, të fton dhe cakton orët. Ora e radhës shfaqet në kryefaqen tënde.", "A teacher creates the classroom, invites you and sets the lessons. The next one appears on your homepage.")],
    [t("Materiale", "Materials"), t("Shënime dhe ushtrime sipas lëndës, me formula që lexohen qartë edhe në telefon.", "Notes and exercises by subject, with formulas that read clearly on a phone too.")],
    [t("Detyra dhe teste", "Homework and tests"), t("Mësuesi cakton afatin. Te testet cakton edhe kohën: ajo nis kur e hap testin dhe testi mbyllet kur mbaron.", "The teacher sets the deadline. Tests also have a time limit: it starts when you open the test, and the test closes when it runs out.")],
    [t("Progresi", "Progress"), t("Pikët dhe komentet mblidhen në një faqe. Mund ta ndash me prindin.", "Your scores and comments are kept on one page. You can share it with a parent.")],
  ];
  return <RoutePage className="learning-page learning-intro">
    <header className="class-head"><div className="route-wrap">
      <div><h1>{t("Mësimi", "Learning")}</h1><p>{t("Orë me një mësues, materiale, detyra dhe teste, të gjitha në një vend.", "Lessons with a teacher, materials, homework and tests in one place.")}</p>
        <div className="route-actions"><Link className="route-button" to="/signup" state={loginIntent("/learning")}>{t("Krijo llogari", "Create an account")}</Link><Link className="route-button route-button--line" to="/login" state={loginIntent("/learning")}>{t("Hyr", "Log in")}</Link></div></div>
      <section className="chalkboard"><h2>{t("Si fillon", "How to start")}</h2>
        <ol><li>{t("Krijo llogarinë dhe konfirmo emailin.", "Create your account and confirm your email.")}</li><li>{t("Jepi mësuesit emrin e përdoruesit.", "Give your username to your teacher.")}</li><li>{t("Prano ftesën e grupit.", "Accept the classroom invitation.")}</li></ol></section>
    </div></header>
    <div className="route-wrap route-body learning-intro__body">
      <dl>{parts.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}</dl>
      <div><img src={classroom} width="1280" height="840" loading="lazy" decoding="async" alt={t("Nxënës në bankat e klasës ndjekin një shpjegim për numrat e thjeshtë", "Students at their desks follow a lesson on prime numbers")} />
        <p>{t("Jep mësim?", "Do you teach?")} <Link to="/teacher/apply">{t("Apliko si mësues", "Apply as a teacher")}</Link></p></div>
    </div>
  </RoutePage>;
}

