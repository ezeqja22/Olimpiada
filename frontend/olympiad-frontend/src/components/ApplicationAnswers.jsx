import React from "react";
import { useLanguage } from "../context/LanguageContext";
import { shortDate } from "../dates";
import { subjectLabel } from "../navigation";
import { levelNames } from "../teacherApplication";
import "./ApplicationAnswers.css";

/** What an applicant wrote, for the applicant and for administrators. Older applications lack some answers. */
export default function ApplicationAnswers({ answers, email }) {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const link = /^https?:\/\//i.test(answers.profile_link || "") ? answers.profile_link : "";
  const rows = [
    [t("Emri", "Name"), `${answers.first_name} ${answers.last_name}`],
    [t("Datëlindja", "Date of birth"), shortDate(answers.birth_date, lang)],
    ["Email", email && <a href={`mailto:${email}`}>{email}</a>],
    [t("Telefoni", "Phone"), answers.phone && <a href={`tel:${answers.phone.replace(/[^+\d]/g, "")}`}>{answers.phone}</a>],
    [t("Qyteti", "City"), answers.city],
    [t("Lënda", "Subject"), subjectLabel(answers.subject, lang)],
    [t("Nivelet", "Levels"), levelNames(answers.levels, lang)],
    [t("Vite mësimdhënie", "Years of teaching"), answers.years_teaching?.toString()],
    [t("Shkolla", "School"), answers.school],
    [t("Kualifikimet", "Qualifications"), answers.qualifications],
    [t("Përvoja me olimpiadat", "Olympiad experience"), answers.olympiad_experience],
    [t("CV ose profili", "CV or profile"), link && <a href={link} target="_blank" rel="noopener noreferrer">{link}</a>],
    [t("Prezantimi në profil", "Profile introduction"), answers.bio],
  ];
  return <dl className="application-answers">
    {rows.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>;
}
