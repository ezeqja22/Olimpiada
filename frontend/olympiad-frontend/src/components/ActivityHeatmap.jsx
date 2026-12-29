import React, { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import { API, authHeaders } from "../catalogue";
import { useLanguage } from "../context/LanguageContext";
import { subjectLabel } from "../navigation";
import "./ActivityHeatmap.css";

const DAY = 86400000;
const stamp = (date) => date.toISOString().slice(0, 10);
const parse = (date) => new Date(date + "T00:00:00Z");
const step = (date, amount) => stamp(new Date(parse(date).getTime() + amount * DAY));
const weekday = (value) => (parse(value).getUTCDay() + 6) % 7;
export const intensity = (points) => points >= 60 ? 4 : points >= 30 ? 3 : points >= 15 ? 2 : points > 0 ? 1 : 0;
const kinds = {
  homework: ["Detyrë", "Homework"],
  test: ["Test", "Test"],
  weekly: ["Problema e javës", "Weekly problem"],
  solution: ["Zgjidhje e pranuar", "Accepted solution"],
};

export function calendarCells(start, end) {
  const first = step(start, -weekday(start));
  const last = step(end, 6 - weekday(end));
  const cells = [];
  for (let day = first; day <= last; day = step(day, 1)) cells.push(day < start || day > end ? null : day);
  return cells;
}

export default function ActivityHeatmap({ compact = false, studentId }) {
  const { lang } = useLanguage(), t = (sq, en) => lang === "sq" ? sq : en;
  const [data, setData] = useState(null), [status, setStatus] = useState("loading");
  const [year, setYear] = useState(""), [kind, setKind] = useState(""), [subject, setSubject] = useState(""), [topic, setTopic] = useState("");
  const [selected, setSelected] = useState("");
  const [revision, setRevision] = useState(0);
  const focusCells = useRef({});
  const scroll = useRef(null);
  const locale = lang === "sq" ? "sq-AL" : "en-GB";
  const dateFormatter = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }), [locale]);
  const monthFormatter = useMemo(() => new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }), [locale]);
  const kindLabel = (value) => kinds[value] ? t(...kinds[value]) : value;

  useEffect(() => {
    let live = true;
    setStatus("loading");
    setSelected("");
    const params = compact ? { recent: true } : {
      ...(year && { year }), ...(kind && { kind }), ...(subject && { subject }), ...(topic && { topic }),
    };
    axios.get(`${API}/experience/activity${studentId ? `/${encodeURIComponent(studentId)}` : ""}`, {
      headers: authHeaders(), params,
    }).then(({ data: result }) => {
      if (!live) return;
      if (!result || !Array.isArray(result.days)) { setData(null); setStatus("error"); return; }
      setData(result); setStatus("ready");
    }).catch(() => { if (live) { setData(null); setStatus("error"); } });
    return () => { live = false; };
  }, [compact, studentId, year, kind, subject, topic, revision]);

  const cells = useMemo(() => data ? calendarCells(data.start, data.end) : [], [data]);
  const byDate = useMemo(() => new Map((data?.days || []).map((day) => [day.date, day])), [data]);
  const validDates = cells.filter((date) => date && date <= data?.today);
  const focusDay = selected || (validDates.includes(data?.today) ? data.today : validDates.at(-1));
  const shown = selected && byDate.get(selected);
  useEffect(() => {
    // On a narrow screen, begin at the latest available date without scrolling the page.
    const container = scroll.current, active = focusCells.current[focusDay];
    if (status === "ready" && !compact && !selected && container && active) {
      const right = active.getBoundingClientRect().right - container.getBoundingClientRect().right;
      if (right > 0) container.scrollLeft += right + 12;
    }
  }, [status, data, compact, selected, focusDay]);
  const months = [];
  cells.forEach((day, index) => {
    if (day && day <= data.today && (!months.length || months.at(-1).month !== day.slice(0, 7))) {
      const column = Math.floor(index / 7) + 1;
      if (months.length && column - months.at(-1).column < 2) months.pop();
      months.push({ day, month: day.slice(0, 7), column });
    }
  });
  const choose = (day) => setSelected(day);
  function onDayKey(event, day) {
    const offset = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[event.key];
    if (offset === undefined && !["Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next = offset === undefined ? (event.key === "Home" ? validDates[0] : validDates.at(-1)) : step(day, offset);
    if (validDates.includes(next)) { choose(next); focusCells.current[next]?.focus(); }
  }
  const Heading = compact ? "h3" : "h2";
  return <section className={`activity-heatmap${compact ? " activity-heatmap--compact" : ""}`} aria-label={t("Kalendari i aktivitetit", "Activity calendar")}>
    <header className="activity-heatmap__header">
      <div><Heading>{t("Aktiviteti", "Activity")}</Heading>
        <p className="activity-heatmap__subtitle">{compact ? t("7 javët e fundit", "Last 7 weeks") : t("Puna e kryer, ditë pas dite", "Completed work, day by day")}</p>
      </div>
      {!compact && data && <label className="activity-heatmap__filter">
        <span className="visually-hidden">{t("Viti", "Year")}</span>
        <select value={year || data.year} onChange={(event) => setYear(event.target.value)}>
          {data.years.map((value) => <option value={value} key={value}>{value}</option>)}
        </select>
      </label>}
    </header>
    {!compact && data && <div className="activity-heatmap__filters">
      <label className="activity-heatmap__filter"><span>{t("Aktiviteti", "Activity")}</span>
        <select value={kind} onChange={(event) => setKind(event.target.value)}>
          <option value="">{t("Të gjitha", "All")}</option>
          {Object.keys(kinds).map((value) => <option value={value} key={value}>{kindLabel(value)}</option>)}
        </select>
      </label>
      <label className="activity-heatmap__filter"><span>{t("Lënda", "Subject")}</span>
        <select value={subject} onChange={(event) => { setSubject(event.target.value); setTopic(""); }}>
          <option value="">{t("Të gjitha", "All")}</option>
          {data.subjects.map((value) => <option value={value} key={value}>{subjectLabel(value, lang)}</option>)}
        </select>
      </label>
      {!!data.topics.length && <label className="activity-heatmap__filter"><span>{t("Tema", "Topic")}</span>
        <select value={topic} onChange={(event) => setTopic(event.target.value)}>
          <option value="">{t("Të gjitha", "All")}</option>
          {data.topics.map((value) => <option value={value} key={value}>{value}</option>)}
        </select>
      </label>}
    </div>}
    {status === "loading" ? <p role="status" className="activity-heatmap__state">{t("Duke ngarkuar aktivitetin…", "Loading activity…")}</p>
      : status === "error" ? <p role="alert" className="activity-heatmap__state">{t("Aktiviteti nuk u ngarkua.", "Activity could not be loaded.")}{" "}
        <button type="button" className="route-text-button" onClick={() => setRevision((value) => value + 1)}>{t("Provo përsëri", "Try again")}</button></p>
      : <>
        <div className="activity-heatmap__stats">
          <div><strong>{data.active_days}</strong><span>{t("Ditë aktive", "Active days")}</span></div>
          <div><strong>{data.current_streak}</strong><span>{t("Ditë radhazi", "Current streak")}</span></div>
          {!compact && <div><strong>{data.longest_streak}</strong><span>{t("Rekordi (ditë)", "Best streak (days)")}</span></div>}
        </div>
        <div className="activity-heatmap__scroll" ref={scroll}>
          <div className="activity-heatmap__weekdays" aria-hidden="true">
            {(lang === "sq" ? ["Hën", "", "Mër", "", "Pre", "", "Die"] : ["Mon", "", "Wed", "", "Fri", "", "Sun"]).map((value, index) => <span key={index}>{value}</span>)}
          </div>
          <div className="activity-heatmap__calendar" style={{ "--weeks": cells.length / 7 }}>
            {months.map(({ day, column }) => <span key={day} className="activity-heatmap__month" style={{ gridColumn: column }}>
              {monthFormatter.format(parse(day))}
            </span>)}
            {cells.map((day, index) => {
              const points = day && byDate.get(day)?.points || 0;
              const position = { gridColumn: Math.floor(index / 7) + 1, gridRow: index % 7 + 2 };
              if (!day || day > data.today) return <span key={index} className="activity-heatmap__blank" style={position} aria-hidden="true"/>;
              const label = `${dateFormatter.format(parse(day))}: ${points} ${t("pikë aktiviteti", "activity points")}`;
              return <button key={day} type="button" className="activity-heatmap__day" data-level={intensity(points)}
                aria-label={label} title={label} aria-pressed={selected === day} tabIndex={day === focusDay ? 0 : -1}
                ref={(element) => { if (element) focusCells.current[day] = element; else delete focusCells.current[day]; }}
                style={position} onClick={() => choose(day)} onKeyDown={(event) => onDayKey(event, day)} />;
            })}
          </div>
        </div>
        <div className="activity-heatmap__legend">
          <span>{t("Më pak", "Less")}</span>{[0, 1, 2, 3, 4].map((value) => <i key={value} data-level={value} aria-hidden="true"/>)}<span>{t("Më shumë", "More")}</span>
        </div>
        {selected && <div className="activity-heatmap__detail" aria-live="polite">
          <strong>{dateFormatter.format(parse(selected))} · {shown?.points || 0} {t("pikë", "points")}</strong>
          {shown?.activities?.length ? <ul>{shown.activities.map((activity, index) => <li key={index}>
            <span>{kindLabel(activity.kind)} · {activity.title}<small>{subjectLabel(activity.subject, lang)}{activity.topic && ` · ${activity.topic}`}</small></span>
            <b>+{activity.points}</b>
          </li>)}</ul> : <p>{t("Pa aktivitet të regjistruar.", "No recorded activity.")}</p>}
        </div>}
        {!data.active_days && !selected && <p className="activity-heatmap__state">{t("Aktiviteti shfaqet kur dorëzon punë ose zgjidh problema.", "Activity appears when you submit work or solve problems.")}</p>}
        {compact && <Link className="route-link" to="/progress">{t("Shiko historikun", "See activity history")}</Link>}
      </>}
  </section>;
}
