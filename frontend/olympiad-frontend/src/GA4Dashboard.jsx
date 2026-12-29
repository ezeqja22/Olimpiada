import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { API, authHeaders } from "./catalogue";
import ActivityChart from "./components/ActivityChart";
import { AdminState, AdminTable, useAdminText } from "./components/AdminKit";

const pageNames = {
  "/homepage": ["Kryefaqja", "Homepage"], "/feed": ["Problemat", "Problems"], "/explore": ["Eksploro", "Explore"], "/learning": ["Mësimi", "Learning"],
  "/library": ["Biblioteka", "Library"], "/olympiads": ["Olimpiadat", "Olympiads"], "/weekly": ["Problema e javës", "Problem of the week"],
  "/forums": ["Forumet", "Forums"], "/forum/-": ["Brenda një forumi", "Inside a forum"], "/login": ["Hyrja", "Log in"], "/signup": ["Regjistrimi", "Sign up"],
  "/verify-email": ["Konfirmimi i emailit", "Email confirmation"], "/faq": ["Pyetje të shpeshta", "FAQ"], "/support": ["Ndihma", "Support"], "/search": ["Kërkimi", "Search"],
  "/teacher/apply": ["Bëhu mësues", "Become a teacher"], "/family": ["Prindër & Raporte", "Parents & Reports"], "/settings": ["Cilësimet", "Settings"], "/create-problem": ["Problemë e re", "New problem"],
  "/profile": ["Profili im", "My profile"], "/profile/-": ["Profili i një anëtari", "A member's profile"], "/user/-": ["Profili i një anëtari", "A member's profile"],
  "/progress": ["Ecuria", "Progress"], "/progress/-": ["Ecuria e një nxënësi", "A student's progress"], "/followers/-": ["Ndjekësit", "Followers"], "/following/-": ["Ndjekjet", "Following"],
};
const sourceNames = {
  Direct: ["Drejtpërdrejt", "Direct"], "Organic Search": ["Kërkim në Google e të tjerë", "Search engines"], "Organic Social": ["Rrjete sociale", "Social networks"],
  Referral: ["Lidhje nga faqe të tjera", "Links from other sites"], Email: ["Email", "Email"], Unassigned: ["E panjohur", "Unknown"], "(not set)": ["E panjohur", "Unknown"],
};
// Google names countries in English. Those most visitors come from are listed here.
const countryNames = {
  Albania: ["Shqipëria", "Albania"], Kosovo: ["Kosova", "Kosovo"], "North Macedonia": ["Maqedonia e Veriut", "North Macedonia"], Montenegro: ["Mali i Zi", "Montenegro"],
  Italy: ["Italia", "Italy"], Greece: ["Greqia", "Greece"], Germany: ["Gjermania", "Germany"], Switzerland: ["Zvicra", "Switzerland"], Austria: ["Austria", "Austria"], France: ["Franca", "France"],
  "United Kingdom": ["Mbretëria e Bashkuar", "United Kingdom"], "United States": ["Shtetet e Bashkuara", "United States"], "(not set)": ["I panjohur", "Unknown"],
};

function PageName({ path }) {
  const { t } = useAdminText();
  if (pageNames[path]) return <span>{t(...pageNames[path])}</span>;
  const problem = /^\/problem\/(\d+)$/.exec(path);
  return path.startsWith("/") ? <Link to={path}>{problem ? t(`Problema ${problem[1]}`, `Problem ${problem[1]}`) : path}</Link> : <span>{path}</span>;
}

