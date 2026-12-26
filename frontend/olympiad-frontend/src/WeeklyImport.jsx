import React, { useRef, useState } from "react";
import axios from "axios";
import { shortDate } from "./dates";
import { subjectLabel } from "./navigation";

const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";
const headers = () => ({ Authorization: "Bearer " + localStorage.getItem("token") });

const example = JSON.stringify({
  problems: [{
    title: "Titulli i problemit",
    subject: "Mathematics",
    level: "Mesatare",
    statement: "Teksti i problemit, me formula si $x^2 + 1$.",
    solution: "Zgjidhja e plotë.",
  }],
}, null, 2);

/** Validation errors arrive as a list with the position of each problem in the file. */
export function importError(error, sq) {
  const detail = error.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (!Array.isArray(detail)) return sq ? "Skedari nuk u ngarkua. Provo përsëri." : "The file could not be uploaded. Please retry.";
  return detail.slice(0, 5).map(({ loc = [], msg }) => {
    const index = loc.indexOf("problems") + 1;
    const position = typeof loc[index] === "number" ? `${sq ? "Problemi" : "Problem"} ${loc[index] + 1}, ` : "";
    return `${position}${loc[loc.length - 1]}: ${msg}`;
  }).join("\n");
}

export default function WeeklyImport({ sq, onScheduled }) {
  const t = (albanian, english) => (sq ? albanian : english);
  const input = useRef(null);
  const [problems, setProblems] = useState(null);
  const [plan, setPlan] = useState(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async (list, preview) => {
    setBusy(true);
    setNotice("");
    try {
      const { data } = await axios.post(API + "/core/weekly/admin/import", { problems: list, preview }, { headers: headers() });
      return data;
    } catch (error) {
      setNotice(importError(error, sq));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const choose = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPlan(null);
    let list;
    try {
      const content = JSON.parse(await file.text());
      list = Array.isArray(content) ? content : content.problems;
      if (!Array.isArray(list)) throw new Error("No problems");
    } catch {
      setNotice(t("Skedari nuk është JSON i vlefshëm me një listë “problems”.", "The file is not valid JSON with a “problems” list."));
      return;
    }
    const preview = await send(list, true);
    if (preview) {
      setProblems(list);
      setPlan(preview);
    }
  };

  const confirm = async () => {
    const result = await send(problems, false);
    if (!result) return;
    setPlan(null);
    setProblems(null);
    setNotice(t(`U programuan ${result.weeks.length} javë.`, `${result.weeks.length} weeks scheduled.`));
    onScheduled();
  };

  return <section className="publishing-section weekly-import">
    <h2>{t("Ngarko problemet nga një skedar", "Load problems from a file")}</h2>
    <p className="route-note">{t("Një skedar JSON me problemet dhe zgjidhjet. Çdo problem zë të hënën e parë të lirë. Problemi mbetet i fshehur deri atë ditë dhe zgjidhja deri në publikimin e rezultateve.", "One JSON file with problems and solutions. Each problem takes the next free Monday. It stays hidden until that day, and its solution until the results are published.")}</p>
    <details><summary>{t("Si duket skedari", "What the file looks like")}</summary><pre>{example}</pre>
      <p className="route-note">{t("Lëndët: Mathematics, Physics, Chemistry, Biology, Computer Science, Other. Për një javë të caktuar shto “week”, për shembull \"2027-01-04\". Problemet që janë përdorur më parë kapërcehen, prandaj mund të shtosh në të njëjtin skedar dhe ta ngarkosh përsëri.", "Subjects: Mathematics, Physics, Chemistry, Biology, Computer Science, Other. To fix a week add “week”, for example \"2027-01-04\". Problems used before are skipped, so you can add to the same file and load it again.")}</p>
    </details>
    <input ref={input} type="file" accept=".json,application/json" hidden aria-label={t("Skedari JSON", "JSON file")} onChange={choose} />
    <button type="button" className="route-button route-button--line" disabled={busy} onClick={() => input.current.click()}>{busy ? t("Duke kontrolluar…", "Checking…") : t("Zgjidh skedarin", "Choose file")}</button>
    {plan && <div className="weekly-import-plan">
      {plan.weeks.length ? <>
        <h3>{t("Kontrollo planin", "Check the plan")}</h3>
        <ol className="route-rows">{plan.weeks.map((week) => <li key={week.week_date}><strong>{week.title}</strong><small>{shortDate(week.week_date, sq ? "sq" : "en")}, {subjectLabel(week.subject, sq ? "sq" : "en")}</small></li>)}</ol>
      </> : <p>{t("Të gjitha problemet e skedarit janë përdorur më parë.", "Every problem in the file has been used before.")}</p>}
      {plan.skipped.length > 0 && plan.weeks.length > 0 && <p className="route-note">{t("Kapërcehen, sepse janë përdorur:", "Skipped, already used:")} {plan.skipped.join(", ")}</p>}
      <div className="publishing-actions">
        {plan.weeks.length > 0 && <button type="button" className="route-button" disabled={busy} onClick={confirm}>{t(`Programo ${plan.weeks.length} javë`, `Schedule ${plan.weeks.length} weeks`)}</button>}
        <button type="button" className="route-text-button" disabled={busy} onClick={() => { setPlan(null); setProblems(null); }}>{t("Anulo", "Cancel")}</button>
      </div>
    </div>}
    {notice && <p className="publishing-notice weekly-import-notice" role="status">{notice}</p>}
  </section>;
}
