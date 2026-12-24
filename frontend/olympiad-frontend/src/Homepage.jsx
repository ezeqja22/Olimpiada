import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import Header from "./components/Header";
import RichInlineText from "./components/RichInlineText";
import { useLanguage } from "./context/LanguageContext";
import { useSiteSettings } from "./hooks/useSiteSettings";
import { SECTION_DEFAULTS } from "./siteContentConfig";
import SiteFooter from "./components/SiteFooter";
import { subjects, subjectLabel, subjectPath } from "./navigation";
import { SummitScene } from "./components/Landscape";
import classroom from "./assets/journey/classroom.webp";
import departure from "./assets/journey/departure.webp";
import friends from "./assets/journey/friends.webp";
import waiting from "./assets/journey/waiting.webp";
import stage from "./assets/journey/stage.webp";
import "./HomepageRoute.css";

const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";
// The dashed trail that links the stops, in the 1440 by 2880 space of the route drawing.
const ROUTE = "M720 14C730 80 850 40 852 180 854 330 842 420 850 540 862 700 590 720 588 900 586 1050 600 1160 590 1290 580 1430 850 1450 852 1620 854 1760 842 1860 850 1990 860 2130 590 2170 588 2330 586 2480 598 2580 590 2700 586 2790 640 2830 700 2900";
// The stops of the route, in the order a team lives them. An image saved in the site editor replaces the photo.
const stops = [
  { key: "home_feature_courses", to: "/courses", action: ["Shiko materialet", "Browse learning materials"], photos: [
    { src: classroom, width: 1280, height: 840, alt: ["Nxënës në bankat e klasës ndjekin një shpjegim për numrat e thjeshtë", "Students at their desks follow a lesson on prime numbers"], caption: ["Përgatitje për olimpiada, në klasë", "Preparing for olympiads in class"] }] },
  { key: "home_feature_weekly", to: "/weekly", action: ["Shiko problemin", "View weekly problem"], photos: [
    { src: departure, width: 1080, height: 780, alt: ["Ekipi me dy flamuj shqiptarë para autobusit", "The team with two Albanian flags in front of the bus"], caption: ["Ekipi para nisjes", "The team before departure"] }] },
  { key: "community", to: "/forums", action: ["Hap forumet", "Browse forums"], photos: [
    { src: friends, width: 1280, height: 780, alt: ["Nxënës nga disa vende bëjnë shqiponjën me duar në një fushë", "Students from several countries make the eagle sign on a field"], caption: ["Me shokë nga vende të tjera", "With friends from other countries"] },
    { src: waiting, width: 720, height: 825, alt: ["Dy nxënës të fjetur në karriget e sallës", "Two students asleep in their auditorium seats"], caption: ["Duke pritur ceremoninë", "Waiting for the ceremony"] }] },
  { key: "competition", to: "/olympiads", action: ["Shiko olimpiadat", "View olympiads"], photos: [
    { src: stage, width: 1160, height: 820, alt: ["Ekipi i Shqipërisë me flamuj në skenën e EMO 2026", "The Albanian team with flags on stage at EMO 2026"], caption: ["EMO 2026", "EMO 2026"] }] },
];

