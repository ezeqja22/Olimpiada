import React, { useEffect, useState } from "react";
import axios from "axios";
import MathRenderer from "./MathRenderer";
import { WeeklyFigures } from "./WeeklyFiles";
import { shortDate } from "./dates";
import { visitorHeaders } from "./catalogue";

const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";

function useRankings(path, params, refresh) {
  const [state, setState] = useState({ data: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  const week = params?.week;
  useEffect(() => {
    if (!path) return undefined;
    let active = true;
    setState({ data: null, failed: false });
    axios.get(API + path, { params: week ? { week } : {}, headers: visitorHeaders() })
      .then(({ data }) => { if (active) setState({ data, failed: false }); })
      .catch(() => { if (active) setState({ data: null, failed: true }); });
    return () => { active = false; };
  }, [path, week, refresh, attempt]);
  return { ...state, retry: () => setAttempt((count) => count + 1) };
}

/** The overall table plus one published week: the newest one until the reader picks another. */
export function useWeeklyRankings(refresh) {
  const [picked, setPicked] = useState("");
  const overall = useRankings("/core/weekly/rankings", null, refresh);
  const weeks = overall.data?.weeks || [];
  const week = weeks.includes(picked) ? picked : weeks[0] || "";
  const best = useRankings(week && "/core/weekly/rankings", { week }, refresh);
  return { overall, best, weeks, week, setWeek: setPicked };
}

function RankingTable({ source, empty, sq, me }) {
  if (source.failed) return <p role="alert">{sq ? "Renditja nuk u ngarkua." : "Leaderboard could not be loaded."} <button type="button" className="route-text-button" onClick={source.retry}>{sq ? "Riprovo" : "Retry"}</button></p>;
  if (!source.data) return <p role="status">{sq ? "Duke ngarkuar…" : "Loading…"}</p>;
  const rows = source.data.rankings || [];
  if (!rows.length) return <p>{empty}</p>;
  return <div className="weekly-ranking"><table>
    <thead><tr><th scope="col">#</th><th scope="col">{sq ? "Nxënësi" : "Student"}</th><th scope="col">{sq ? "Pikë" : "Points"}</th></tr></thead>
    <tbody>{rows.map((row) => <tr key={row.username} data-me={row.username === me || undefined}><td>{row.rank}</td><td>{row.username}</td><td>{row.points}</td></tr>)}</tbody>
  </table></div>;
}

export function WeeklyRankings({ rankings, lang, me }) {
  const sq = lang === "sq";
  const { overall, best, weeks, week, setWeek } = rankings;
  return <>
    <section aria-labelledby="weekly-best-title">
      <h2 id="weekly-best-title">{sq ? "5 më të mirët e javës" : "Top 5 of the week"}</h2>
      {week ? <>
        <label className="route-field weekly-week">{sq ? "Java" : "Week"}<select value={week} onChange={(event) => setWeek(event.target.value)}>
          {weeks.map((value) => <option key={value} value={value}>{shortDate(value, lang)}</option>)}
        </select></label>
        <RankingTable source={best} sq={sq} me={me} empty={sq ? "Asnjë zgjidhje nuk mori pikë këtë javë." : "No solution earned points this week."} />
      </> : !overall.failed && <p>{sq ? "Pikët shfaqen kur publikohen rezultatet." : "Scores appear when the results are published."}</p>}
    </section>
    <section aria-labelledby="weekly-total-title">
      <h2 id="weekly-total-title">{sq ? "Renditja e përgjithshme" : "Overall ranking"}</h2>
      <p className="route-note">{sq ? "Shuma e pikëve nga të gjitha javët e publikuara." : "The sum of points from every published week."}</p>
      <RankingTable source={overall} sq={sq} me={me} empty={sq ? "Ende s’ka pikë të publikuara." : "No published scores yet."} />
    </section>
  </>;
}

/** The chosen week's problem with its solution. The newest week also stands above, so it is not repeated. Visitors do not get the text. */
export function PastWeek({ rankings, current, lang }) {
  const sq = lang === "sq";
  const { best, week } = rankings;
  if (!best.data?.problem?.description || (current?.status === "published" && current.week_date === week)) return null;
  return <section className="weekly-section" aria-labelledby="weekly-past-title">
    <p className="route-note">{sq ? "Java e" : "Week of"} {shortDate(week, lang)}</p>
    <h2 id="weekly-past-title"><MathRenderer text={best.data.problem.title} /></h2>
    <div className="weekly-text"><MathRenderer text={best.data.problem.description} /></div>
    <WeeklyFigures figures={best.data.problem.figures} pictures={best.data.problem.pictures} sq={sq} />
    <h3>{sq ? "Zgjidhja zyrtare" : "Official solution"}</h3>
    <div className="weekly-text"><MathRenderer text={best.data.official_solution} /></div>
    <WeeklyFigures pictures={best.data.solution_pictures} sq={sq} />
  </section>;
}