/** Visits counted by Google Analytics in the chosen period. Until it is connected, says which step is missing. */
export default function GA4Dashboard({ range }) {
  const { t } = useAdminText();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    axios.get(`${API}/access/admin/ga4`, { params: { range }, headers: authHeaders() })
      .then((response) => { if (live) setData({ ...response.data, range }); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [range, version]);

  const reader = data?.service_account || t("adresën e llogarisë së shërbimit", "the address of the service account");
  const problems = {
    not_connected: t("Google Analytics nuk është lidhur ende. Serverit i duhen GA4_PROPERTY_ID dhe GA4_SERVICE_ACCOUNT_JSON.", "Google Analytics is not connected yet. The server needs GA4_PROPERTY_ID and GA4_SERVICE_ACCOUNT_JSON."),
    property: t("GA4_PROPERTY_ID duhet të jetë vetëm numër, jo kodi që fillon me G-.", "GA4_PROPERTY_ID must be the number only, not the code that starts with G-."),
    key: t("Google nuk e pranoi çelësin. Kopjo përsëri të gjithë skedarin JSON te GA4_SERVICE_ACCOUNT_JSON.", "Google did not accept the key. Copy the whole JSON file into GA4_SERVICE_ACCOUNT_JSON again."),
    api_off: t("Çelësi punon, por Google Analytics Data API nuk është ndezur në projektin e Google Cloud.", "The key works, but the Google Analytics Data API is not turned on in the Google Cloud project."),
    access: t(`Çelësi punon, por nuk ka të drejtë leximi. Te Google Analytics shto ${reader} si Viewer dhe kontrollo GA4_PROPERTY_ID.`, `The key works, but it may not read this property. In Google Analytics add ${reader} as a Viewer, and check GA4_PROPERTY_ID.`),
  };
  const problem = data?.problem && (problems[data.problem] || "");
  const unreachable = failed || problem === "";
  const ready = data && !data.problem && !failed;
  const table = (title, head, rows) => <section>
    <header><h2>{title}</h2></header>
    {rows.length ? <AdminTable label={title} head={head} rows={rows} /> : <p className="admin-empty">{t("Asgjë ende në këtë periudhë.", "Nothing yet in this period.")}</p>}
  </section>;
  const named = (names, value) => (names[value] ? t(...names[value]) : value);

  return <>
    <section className="publishing-section">
      <header><h2>{t("Vizitat në faqe", "Visits to the site")}</h2>
        <p>{t("Nga Google Analytics. Numërohen vetëm vizitorët që pranuan, prandaj numrat e vërtetë janë më të lartë.", "From Google Analytics. Only visitors who agreed are counted, so the real numbers are higher.")}</p></header>
      <AdminState loading={!data && !failed} error={unreachable && t("Google Analytics nuk u përgjigj.", "Google Analytics did not answer.")} onRetry={() => setVersion((value) => value + 1)} />
      {!failed && problem && <p role="status">{problem}</p>}
      {ready && <dl className="publishing-health">{[
        [t("Vizitorë", "Visitors"), data.visitors], [t("Vizitorë të rinj", "New visitors"), data.new_visitors],
        [t("Vizita", "Visits"), data.visits], [t("Faqe të hapura", "Pages opened"), data.page_views], [t("Në 30 minutat e fundit", "In the last 30 minutes"), data.now],
      ].map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>}
    </section>
    {ready && <>
      <ActivityChart series={data.series} range={data.range} title={t("Vizitat gjatë periudhës", "Visits over the period")}
        measures={[["visitors", t("Vizitorë", "Visitors")], ["page_views", t("Faqe të hapura", "Pages opened")]]}
        summary={data.range === "1d" ? t("Vetëm sot, orë pas ore.", "Today only, hour by hour.")
          : t("Kush kthehet në një ditë tjetër mund të numërohet përsëri në grafik.", "Someone who comes back on another day can be counted again in the chart.")} />
      <div className="admin-overview">
        {table(t("Faqet më të hapura", "Most opened pages"), [t("Faqja", "Page"), t("Herë", "Times")], data.pages.map(({ path, count }) => ({ key: path, cells: [<PageName path={path} />, count] })))}
        {table(t("Nga vijnë vizitat", "Where visits come from"), [t("Burimi", "Source"), t("Vizita", "Visits")], data.sources.map(({ source, count }) => ({ key: source, cells: [named(sourceNames, source), count] })))}
        {table(t("Vendet", "Countries"), [t("Vendi", "Country"), t("Vizitorë", "Visitors")], data.countries.map(({ country, count }) => ({ key: country, cells: [named(countryNames, country), count] })))}
      </div>
    </>}
    <p className="publishing-section"><a className="route-link" href="https://analytics.google.com/analytics/web/" target="_blank" rel="noopener noreferrer">{t("Hap Google Analytics", "Open Google Analytics")}</a></p>
  </>;
}
