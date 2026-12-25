import React from "react";
import { Link } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext";

const PEAK = "M0 420 95 300 128 290 210 150 262 60 300 0 352 78 372 96 398 88 520 420Z";
const SHADE = "M300 0 352 78 372 96 398 88 520 420H352L322 300 338 210 306 130 322 74Z";
const SNOW = "M300 0 344 66 330 84 312 62 292 96 276 70 254 74Z";

/** The mountain of a single competition. */
export function SnowPeak({ className }) {
  return <svg className={className} viewBox="0 0 700 420" aria-hidden="true" focusable="false">
    <circle cx="556" cy="112" r="58" fill="#fff1cf" />
    <path d={PEAK} fill="#2f735a" /><path d={SHADE} fill="#1f5745" /><path d={SNOW} fill="#fffaf0" />
  </svg>;
}

// The mathematics route, from the national round to the world. x and top are where each peak stands.
const ROUTE = [
  { slug: "okm", sq: "Kombëtare", en: "National", x: 150, top: 392, fill: "#a3bd97", shade: "#8fae84" },
  { slug: "jbmo", sq: "Ballkani, të rinjtë", en: "Balkan, juniors", x: 372, top: 330, fill: "#86ab8e", shade: "#74997c" },
  { slug: "bmo", sq: "Ballkani", en: "Balkans", x: 600, top: 254, fill: "#3f7a5e", shade: "#33664e" },
  { slug: "emo", sq: "Europa", en: "Europe", x: 836, top: 168, fill: "#2f735a", shade: "#26614b", snow: true },
  { slug: "imo", sq: "Bota", en: "World", x: 1140, top: 56, fill: "#1f5745", shade: "#17463a", snow: true },
];

/** The mathematics competitions drawn as one mountain range. Every peak opens its guide. */
export function OlympiadRange({ guides }) {
  const { lang } = useLanguage();
  const stops = ROUTE.map((stop) => ({ ...stop, guide: guides.find((guide) => guide.slug === stop.slug) }));
  return <div className="olympiad-range">
    <svg viewBox="0 0 1440 560" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <circle className="olympiad-range__sun" cx="1340" cy="96" r="62" fill="#fff1cf" />
      <path d="M0 400 220 300 420 390 700 250 960 350 1240 220 1440 340V560H0Z" fill="#e2b567" />
      {stops.map(({ slug, x, top, fill, shade, snow }) => <g key={slug} className="olympiad-range__peak" transform={`translate(${x} ${top}) scale(${(560 - top) / 420}) translate(-300 0)`}>
        <path d={PEAK} fill={fill} /><path d={SHADE} fill={shade} />{snow && <path d={SNOW} fill="#fffaf0" />}
      </g>)}
      <path d="M0 536Q360 512 720 536T1440 528V561H0Z" fill="#123c2f" />
    </svg>
    <ul>{stops.map(({ slug, guide, sq, en, x, top }) => guide && <li key={slug} style={{ "--x": `${x / 14.4}%`, "--y": `${(top + (560 - top) * (top > 300 ? 0.42 : 0.5)) / 5.6}%` }} data-high={top < 260 || undefined}>
      <Link to={"/olympiads/" + slug}><strong>{guide.acronym}</strong><span>{lang === "sq" ? sq : en}</span></Link>
    </li>)}</ul>
  </div>;
}
