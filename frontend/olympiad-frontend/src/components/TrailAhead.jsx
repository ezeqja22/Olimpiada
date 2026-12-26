import React from "react";
import { Link } from "react-router-dom";
import { daysUntil, soon } from "../memberAgenda";
import { shortDate } from "../dates";
import { TorchMark } from "./Landscape";
import "./TrailAhead.css";

// The climb, in a 1440 by 700 drawing: from where the member stands today to the next competition.
const TRAIL = [[70, 610], [210, 566], [330, 540], [470, 496], [620, 470], [760, 418], [900, 392], [1040, 316], [1190, 268]];
const line = `M${TRAIL.map((point) => point.join(" ")).join("L")}`;
// Where the flags stand, by how many there are before the summit.
const PLACES = [[], [620], [420, 800], [330, 620, 900]];

function heightAt(x) {
  const next = TRAIL.findIndex((point) => point[0] >= x), [x2, y2] = TRAIL[next], [x1, y1] = TRAIL[next - 1];
  return y1 + ((x - x1) / (x2 - x1)) * (y2 - y1);
}
const place = (x, y) => ({ "--x": `${(x / 1440) * 100}%`, "--y": `${y}px` });
// The words hang to the right of the pole, so it is tall enough to keep them above the rising path.
const poleAt = (x) => `${Math.round(100 + heightAt(x) - heightAt(x + 250))}px`;

/** The opening of the signed-in homepage: the dated things ahead as flags on the way to the next competition. */
export default function TrailAhead({ points, summit, ready, now, lang, t, children }) {
  const kinds = { lesson: t("Orë mësimi", "Lesson"), homework: t("Detyrë", "Homework"), test: t("Test", "Test"), weekly: t("Sfida e javës", "Weekly challenge") };
  const left = summit && daysUntil(summit.at, now);
  return <section className="trail-ahead">
    <div className="trail-ahead__scene" aria-hidden="true"><i className="trail-ahead__sun" />
      <svg viewBox="0 0 1440 700" preserveAspectRatio="none" focusable="false">
        <path d="M-1200 560 -700 430 -380 520 0 420 190 500 420 390 640 470 830 330 1010 410 1240 300 1440 380 1800 290 2640 460V700H-1200Z" fill="#edc06a" />
        <path d={`M-1200 660 -300 600 70 610L${TRAIL.slice(1).map((point) => point.join(" ")).join("L")}L1250 318 1330 340 1440 420 1700 470 2640 600V701H-1200Z`} fill="#2f735a" />
        <path d="M1190 268 1250 318 1330 340 1440 420 1700 470 2640 600V701H1060L1150 560 1120 430Z" fill="#1f5745" />
        <path d="M-1200 690 0 676 260 640 520 672 900 636 1200 670 1440 650 2640 690V701H-1200Z" fill="#123c2f" />
        <path className="trail-ahead__line" d={line} fill="none" stroke="#fffaf0" strokeWidth="6" strokeDasharray="18 13" strokeLinecap="round" />
      </svg>
    </div>
    <div className="route-wrap trail-ahead__copy">{children}</div>
    {ready && <ol className="trail-ahead__points" aria-label={t("Çfarë vjen më tej", "What comes next")}>
      <li className="trail-ahead__today" style={place(...TRAIL[0])}><i aria-hidden="true"><svg viewBox="0 0 24 24"><TorchMark /></svg></i><span>{t("Sot", "Today")}</span></li>
      {points.map((point, index) => {
        const x = PLACES[points.length][index];
        return <li key={point.key} style={{ ...place(x, heightAt(x)), "--pole": poleAt(x), "--order": index }}><strong>{point.at <= now ? t("Tani", "Now") : soon(point.at, lang, now)}</strong><Link to={point.to}>{point.title}</Link><span>{point.kind === "lesson" ? kinds.lesson : `${kinds[point.kind]}, ${t("afati", "deadline")}`}</span></li>;
      })}
      {summit && <li className="trail-ahead__summit" style={{ ...place(...TRAIL.at(-1)), "--order": points.length }}>
        <strong>{left === 0 ? t("Sot", "Today") : left === 1 ? t("Nesër", "Tomorrow") : t(`Pas ${left} ditësh`, `In ${left} days`)}</strong><Link to="/learning?tab=calendar">{summit.title}</Link><span>{[shortDate(summit.at, lang), summit.location].filter(Boolean).join(", ")}</span></li>}
    </ol>}
  </section>;
}
