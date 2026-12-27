import React, { lazy, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import Header from "./components/Header";
import RichInlineText from "./components/RichInlineText";
import { useAuth } from "./context/AuthContext";
import { useLanguage } from "./context/LanguageContext";
import { useSiteSettings } from "./hooks/useSiteSettings";
import { SECTION_DEFAULTS } from "./siteContentConfig";
import SiteFooter from "./components/SiteFooter";
import { subjects, subjectLabel, subjectPath } from "./navigation";
import { SummitScene, TorchMark } from "./components/Landscape";
import classroom from "./assets/journey/classroom.webp";
import departure from "./assets/journey/departure.webp";
import friends from "./assets/journey/friends.webp";
import stage from "./assets/journey/stage.webp";
import "./HomepageRoute.css";
import sparkLogo from "./assets/spark-logo.webp";

const MemberHome = lazy(() => import("./MemberHome"));

const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";
// The dashed trail that links the stops: between photo and text on wide screens, along the left edge on narrow ones.
const TRAILS = [
  { name: "wide", width: 1440, height: 2880, last: 2130, d: "M720 14C730 80 850 40 852 180 854 330 842 420 850 540 862 700 590 720 588 900 586 1050 600 1160 590 1290 580 1430 850 1450 852 1620 854 1760 842 1860 850 1990 860 2130 590 2170 588 2330 586 2480 598 2580 590 2700 586 2790 640 2830 700 2900" },
  { name: "narrow", width: 40, height: 2400, last: 1830, d: "M20 0C34 100 34 200 20 300S6 500 20 600S34 800 20 900S6 1100 20 1200S34 1400 20 1500S6 1700 20 1800S34 2000 20 2100S6 2300 20 2400" },
];
// The stops of the route, in the order a team lives them. An image saved in the site editor replaces the photo.
const stops = [
  { key: "home_feature_courses", to: "/learning", action: ["Më shumë rreth mësimit", "Learn how it works"], points: [
    ["Mësim në grup, sipas një kalendari të përcaktuar", "Group lessons on a set schedule"],
    ["Materiale mësimore sipas lëndës", "Learning resources by subject"],
    ["Detyra dhe teste me vlerësim e komente", "Assignments and tests with grades and feedback"],
  ], photo: { src: classroom, width: 1280, height: 840, alt: ["Nxënës në bankat e klasës ndjekin një shpjegim për numrat e thjeshtë", "Students at their desks follow a lesson on prime numbers"], caption: ["Ekipet kombëtare të Kosovës dhe Shqipërisë në trajnimin përpara IMO 2025.", "The national teams of Kosovo and Albania training ahead of IMO 2025."] } },
  { key: "home_feature_weekly", to: "/weekly", action: ["Shiko problemën e javës", "View the weekly problem"], photo: { src: departure, width: 1080, height: 780, alt: ["Ekipi me dy flamuj shqiptarë para autobusit", "The team with two Albanian flags in front of the bus"], caption: ["Ekipi kombëtar për Olimpiadën Ballkanike, të zhvilluar në Sarajevë në vitin 2025.", "The national team for the Balkan Olympiad, held in Sarajevo in 2025."] } },
  { key: "community", to: "/forums", action: ["Shfleto forumet", "Browse the forums"], photo: { src: friends, width: 1280, height: 780, alt: ["Nxënës nga disa vende bëjnë shqiponjën me duar në një fushë", "Students from several countries make the eagle sign on a field"], caption: ["Ekipi kombëtar së bashku me ekipin zviceran në Olimpiadën Botërore (IMO 2024), Bath, Angli.", "The national team together with the Swiss team at the International Mathematical Olympiad (IMO 2024), Bath, England."] } },
  { key: "competition", to: "/olympiads", action: ["Shiko olimpiadat", "View olympiads"], photo: { src: stage, width: 1160, height: 820, alt: ["Ekipi i Shqipërisë me flamuj në skenën e EMO 2026", "The Albanian team with flags on stage at EMO 2026"], caption: ["Olimpiada Evropiane (EMO 2026), Vilnius, Lituani.", "European Olympiad (EMO 2026), Vilnius, Lithuania."] } },
];

function Trail({ name, width, height, last, d }) {
  const line = (className) => <g className={className}>
    <path d={d} stroke="#f5cf7a" /><path d={d} stroke="#b93f20" clipPath={`url(#trail-last-${name})`} />
  </g>;
  // The drawn line is complete here; homeMotion.js shortens it to where the visitor is.
  return <svg className={`route-line route-line--${name}`} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <defs><clipPath id={`trail-last-${name}`}><rect x="0" y={last} width={width} height={height} /></clipPath></defs>
    <g fill="none" strokeWidth={name === "wide" ? 7 : 5} strokeDasharray="20 13" strokeLinecap="round">{line("route-ahead")}{line("route-drawn")}</g>
  </svg>;
}

function Stop({ stop, index, sq, title, subtitle, image }) {
  const photo = image ? { src: image, alt: ["", ""] } : stop.photo;
  const at = sq ? 0 : 1;
  return <section className={`route-stop route-stop--${index + 1}`} aria-labelledby={`stop-${stop.key}`}>
    <div className="route-wrap">
      <figure className="route-photo">
        <div className="route-frame"><img src={photo.src} alt={photo.alt[at]} width={photo.width} height={photo.height} loading="lazy" decoding="async" /></div>
        {photo.caption && <figcaption>{photo.caption[at]}</figcaption>}
      </figure>
      <div className="route-copy"><h2 id={`stop-${stop.key}`}>{title}</h2><p>{subtitle}</p>{stop.points && <ul>{stop.points.map(point => <li key={point[1]}>{point[at]}</li>)}</ul>}<Link className={stop.points ? "route-button" : "route-link"} to={stop.to}>{stop.action[at]}</Link></div>
    </div>
  </section>;
}

function VisitorHome() {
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
  const page = useRef(null);
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    let stop, left = false;
    import("./homeMotion").then(({ default: startClimb }) => { if (!left && page.current) stop = startClimb(page.current); }).catch(() => {});
    return () => { left = true; stop?.(); };
  }, []);
  return <div className="home-route" ref={page}>
    <Header />
    <main id="main-content" tabIndex={-1}>
      <section className="home-hero" aria-labelledby="home-title">
        <SummitScene />
        <div className="route-wrap home-hero-copy">
          <h1 id="home-title">{text("hero", "title")}</h1>
          <p>{text("hero", "subtitle")}</p>
          <div className="home-actions"><Link className="route-button" to="/learning">{sq ? "Fillo mësimin" : "Start learning"}</Link><Link className="route-button route-button--line" to="/feed">{sq ? "Shfleto problemet" : "Browse problems"}</Link></div>
          {picture("hero", true)}
        </div>
      </section>
      <section className="home-subjects" aria-labelledby="subjects-title"><div className="route-wrap">
        <h2 id="subjects-title">{sq ? "Zgjidh lëndën" : "Choose a subject"}</h2>
        <nav aria-labelledby="subjects-title">{subjects.map(subject => <Link to={subjectPath(subject)} key={subject}>{subjectLabel(subject, lang)}</Link>)}</nav>
      </div></section>
      <div className="route">
        {TRAILS.map(trail => <Trail key={trail.name} {...trail} />)}
        <span className="route-torch" aria-hidden="true"><svg viewBox="0 0 24 24"><TorchMark /></svg></span>
        {stops.filter(stop => stop.to !== "/forums" || forumsOpen).map(stop => <Stop key={stop.key} stop={stop} index={stops.indexOf(stop)} sq={sq} title={text(stop.key, "title")} subtitle={text(stop.key, "subtitle")} image={saved(stop.key)} />)}
      </div>
      {teachers.length > 0 && <section className="home-mentors"><div className="route-wrap"><header><h2>{text('home_mentors', 'title')}</h2><p>{text('home_mentors', 'subtitle')}</p>{picture('home_mentors')}<Link className="route-link" to="/tutoring">{sq ? 'Shiko seancat individuale' : 'View tutoring sessions'}</Link></header><div>{teachers.slice(0, 3).map(person => <article key={person.user_id}><h3>{person.first_name} {person.last_name}</h3><p className="home-mentor-subject">{subjectLabel(person.subject, lang)}</p><p><RichInlineText text={person.bio} /></p></article>)}</div></div></section>}
      <section className="home-help route-wrap">
        <div className="home-partner">
          <a className="home-partner-link" href="https://sparkeducation.al/" target="_blank" rel="noopener noreferrer" aria-label={sq ? "Vizito SPARK Education" : "Visit SPARK Education"}>
            <img className="home-partner-logo" src={sparkLogo} width="2048" height="2048" loading="lazy" decoding="async" alt="SPARK" />
            <span className="home-partner-site">sparkeducation.al <span aria-hidden="true">↗</span></span>
          </a>
          <div className="home-partner-copy">
            <p className="home-partner-label">{t('partner')}</p>
            <h2>{text('partner', 'title')}</h2>
            <p>{text('partner', 'subtitle')}</p>
          </div>
        </div>
        <div className="home-support">{picture('home_feature_support')}<h2>{text('home_feature_support', 'title')}</h2><p>{text('home_feature_support', 'subtitle')}</p><Link className="route-link" to="/support">{sq ? 'Na kontakto' : 'Contact us'}</Link></div>
      </section>
      <section className="home-closing"><div className="route-wrap"><div><h2>{text('cta', 'title')}</h2><p>{text('cta', 'subtitle')}</p><Link className="route-button" to={blocks.cta?.button_url || '/explore'}>{sq ? 'Eksploro platformën' : 'Explore the platform'}</Link></div>{picture('cta')}</div></section>
    </main>
    <SiteFooter siteName={siteSettings.site_name} />
  </div>;
}

/** Members open on what comes next for them, visitors on what the site is. */
export default function Homepage() {
  const { currentUser, authLoading } = useAuth();
  if (currentUser) return <MemberHome />;
  // Someone with a session waits a moment instead of seeing the visitors' page flash by.
  if (authLoading && localStorage.getItem("token")) return <div className="home-route home-opening"><Header /><main id="main-content" tabIndex={-1} /></div>;
  return <VisitorHome />;
}

