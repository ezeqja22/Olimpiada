import React from "react";
import CompetitionSelect from "./CompetitionSelect";
import { LevelPeak } from "./Landscape";
import MathRenderer from "../MathRenderer";
import { useLanguage } from "../context/LanguageContext";
import { subjects, subjectLabel } from "../navigation";
import "../ProblemWorkspace.css";

/** Subject, level, year and tags of a problem. `onChange` receives a field name and its value. */
export function ProblemFields({ data, onChange, tags, onTagChange, onAddTag, onRemoveTag, idPrefix = "problem" }) {
  const { lang } = useLanguage(), sq = lang === "sq";
  const field = (name) => ({ name, id: `${idPrefix}-${name}`, value: data[name], onChange: (event) => onChange(name, event.target.value) });
  const options = !data.subject || subjects.includes(data.subject) ? subjects : [...subjects, data.subject];
  return <>
    <div className="route-pair">
      <label className="route-field">{sq ? "Lënda" : "Subject"}
        <select {...field("subject")} required>
          <option value="">{sq ? "Zgjidh lëndën" : "Choose a subject"}</option>
          {options.map((subject) => <option key={subject} value={subject}>{subjectLabel(subject, lang)}</option>)}
        </select></label>
      <label className="route-field">{sq ? "Niveli i garës" : "Competition level"}
        <CompetitionSelect {...field("competition_level")} /></label>
      <label className="route-field">{sq ? "Niveli" : "Level"}
        <input {...field("level")} placeholder={sq ? "p.sh. Klasa 12, Faza 3, IMO P4" : "e.g. Grade 12, phase 3, IMO P4"} /></label>
      <label className="route-field">{sq ? "Viti" : "Year"}
        <input {...field("year")} type="number" min="1900" max="2099" placeholder={sq ? "p.sh. 2024" : "e.g. 2024"} /></label>
    </div>
    <fieldset className="problem-tags"><legend>{sq ? "Temat" : "Topics"}</legend>
      {tags.map((tag, index) => <div key={index}>
        <input value={tag} onChange={(event) => onTagChange(index, event.target.value)} aria-label={`${sq ? "Tema" : "Topic"} ${index + 1}`} placeholder={sq ? "p.sh. gjeometri" : "e.g. geometry"} />
        {tags.length > 1 && <button type="button" className="route-text-button" onClick={() => onRemoveTag(index)} aria-label={`${sq ? "Hiq temën" : "Remove topic"} ${index + 1}`}>{sq ? "Hiq" : "Remove"}</button>}
      </div>)}
      {tags.length < 5 && <button type="button" className="route-text-button" onClick={onAddTag}>{sq ? "Shto një temë" : "Add a topic"}</button>}
    </fieldset>
  </>;
}

/** The problem as readers will see it, updated while the author writes. */
export function ProblemPreview({ data }) {
  const { lang } = useLanguage(), sq = lang === "sq";
  return <section className="problem-preview" aria-label={sq ? "Pamja paraprake" : "Preview"}>
    <p>{sq ? "Si do të duket" : "How it will look"}</p>
    <LevelPeak level={data.competition_level} />
    <h2>{data.title ? <MathRenderer text={data.title} /> : (sq ? "Titulli i problemit" : "Problem title")}</h2>
    <div className="problem-preview__text">{data.description ? <MathRenderer text={data.description} /> : (sq ? "Teksti shfaqet këtu ndërsa shkruan." : "The statement appears here as you write.")}</div>
  </section>;
}
