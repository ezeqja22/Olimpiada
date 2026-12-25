import React from "react";
import { useLanguage } from "../context/LanguageContext";
import { competitionLabel, competitionLevels } from "../competition";

/** Choice of competition level. The empty choice means that none is given. */
export default function CompetitionSelect({ emptyLabel, ...props }) {
  const { lang } = useLanguage();
  return <select {...props}>
    <option value="">{emptyLabel || (lang === "sq" ? "Pa nivel gare" : "No competition level")}</option>
    {competitionLevels.map((key) => <option key={key} value={key}>{competitionLabel(key, lang)}</option>)}
  </select>;
}
