import React from "react";

const TREES = [[84, 790, 90], [146, 790, 120], [210, 790, 64], [1318, 800, 100], [1388, 810, 134]];

/** The summit from the site's emails, drawn wide for the homepage. */
export function SummitScene() {
  return <svg className="summit" viewBox="0 0 1440 900" preserveAspectRatio="xMaxYMax slice" aria-hidden="true" focusable="false">
    <circle cx="1215" cy="270" r="118" fill="#fff1cf" />
    <path d="M0 640 150 560 290 640 470 520 640 650 800 560 1000 650 1330 420 1440 500V900H0Z" fill="#e2b567" />
    <path d="M0 720 190 610 360 700 560 590 760 720 1440 600V900H0Z" fill="#8fae84" />
    <path d="M430 900 600 735 660 752 905 425 1010 300 1105 415 1140 440 1185 425 1440 720V900Z" fill="#2f735a" />
    <path d="M1010 300 1105 415 1140 440 1185 425 1440 720V900H1100L1150 760 1062 640 1040 520 1062 440Z" fill="#1f5745" />
    <path d="M1010 300 1078 383 1056 402 1032 372 1004 416 978 378 936 390Z" fill="#fffaf0" />
    <path d="M1004 440C1040 490 1030 520 985 545S880 600 890 640 1000 700 985 745 850 780 800 860" fill="none" stroke="#f5cf7a" strokeWidth="7" strokeDasharray="20 13" strokeLinecap="round" />
    <path d="M0 800 200 760 420 815 700 780 1000 830 1250 780 1440 810V901H0Z" fill="#123c2f" />
    {TREES.map(([x, y, h]) => <path key={x} d={`M${x - h * 0.24} ${y}L${x} ${y - h}L${x + h * 0.24} ${y}Z`} fill="#123c2f" />)}
    <image href="/email/torch.png" x="979" y="196" width="62" height="104" />
  </svg>;
}

/** Smaller peak that sits at the right edge of a page header. */
export function PeakScene() {
  return <svg className="peak-scene" viewBox="0 0 700 300" aria-hidden="true" focusable="false">
    <path d="M10 300 197 180 228 175 350 50 486 155 520 150 690 300Z" fill="#2f735a" />
    <path d="M350 50 486 155 520 150 690 300H452L391 188 418 138Z" fill="#1f5745" />
    <path d="M350 50 428 110 391 98 360 128 326 101 292 110Z" fill="#fffaf0" />
  </svg>;
}

/**
 * How far a problem's competition reaches: 1 school, 2 national, 3 regional, 4 world.
 * Authors type the level freely, so anything unrecognised returns 0.
 */
export function competitionReach(level) {
  const text = String(level || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/\b(imo|ipho|ioi|icho|ibo|ioai)\b|nderkomb|\binternational/.test(text)) return 4;
  if (/\b(jbmo|bmo|emo|egmo|boi|jboi|memo)\b|ballkan|balkan|europ/.test(text)) return 3;
  if (/kombetar|\bnational|olimpiad|olympiad|\btst\b|\bfaza\b|\bphase\b/.test(text)) return 2;
  if (/klas[ae]|\bgrade\b|\bclass\b|shkoll|school/.test(text)) return 1;
  return 0;
}

const PEAK_FILL = ["#c9d3bd", "#8fae84", "#5d9176", "#2f735a", "#123c2f"];
export function LevelPeak({ level, reach = competitionReach(level) }) {
  const top = reach ? 60 - reach * 13 : 54;
  return <svg className="level-peak" data-reach={reach} viewBox="0 0 120 62" aria-hidden="true" focusable="false">
    <path d={reach ? `M0 62 32 50 62 ${top} 88 47 120 62Z` : "M0 62Q60 44 120 62Z"} fill={PEAK_FILL[reach]} />
    {reach === 4 && <path d={`M62 ${top}L52 ${top + 14}L61 ${top + 11}L71 ${top + 15}Z`} fill="#f5cf7a" />}
  </svg>;
}
