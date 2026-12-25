import React from "react";
import "./Landscape.css";

const TREES = [[84, 790, 90], [146, 790, 120], [210, 790, 64], [1318, 800, 100], [1388, 810, 134]];

/** The torch of the logo, with the flame as its own shape so it can move. Drawn in a 24 by 24 space. */
export function TorchMark() {
  return <>
    <path d="M10,14.73h0s-.08,0-.13,0c-.66-.06-1.25-.11-2.06,1.4a.54.54,0,0,1-.21.28.19.19,0,0,1-.29-.09.52.52,0,0,1,0-.11c.31-1.08.63-2.66,1.9-3A5.24,5.24,0,0,1,10.58,13l5-.07v1.8H14.47a.24.24,0,0,0-.17,0,.22.22,0,0,0-.06.18c-.15,2.13-.19,2.56-.34,4.7a1.41,1.41,0,0,0,.25,1.1,1,1,0,0,0,1.27-.06A2,2,0,0,0,16,19.48h.38a5.2,5.2,0,0,1-.89,2.69,1.76,1.76,0,0,1-1.39.7,1.89,1.89,0,0,1-1.51-1.44,7.25,7.25,0,0,1-.12-2.67c.15-1.82.18-1.95.33-3.78,0-.07,0-.16,0-.2a.26.26,0,0,0-.15,0c-.55,0-.74,0-1.3-.05a.22.22,0,0,0-.14,0,.19.19,0,0,0-.06.16c-.17,1.9-.23,2.09-.4,4A16.06,16.06,0,0,1,10.39,21a7.17,7.17,0,0,1-.3,1,1.81,1.81,0,0,1-.5.78.87.87,0,0,1-1.09,0A1.3,1.3,0,0,1,8.07,22a2.4,2.4,0,0,1,.25-1.48c.22-.46.52-.89.77-1.34,1-1.84.93-2.3.95-4.38A.07.07,0,0,0,10,14.73Z" />
    <path className="torch-flame" d="M7.08,8.08a2,2,0,0,0,1.33,1.8A3.27,3.27,0,0,1,7.47,8a2.72,2.72,0,0,1,1-2c.57-.53,1.24-1,1.76-1.53a4.23,4.23,0,0,0,1-2.35,3.64,3.64,0,0,0,0-.66c0-.08-.05-.24,0-.3s.18,0,.25,0A4.74,4.74,0,0,1,12.65,2l.15.18A6.06,6.06,0,0,1,14,7.85a1.55,1.55,0,0,0,.93-1.46c0-.62-.15-1.22-.17-1.84a9.38,9.38,0,0,1,2.41,4.24A2.82,2.82,0,0,1,17,10.42a2.73,2.73,0,0,1-1,1.09,4.34,4.34,0,0,1-2.57.74,4,4,0,0,0,.76-.72,1.46,1.46,0,0,0,.32-1,1.6,1.6,0,0,0-.6-1,1.13,1.13,0,0,1-1,1,2.34,2.34,0,0,0-.16-1.74,4.47,4.47,0,0,0-1.12-1.37,1.62,1.62,0,0,1-.37,1.19c-.29.34-.73.57-1,1a2.14,2.14,0,0,0,.22,1.86l-1.24-.79a1.73,1.73,0,0,0,1,1.58A2.94,2.94,0,0,1,7.08,8.08Z" />
  </>;
}

const SUMMIT_TRAIL = "M1004 440C1040 490 1030 520 985 545S880 600 890 640 1000 700 985 745 850 780 800 860";
/**
 * The summit from the site's emails, drawn wide for the homepage. The outer groups move with the
 * scroll (homeMotion.js) and the inner ones play the opening (Landscape.css).
 */
export function SummitScene() {
  return <svg className="summit" viewBox="0 0 1440 900" preserveAspectRatio="xMaxYMax slice" aria-hidden="true" focusable="false">
    <defs><mask id="summit-trail" maskUnits="userSpaceOnUse" x="700" y="400" width="400" height="500"><path className="summit-trail" d={SUMMIT_TRAIL} pathLength="1" fill="none" stroke="#fff" strokeWidth="26" /></mask></defs>
    <g data-depth="190"><circle className="summit-sun" cx="1215" cy="270" r="118" fill="#fff1cf" /></g>
    <g data-depth="130"><path className="summit-far" d="M0 640 150 560 290 640 470 520 640 650 800 560 1000 650 1330 420 1440 500V1100H0Z" fill="#e2b567" /></g>
    <g data-depth="80"><path className="summit-near" d="M0 720 190 610 360 700 560 590 760 720 1440 600V1200H0Z" fill="#8fae84" /></g>
    <g data-depth="35"><g className="summit-peak">
      <path d="M430 900 600 735 660 752 905 425 1010 300 1105 415 1140 440 1185 425 1440 720V1300H430Z" fill="#2f735a" />
      <path d="M1010 300 1105 415 1140 440 1185 425 1440 720V1300H1100V900L1150 760 1062 640 1040 520 1062 440Z" fill="#1f5745" />
      <path d="M1010 300 1078 383 1056 402 1032 372 1004 416 978 378 936 390Z" fill="#fffaf0" />
      <path d={SUMMIT_TRAIL} mask="url(#summit-trail)" fill="none" stroke="#f5cf7a" strokeWidth="7" strokeDasharray="20 13" strokeLinecap="round" />
      <g transform="translate(960 202) scale(4.15)" fill="#fffaf0"><g className="summit-torch"><TorchMark /></g></g>
    </g></g>
    <path d="M0 800 200 760 420 815 700 780 1000 830 1250 780 1440 810V901H0Z" fill="#123c2f" />
    {TREES.map(([x, y, h]) => <path key={x} d={`M${x - h * 0.24} ${y}L${x} ${y - h}L${x + h * 0.24} ${y}Z`} fill="#123c2f" />)}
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
