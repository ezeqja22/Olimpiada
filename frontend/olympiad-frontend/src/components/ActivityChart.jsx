import React, { useState } from "react";
import { useAdminText } from "./AdminKit";
import { monthName, shortDate, utcMillis } from "../dates";

const measures = (t) => [
  ["users", t("Anëtarë të rinj", "New members")], ["problems", t("Problema", "Problems")],
  ["comments", t("Komente", "Comments")], ["messages", t("Mesazhe në forume", "Forum messages")],
];

/** How much happened in each part of the period, one measure at a time. `series` comes from the server, oldest first.
 * `measures` is a list of [key in series, name]; `summary` replaces the line with the total under the chart. */
export default function ActivityChart({ series, range, title, measures: given, summary }) {
  const { lang, t } = useAdminText();
  const options = given || measures(t);
  const [measure, setMeasure] = useState(options[0][0]);
  const name = options.find(([key]) => key === measure)[1];
  const highest = Math.max(1, ...series.map((part) => part[measure]));
  const every = Math.ceil(series.length / 8);
  const label = (start, full) => {
    const date = new Date(utcMillis(start));
    if (range === "1d") return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    if (full) return shortDate(date, lang);
    return range === "1y" ? monthName(date, lang).slice(0, 3) : `${date.getDate()} ${lang === "sq" ? monthName(date, lang).slice(0, 3).toLowerCase() : monthName(date, lang).slice(0, 3)}`;
  };
  return <section className="publishing-section activity-chart">
    <header><h2>{title || t("Aktiviteti gjatë periudhës", "Activity over the period")}</h2></header>
    <div className="route-tabs admin-tabs" role="group" aria-label={t("Çfarë tregon grafiku", "What the chart shows")}>
      {options.map(([key, text]) => <button key={key} type="button" aria-pressed={measure === key} onClick={() => setMeasure(key)}>{text}</button>)}
    </div>
    <ol aria-label={name}>{series.map((part, index) => {
      const value = part[measure];
      const shown = (series.length - 1 - index) % every === 0;
      return <li key={part.start} tabIndex={0} aria-label={`${label(part.start, true)}: ${value}`}>
        <span className="activity-chart__tip" aria-hidden="true"><strong>{value}</strong> {label(part.start, true)}</span>
        <span className="activity-chart__bar" style={{ height: `${(value / highest) * 100}%` }} />
        <span className="activity-chart__label" aria-hidden="true">{shown ? label(part.start) : ""}</span>
      </li>;
    })}</ol>
    <p className="route-note">{summary || t(`Gjithsej ${series.reduce((sum, part) => sum + part[measure], 0)}. Vlera më e lartë: ${Math.max(...series.map((part) => part[measure]))}.`, `${series.reduce((sum, part) => sum + part[measure], 0)} in total. Highest value: ${Math.max(...series.map((part) => part[measure]))}.`)}</p>
  </section>;
}