function GeometryPractice({ sq }) {
  const [answer, setAnswer] = useState(false);
  return <aside className="home-practice" aria-labelledby="practice-title">
    <svg viewBox="0 0 400 225" role="img" aria-label={sq ? "Trekëndëshi ABC me M në mes të brinjës BC. Segmenti AM ndan dy trekëndësha me baza të barabarta." : "Triangle ABC with M at the midpoint of BC. AM divides it into two triangles with equal bases."}>
      <path d="M200 30 L50 190 L200 190 Z" fill="#b93f20" />
      <path d="M200 30 L200 190 L350 190 Z" fill="#2f735a" />
      <path d="M125 183 V197 M275 183 V197" stroke="#123c2f" strokeWidth="3" />
      <g fill="#123c2f" fontWeight="800" fontSize="18"><text x="194" y="21">A</text><text x="31" y="207">B</text><text x="351" y="207">C</text><text x="192" y="214">M</text></g><g fill="#fffaf0" fontWeight="800" fontSize="24"><text x="140" y="160">24</text><text x="236" y="160">?</text></g>
    </svg>
    <h2 id="practice-title">{sq ? "Dy trekëndësha, një lartësi" : "Two triangles, one height"}</h2>
    <p>{sq ? "M është mesi i BC. Sipërfaqja e trekëndëshit ABM është 24 cm². Sa është sipërfaqja e ABC?" : "M is the midpoint of BC. Triangle ABM has an area of 24 cm². What is the area of ABC?"}</p>
    <button type="button" aria-expanded={answer} aria-controls="practice-answer" onClick={() => setAnswer(!answer)}>{answer ? (sq ? "Mbyll shpjegimin" : "Hide explanation") : (sq ? "Shiko shpjegimin" : "Show explanation")} </button>
    {answer && <p id="practice-answer" className="home-answer">{sq ? "Bazat BM dhe MC janë të barabarta dhe lartësia është e njëjtë. Të dy trekëndëshat kanë sipërfaqe 24 cm², prandaj ABC ka sipërfaqe 48 cm²." : "BM and MC are equal and share the same height. Each triangle has an area of 24 cm², so ABC has an area of 48 cm²."}</p>}
  </aside>;
}

function Stop({ stop, index, sq, title, subtitle, image }) {
  const photos = image ? [{ src: image, alt: ["", ""] }] : stop.photos;
  const at = sq ? 0 : 1;
  return <section className={`route-stop route-stop--${index + 1}${photos.length > 1 ? " route-stop--pair" : ""}`} aria-labelledby={`stop-${stop.key}`}>
    <div className="route-wrap">
      <div className="route-photos">{photos.map(photo => <figure key={photo.src}>
        <img src={photo.src} alt={photo.alt[at]} width={photo.width} height={photo.height} loading="lazy" decoding="async" />
        {photo.caption && <figcaption>{photo.caption[at]}</figcaption>}
      </figure>)}</div>
      <div className="route-copy"><h2 id={`stop-${stop.key}`}>{title}</h2><p>{subtitle}</p><Link className="route-link" to={stop.to}>{stop.action[at]}</Link></div>
    </div>
  </section>;
}

