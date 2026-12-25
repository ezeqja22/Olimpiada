import React, { useEffect, useState } from "react";
import axios from "axios";
import { useLanguage } from "../context/LanguageContext";
import RichInlineText from "./RichInlineText";
import { SECTION_DEFAULTS } from "../siteContentConfig";
import "../routePages.css";

const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";

/** Read only the public CMS content. Empty/missing values keep the original page copy. */
export function useSiteBlock(key) {
  const [block, setBlock] = useState(null);
  useEffect(() => {
    let active = true;
    axios.get(API + "/experience/content")
      .then(r => { if (active) setBlock(r.data?.[key] || null); })
      .catch(() => {});
    return () => { active = false; };
  }, [key]);
  return block;
}

/** Page heading on the sun, or on the green of the evening camp. Site editors can change its text and add a photo. */
export default function SitePageIntro({ contentKey, title, subtitle, scene, camp = false, children }) {
  const { lang } = useLanguage();
  const block = useSiteBlock(contentKey);
  const displayTitle = block?.["title_" + lang]?.trim() || SECTION_DEFAULTS[contentKey]?.["title_" + lang] || title;
  const displaySubtitle = block?.["subtitle_" + lang]?.trim() || SECTION_DEFAULTS[contentKey]?.["subtitle_" + lang] || subtitle;
  const image = block?.image_url?.trim();
  return <header className={camp ? "sun-head sun-head--camp" : "sun-head"}>
    {!image && scene}
    <div className="route-wrap">
      <h1><RichInlineText text={displayTitle} /></h1>
      {displaySubtitle && <p><RichInlineText text={displaySubtitle} /></p>}
      {image && <img className="sun-head__photo" loading="lazy" decoding="async" src={image} alt={displayTitle} />}
    </div>
    {children}
  </header>;
}
