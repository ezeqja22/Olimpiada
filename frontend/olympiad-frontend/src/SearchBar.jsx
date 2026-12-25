import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { Search, X } from "lucide-react";
import { useLanguage } from "./context/LanguageContext";
import { subjects, subjectLabel } from "./navigation";
import CompetitionSelect from "./components/CompetitionSelect";
import "./SearchBar.css";

export default function SearchBar({
  placeholder,
  showAdvanced = true,
  initialQuery = "",
  searchMode = "all", // "all", "forums", "subject"
  lockedSubject = null, // For subject-locked searches
  onLocalSearch = null, // Callback for local filtering
  onAdvancedSearch = null, // Callback for advanced local filtering
}) {
  const { lang } = useLanguage(), sq = lang === "sq";
  const navigate = useNavigate();
  const [query, setQuery] = useState(initialQuery);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  useEffect(() => setQuery(initialQuery), [initialQuery]);

  const submit = (event) => {
    event.preventDefault();
    const text = query.trim();
    if (!text) return;
    if (onLocalSearch) return onLocalSearch(text);
    const params = new URLSearchParams({ q: text, category: searchMode === "forums" ? "forums" : searchMode === "subject" ? "problems" : "all" });
    if (searchMode === "subject") params.set("subjects", lockedSubject);
    navigate(`/search?${params}`);
  };
  const clear = () => {
    setQuery("");
    onLocalSearch?.("");
  };
  const advancedSearch = (filters) => {
    setAdvancedOpen(false);
    if (onAdvancedSearch) return onAdvancedSearch(filters);
    const params = new URLSearchParams();
    for (const [name, value] of [["q", filters.query], ["category", filters.category], ["subjects", filters.subjects.join(",")], ["level", filters.level], ["competition", filters.competition], ["year", filters.year], ["tags", filters.tags]]) {
      if (value) params.set(name, value);
    }
    navigate(`/search?${params}`);
  };

  const hint = placeholder || (sq ? "Kërko" : "Search");
  return <>
    <form onSubmit={submit} className="searchbar" role="search">
      <div className="searchbar-field">
        <Search size={20} aria-hidden="true" />
        <input type="text" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={hint} aria-label={hint} />
        {query && <button type="button" onClick={clear} aria-label={sq ? "Pastro kërkimin" : "Clear search"}><X size={18} aria-hidden="true" /></button>}
      </div>
      <button type="submit" className="searchbar-submit">{sq ? "Kërko" : "Search"}</button>
      {showAdvanced && <button type="button" className="searchbar-filters" onClick={() => setAdvancedOpen(true)}>{sq ? "Filtra" : "Filters"}</button>}
    </form>
    {advancedOpen && createPortal(
      <AdvancedSearch onClose={() => setAdvancedOpen(false)} onSearch={advancedSearch} query={query} searchMode={searchMode} lockedSubject={lockedSubject} />,
      document.body,
    )}
  </>;
}

function AdvancedSearch({ onClose, onSearch, query, searchMode, lockedSubject }) {
  const { lang } = useLanguage(), sq = lang === "sq";
  const dialog = useRef(null);
  const forums = searchMode === "forums";
  const blank = { query: "", category: forums ? "forums" : "problems", subjects: lockedSubject ? [lockedSubject] : [], level: "", competition: "", year: "", tags: "" };
  const [form, setForm] = useState({ ...blank, query });
  useEffect(() => {
    const element = dialog.current;
    if (element.showModal) element.showModal(); else element.setAttribute("open", "");
    return () => element.close?.();
  }, []);
  const change = (event) => setForm({ ...form, [event.target.name]: event.target.value });
  const toggle = (subject) => setForm({ ...form, subjects: form.subjects.includes(subject) ? form.subjects.filter((item) => item !== subject) : [...form.subjects, subject] });
  return <dialog ref={dialog} className="search-filters" aria-labelledby="search-filters-title" onCancel={(event) => { event.preventDefault(); onClose(); }} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <form onSubmit={(event) => { event.preventDefault(); onSearch(form); }}>
      <header><h2 id="search-filters-title">{sq ? "Filtra kërkimi" : "Search filters"}</h2>
        <button type="button" onClick={onClose} aria-label={sq ? "Mbyll" : "Close"}><X size={22} aria-hidden="true" /></button></header>
      <label>{sq ? "Fjalë kyçe" : "Keywords"}<input type="text" name="query" value={form.query} onChange={change} /></label>
      {!lockedSubject && <fieldset><legend>{sq ? "Lëndët" : "Subjects"}</legend>
        {subjects.map((subject) => <label key={subject}><input type="checkbox" checked={form.subjects.includes(subject)} onChange={() => toggle(subject)} />{subjectLabel(subject, lang)}</label>)}
      </fieldset>}
      <div className="search-filters__pair">
        <label>{sq ? "Niveli" : "Level"}<input type="text" name="level" value={form.level} onChange={change} placeholder={sq ? "p.sh. Klasa 12, JBMO" : "e.g. Grade 12, JBMO"} /></label>
        {!forums && <label>{sq ? "Viti" : "Year"}<input type="number" name="year" value={form.year} onChange={change} min="1900" max={new Date().getFullYear() + 1} placeholder={sq ? "p.sh. 2024" : "e.g. 2024"} /></label>}
      </div>
      {!forums && <label>{sq ? "Niveli i garës" : "Competition level"}<CompetitionSelect name="competition" value={form.competition} onChange={change} emptyLabel={sq ? "Të gjitha" : "All"} /></label>}
      <label>{sq ? "Temat, të ndara me presje" : "Topics, separated by commas"}<input type="text" name="tags" value={form.tags} onChange={change} placeholder={sq ? "p.sh. algjebër, gjeometri" : "e.g. algebra, geometry"} /></label>
      <footer><button type="button" onClick={() => setForm(blank)}>{sq ? "Pastro" : "Clear"}</button><button type="submit" className="route-button">{sq ? "Kërko" : "Search"}</button></footer>
    </form>
  </dialog>;
}
