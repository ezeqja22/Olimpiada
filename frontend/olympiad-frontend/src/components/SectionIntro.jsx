import React from "react";
import { useLanguage } from "../context/LanguageContext";
import { SECTION_DEFAULTS } from "../siteContentConfig";
import { useSiteBlock } from "./SitePageIntro";
import RichInlineText from "./RichInlineText";

/** Heading of a tab inside a page. Site editors can change its text like the page headings. */
export default function SectionIntro({ contentKey, title, subtitle }) {
  const { lang } = useLanguage();
  const block = useSiteBlock(contentKey), defaults = SECTION_DEFAULTS[contentKey];
  const text = block?.["subtitle_" + lang]?.trim() || defaults?.["subtitle_" + lang] || subtitle;
  return <header className="section-intro">
    <h2><RichInlineText text={block?.["title_" + lang]?.trim() || defaults?.["title_" + lang] || title} /></h2>
    {text && <p><RichInlineText text={text} /></p>}
  </header>;
}
