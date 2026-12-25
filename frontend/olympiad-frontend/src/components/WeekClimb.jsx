import React from "react";
import { useLanguage } from "../context/LanguageContext";
import "./WeekClimb.css";

const DAYS = {
  sq: ["Hë", "Ma", "Më", "En", "Pr", "Sh", "Di"],
  en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
};
const HEIGHTS = [300, 250, 268, 190, 212, 130, 70];
const line = (points) => `M${points.map((point) => point.join(" ")).join("L")}`;

/** Monday is 0. The challenge runs on Albanian time wherever the reader is. */
export function weekday(date = new Date()) {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Tirane", weekday: "short" }).format(date);
  return DAYS.en.indexOf(name);
}

function Climb({ width, today, labels, className }) {
  const points = HEIGHTS.map((y, i) => [Math.round(width * (0.0625 + i * 0.14)), y]);
  const [topX, topY] = points[6];
  return <svg className={className} viewBox={`0 0 ${width} 440`} aria-hidden="true" focusable="false">
    <path d={`M0 330 ${width * 0.14} 240 ${width * 0.29} 300 ${width * 0.44} 190 ${width * 0.6} 260 ${width * 0.75} 120 ${width * 0.9} 200 ${width} 130V440H0Z`} fill="#e2b567" />
    <path d={`M0 330L${points.map((point) => point.join(" ")).join("L")}L${width} 190V440H0Z`} fill="#2f735a" />
    <path d={`M${topX} ${topY} ${width} 190V440H${topX - width * 0.083}L${topX - width * 0.042} 250Z`} fill="#1f5745" />
    <path d={line(points.slice(today))} fill="none" stroke="#fffaf0" strokeWidth="6" strokeDasharray="16 12" />
    <path d={line(points.slice(0, today + 1))} fill="none" stroke="#b93f20" strokeWidth="8" strokeLinejoin="round" />
    {points.map(([x, y], i) => <g key={i}>
      <circle cx={x} cy={y} r={i === today ? 20 : 12} fill={i <= today ? "#b93f20" : "#fffaf0"} stroke="#fffaf0" strokeWidth={i <= today ? 5 : 0} />
      <text x={x} y={i === 6 ? y - 32 : y + 62} fill={i === 6 ? "#123c2f" : "#fffaf0"} fontWeight={i === today ? 800 : 600}>{labels[i]}</text>
    </g>)}
  </svg>;
}

/** The week as a climb: the path is solid up to today, and Sunday is the summit. */
export default function WeekClimb({ today = weekday() }) {
  const { lang } = useLanguage(), sq = lang === "sq";
  const labels = DAYS[lang].map((day, i) => (i === today ? (sq ? "Sot" : "Today") : day));
  return <div className="week-climb" role="img" aria-label={sq ? `Dita ${today + 1} nga 7 e sfidës` : `Day ${today + 1} of 7 of the challenge`}>
    <Climb className="week-climb__wide" width={1440} today={today} labels={labels} />
    <Climb className="week-climb__narrow" width={640} today={today} labels={labels} />
  </div>;
}