export default function Homepage() {
  const { lang, t } = useLanguage();
  const sq = lang === "sq";
  const { siteSettings } = useSiteSettings();
  const [blocks, setBlocks] = useState({});
  const [teachers, setTeachers] = useState([]);
  useEffect(() => {
    const controller = new AbortController();
    axios.get(API + "/experience/content", { signal: controller.signal }).then(r => setBlocks(r.data && !Array.isArray(r.data) && typeof r.data === "object" ? r.data : {})).catch(() => {});
    axios.get(API + "/experience/teachers", { signal: controller.signal }).then(r => setTeachers(Array.isArray(r.data) ? r.data : [])).catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => { document.title = siteSettings.site_name || "Olimpiada"; }, [siteSettings.site_name]);
  const text = (key, field) => <RichInlineText text={blocks[key]?.[`${field}_${lang}`] || SECTION_DEFAULTS[key]?.[`${field}_${lang}`] || ""} />;
  const saved = key => blocks[key]?.image_url;
  const picture = (key, priority = false) => saved(key) ? <img className="home-cms-image" src={saved(key)} alt="" width="720" height="480" loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : undefined} decoding="async" /> : null;
  const forumsOpen = siteSettings.forums_enabled !== false;
  const route = useRef(null);
  useEffect(() => {
    // The route is drawn on scroll only where it is visible and motion is welcome.
    if (!window.matchMedia?.("(min-width: 1000px) and (prefers-reduced-motion: no-preference)").matches) return undefined;
    let stop, left = false;
    import("./homeMotion").then(({ default: drawRoute }) => { if (!left && route.current) stop = drawRoute(route.current); }).catch(() => {});
    return () => { left = true; stop?.(); };
  }, []);
  return <div className="home-route">
    <Header />
    <main id="main-content" tabIndex={-1}>
      <section className="home-hero" aria-labelledby="home-title">
        <SummitScene />
        <div className="route-wrap home-hero-copy">
          <h1 id="home-title">{text("hero", "title")}</h1>
          <p>{text("hero", "subtitle")}</p>
          <div className="home-actions"><Link className="route-button" to="/feed">{sq ? "Shfleto problemet" : "Browse problems"}</Link><Link className="route-button route-button--line" to="/weekly">{t("weekly")}</Link></div>
          {picture("hero", true)}
        </div>
      </section>
      <section className="home-subjects" aria-labelledby="subjects-title"><div className="route-wrap">
        <h2 id="subjects-title">{sq ? "Zgjidh lëndën" : "Choose a subject"}</h2>
        <nav aria-labelledby="subjects-title">{subjects.map(subject => <Link to={subjectPath(subject)} key={subject}>{subjectLabel(subject, lang)}</Link>)}</nav>
      </div></section>
      <div className="route" ref={route}>
        <svg className="route-line" viewBox="0 0 1440 2880" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <defs>
            <path id="route-path" d={ROUTE} />
            <mask id="route-mask" maskUnits="userSpaceOnUse" x="0" y="-60" width="1440" height="3000"><path d={ROUTE} className="route-progress" fill="none" stroke="#fff" strokeWidth="26" pathLength="1" /></mask>
            <clipPath id="route-last"><rect x="0" y="2130" width="1440" height="750" /></clipPath>
          </defs>
          <g mask="url(#route-mask)" fill="none" strokeWidth="7" strokeDasharray="20 13" strokeLinecap="round">
            <use href="#route-path" stroke="#f5cf7a" /><g clipPath="url(#route-last)"><use href="#route-path" stroke="#b93f20" /></g>
          </g>
        </svg>
        {stops.filter(stop => stop.to !== "/forums" || forumsOpen).map(stop => <Stop key={stop.key} stop={stop} index={stops.indexOf(stop)} sq={sq} title={text(stop.key, "title")} subtitle={text(stop.key, "subtitle")} image={saved(stop.key)} />)}
      </div>
      <section className="home-try route-wrap" aria-labelledby="learning-title">
        <div><h2 id="learning-title">{text("home_intro", "title")}</h2><p>{text("home_intro", "subtitle")}</p>{picture("home_intro")}</div>
        <GeometryPractice sq={sq} />
      </section>
      {teachers.length > 0 && <section className="home-mentors"><div className="route-wrap"><header><h2>{text('home_mentors', 'title')}</h2><p>{text('home_mentors', 'subtitle')}</p>{picture('home_mentors')}<Link className="route-link" to="/tutoring">{sq ? 'Shiko seancat individuale' : 'View tutoring sessions'}</Link></header><div>{teachers.slice(0, 3).map(person => <article key={person.user_id}><h3>{person.first_name} {person.last_name}</h3><p className="home-mentor-subject">{person.subject}</p><p><RichInlineText text={person.bio} /></p></article>)}</div></div></section>}
      <section className="home-help route-wrap">
        <div>{picture('partner')}<p className="home-partner-label">{t('partner')}</p><h2>{text('partner', 'title')}</h2><p>{text('partner', 'subtitle')}</p></div>
        <div>{picture('home_feature_support')}<h2>{text('home_feature_support', 'title')}</h2><p>{text('home_feature_support', 'subtitle')}</p><Link className="route-link" to="/support">{sq ? 'Kontakto suportin' : 'Contact support'}</Link></div>
      </section>
      <section className="home-closing"><div className="route-wrap"><div><h2>{text('cta', 'title')}</h2><p>{text('cta', 'subtitle')}</p><Link className="route-button" to={blocks.cta?.button_url || '/explore'}>{sq ? 'Eksploro platformën' : 'Explore the platform'}</Link></div>{picture('cta')}</div></section>
    </main>
    <SiteFooter siteName={siteSettings.site_name} />
  </div>;
}
