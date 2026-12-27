import React, { useState } from "react";
import { Link } from "react-router-dom";
import RoutePage from "./components/RoutePage";
import SitePageIntro from "./components/SitePageIntro";
import { CampScene, ForumRow } from "./components/ForumDirectory";
import { CatalogueState, textKey, useCatalogue } from "./catalogue";
import { loginIntent } from "./navigation";
import { useLanguage } from "./context/LanguageContext";

/** The forum list for visitors without an account. */
export default function PublicForums() {
  const { lang } = useLanguage(), sq = lang === "sq";
  const [query, setQuery] = useState("");
  const forums = useCatalogue("/public/forums");
  const visible = (forums.rows || []).filter((forum) => textKey(`${forum.title} ${forum.subject}`).includes(textKey(query)));
  const signIn = { to: "/login", state: loginIntent("/forums") };
  return <RoutePage className="forums-page-v2">
    <SitePageIntro camp contentKey="page_forums" title={sq ? "Forumet" : "Forums"} scene={<CampScene />} />
    <div className="route-wrap route-body route-columns">
      <section aria-label={sq ? "Forumet publike" : "Public forums"}>
        {!!forums.rows?.length && <label className="route-field forum-search">{sq ? "Kërko forume" : "Search forums"}<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>}
        {!forums.rows ? <CatalogueState state={forums} />
          : visible.length ? <ul className="route-rows">{visible.map((forum) => <ForumRow key={forum.id} forum={forum}><Link className="route-link" {...signIn}>{sq ? "Hyr për t’u bashkuar" : "Log in to join"}</Link></ForumRow>)}</ul>
            : <p>{query ? (sq ? "Nuk u gjetën forume për këtë kërkim." : "No forums match this search.") : (sq ? "Ende nuk ka forume publike." : "No public forums yet.")}</p>}
      </section>
      <aside className="route-aside"><section>
        <h2>{sq ? "Merr pjesë" : "Take part"}</h2>
        <p>{sq ? "Me llogari mund të bashkohesh në forume, të shkruash dhe të krijosh një forum. Forumet private kanë nevojë për miratim." : "With an account you can join forums, write in them and create your own. Private forums need approval."}</p>
        <div className="route-actions forum-aside-actions"><Link className="route-button" {...signIn}>{sq ? "Hyr" : "Log in"}</Link><Link className="route-button route-button--line" to="/signup" state={loginIntent("/forums")}>{sq ? "Regjistrohu" : "Sign up"}</Link></div>
      </section></aside>
    </div>
  </RoutePage>;
}

