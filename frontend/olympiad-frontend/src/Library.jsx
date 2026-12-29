import React, { useEffect, useRef, useState } from "react";
import axios from "axios";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import { useLanguage } from "./context/LanguageContext";
import { loginIntent } from "./navigation";
import { API, authHeaders, CatalogueState, useCatalogue } from "./catalogue";
import { BOOK_LEVELS, LIBRARY_KINDS as kinds, filterLibrary, popularBooks, librarySubject, librarySubjects, librarySubjectLabel, sameLibrarySubject, libraryPath, languageLabel, externalLibraryUrl } from "./libraryMeta";
import BookReader from "./BookReader";
import SitePageIntro from "./components/SitePageIntro";
import "./Library.css";

const details = (doc, sq) => [kinds[doc.kind]?.[sq ? 0 : 1], librarySubjectLabel(doc.subject,sq), doc.discipline, doc.kind === "book" && doc.level, languageLabel(doc.language,sq), doc.is_external && (sq?"Burim i jashtëm":"External source")].filter(Boolean).join(", ");

function ExternalResource({doc,sq}) {
  const [state,setState]=useState({url:"",failed:false});
  const [version,setVersion]=useState(0);
  useEffect(()=>{
    let active=true;
    setState({url:"",failed:false});
    axios.get(API+`/core/library/${doc.id}/source`,{headers:authHeaders()}).then(({data})=>{
      if (active) {
        const url=externalLibraryUrl(data?.url);
        setState({url,failed:!url});
      }
    }).catch(()=>{if(active)setState({url:"",failed:true});});
    return ()=>{active=false;};
  },[doc.id,version]);
  if(state.failed) return <p role="alert">{sq?"Burimi nuk u ngarkua.":"The source could not be loaded."} <button type="button" className="route-text-button" onClick={()=>setVersion(v=>v+1)}>{sq?"Provo përsëri":"Retry"}</button></p>;
  if(!state.url) return <p role="status">{sq?"Duke ngarkuar…":"Loading…"}</p>;
  return <div className="library-source">
    <p className="route-note">{sq?"Ky material hapet në faqen origjinale të botuesit.":"This material opens on the original publisher’s website."}</p>
    <a className="route-button" href={state.url} target="_blank" rel="noopener noreferrer">{sq?"Hap burimin":"Open source"}</a>
  </div>;
}

function Reader({ doc, sq }) {
  const { currentUser, authLoading } = useAuth();
  if (!doc.available) return <p className="route-note">{sq ? "PDF-ja ende nuk është gati." : "The PDF is not available yet."}</p>;
  if (authLoading) return <p role="status">{sq ? "Duke ngarkuar…" : "Loading…"}</p>;
  if (!currentUser) return <div className="route-actions"><Link className="route-button" to="/login" state={loginIntent("/library/" + doc.id)}>{sq ? "Hyr për të lexuar" : "Sign in to read"}</Link><Link className="route-button route-button--line" to="/signup" state={loginIntent("/library/" + doc.id)}>{sq ? "Krijo llogari" : "Create an account"}</Link></div>;
  return doc.is_external
    ? <ExternalResource key={doc.id + ":" + currentUser.id} doc={doc} sq={sq}/>
    : <BookReader key={doc.id + ":" + currentUser.id} doc={doc} sq={sq}/>;
}

function Book({ doc }) {
  const sq = useLanguage().lang === "sq";
  const { currentUser, authLoading } = useAuth();
  const reported = useRef(null);
  useEffect(() => {
    if (authLoading || !currentUser || !["user", "student"].includes(currentUser.role) || currentUser.is_superuser || doc.kind !== "book" || !doc.available) return;
    const visit = `${currentUser.id}:${doc.id}`;
    if (reported.current === visit) return;
    reported.current = visit;
    axios.post(API + `/core/library/${doc.id}/click`, null, {headers:authHeaders()}).catch(() => {});
  }, [authLoading, currentUser, doc.id, doc.kind, doc.available]);
  return <>
    <header className="sun-head"><div className="route-wrap">
      <Link className="route-link" to={libraryPath(doc.subject)}>{sq ? "Kthehu te biblioteka" : "Back to the library"}</Link>
      <h1 className="book-title">{doc.title}</h1>
      <p>{[doc.author, details(doc, sq)].filter(Boolean).join(". ")}</p>
    </div></header>
    <div className="route-wrap route-body">
      {doc.description && <p className="book-description">{doc.description}</p>}
      <Reader key={doc.id} doc={doc} sq={sq} />
    </div>
  </>;
}

function PopularBooks({rows, sq}) {
  const books = popularBooks(rows);
  return <section className="route-wrap library-popular" aria-labelledby="library-popular-title">
    <h2 id="library-popular-title">{sq ? "10 librat më të klikuar" : "Top 10 most opened books"}</h2>
    {books.length ? <ol>{books.map(doc=><li key={doc.id}>
      <Link to={"/library/"+doc.id}><strong>{doc.title}</strong><small>{doc.level || (sq?"Libër":"Book")}</small></Link>
      <span className="library-count">{doc.student_click_count} {sq?"hapje":"opens"}</span>
    </li>)}</ol> : <p className="route-note">{sq?"Renditja do të plotësohet pas hapjeve të para nga nxënësit.":"The ranking will appear after students first open a book."}</p>}
  </section>;
}

/** Books stand on the shelf with a height of their own, so the row does not look machine cut. */
const HEIGHTS = [86, 97, 74, 91, 82, 88, 95, 78];

function Shelf({ books, sq }) {
  const [open, setOpen] = useState(null);
  const book = books.find((doc) => doc.id === open) || books[0];
  return <>
    <div className="bookshelf"><div className="route-wrap"><ul>{books.map((doc, index) => <li key={doc.id}>
      <button type="button" aria-pressed={doc.id === book.id} data-cover={doc.id % 6} data-long={doc.title.length > 26 || undefined} style={{ "--tall": HEIGHTS[index % HEIGHTS.length] + "%" }} onClick={() => setOpen(doc.id)}><span>{doc.title}</span></button>
    </li>)}</ul><div className="bookshelf__board" /></div></div>
    <section className="route-wrap shelf-choice" aria-live="polite">
      <h2>{book.title}</h2>
      <p>{[book.author, details(book, sq)].filter(Boolean).join(". ")}</p>
      {book.description && <p className="route-note">{book.description}</p>}
      <Link className="route-button" to={"/library/" + book.id}>{book.is_external ? (sq?"Shiko materialin":"View resource") : (sq ? "Lexo" : "Read")}</Link>
    </section>
  </>;
}

const VIEW_KEY = "olimpiada.library.view";
const initialView = () => {
  try { return localStorage.getItem(VIEW_KEY) === "cards" ? "cards" : "shelf"; }
  catch { return "shelf"; }
};

function ViewPicker({view, onChange, sq}) {
  return <div className="library-view-picker" role="group" aria-label={sq?"Pamja e bibliotekës":"Library view"}>
    <button type="button" aria-pressed={view==="shelf"} onClick={()=>onChange("shelf")}>{sq?"Raft librash":"Bookshelf"}</button>
    <button type="button" aria-pressed={view==="cards"} onClick={()=>onChange("cards")}>{sq?"Karta":"Cards"}</button>
  </div>;
}

function Results({rows,sq}) {
  return <div className="route-wrap library-results">
    {!rows.length ? <p className="route-note">{sq?"Nuk u gjet asnjë dokument.":"No documents found."}</p> :
      <ul className="library-grid">{rows.map(doc=><li key={doc.id}>
        <Link className="library-card" to={"/library/"+doc.id}>
          <span className="library-card-cover" data-cover={doc.id%6} aria-hidden="true"></span>
          <span className="library-card-main">
            <span className="library-card-type">{kinds[doc.kind]?.[sq?0:1] || doc.kind}</span>
            <strong>{doc.title}</strong>
            {doc.author && <small>{doc.author}</small>}
            <span className="library-card-meta">{[librarySubjectLabel(doc.subject,sq), doc.kind==="book"&&doc.level, languageLabel(doc.language,sq), doc.is_external&&(sq?"Burim i jashtëm":"External source"), doc.page_count>0&&`${doc.page_count} ${sq?"faqe":"pages"}`].filter(Boolean).join(" · ")}</span>
          </span>
        </Link>
      </li>)}</ul>}
  </div>;
}
const emptyFilters={kind:"",discipline:"",level:"",language:""};
function SubjectPicker({subjects, selected, onChange, sq}) {
  return <section className="route-wrap library-subject-picker" aria-label={sq?"Raftet sipas lëndëve":"Subject bookshelves"}>
    <h2>{sq?"Zgjidh lëndën":"Choose a subject"}</h2>
    <div role="group" aria-label={sq?"Lënda":"Subject"} className="library-subject-options">
      {subjects.map(subject=><button type="button" key={subject} aria-pressed={sameLibrarySubject(selected,subject)} onClick={()=>onChange(subject)}>{librarySubjectLabel(subject,sq)}</button>)}
    </div>
  </section>;
}
export default function Library() {
  const language = useLanguage().lang;
  const sq = language === "sq";
  const catalogue = useCatalogue("/public/library");
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const previousId = useRef(id);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState(emptyFilters);
  const [order, setOrder] = useState("az");
  const [view, setView] = useState(initialView);
  const rows = catalogue.rows || [];
  const doc = id && rows.find(row=>String(row.id)===id);
  const subjects=librarySubjects(rows);
  const requested=searchParams.get("subject") || "Mathematics";
  const subject=subjects.find(name=>sameLibrarySubject(name,requested)) || "Mathematics";
  const subjectRows=rows.filter(row=>sameLibrarySubject(row.subject,subject));
  useEffect(()=>{
    if (previousId.current && !id) catalogue.retry();
    previousId.current=id;
  },[id,catalogue.retry]);
  useEffect(()=>{setQuery(""); setFilters(emptyFilters);},[subject]);
  if(doc) return <main className="library-page"><Book key={doc.id} doc={doc}/></main>;
  const found=filterLibrary(subjectRows,filters,query,order,sq?"sq":"en");
  const optionsRows=subjectRows.filter(row=>!filters.kind||row.kind===filters.kind);
  function changeSubject(value){
    setQuery(""); setFilters(emptyFilters);
    setSearchParams(sameLibrarySubject(value,"Mathematics") ? {} : {subject:librarySubject(value)});
  }
  function setKind(kind){setFilters(prev=>({...prev,kind,level:"",discipline:""}));}
  function setFilter(key,value){setFilters(prev=>({...prev,[key]:value}));}
  function changeView(value) {
    setView(value);
    try { localStorage.setItem(VIEW_KEY,value); } catch { /* The selected view still works for this visit. */ }
  }
  return <main className="library-page">
    <SitePageIntro contentKey="page_library" title={sq?"Biblioteka":"Library"} subtitle={sq?"Gjej libra, booklet-e dhe materiale trajnimi.":"Find books, booklets and training materials."}/>
    {!catalogue.rows ? <div className="route-wrap route-body"><CatalogueState state={catalogue}/></div> : <>
      {id && <p className="route-wrap library-missing" role="status">{sq?"Dokumenti nuk u gjet.":"Document not found."}</p>}
      <SubjectPicker subjects={subjects} selected={subject} onChange={changeSubject} sq={sq}/>
      <section className="route-wrap library-subject-heading"><h2>{librarySubjectLabel(subject,sq)}</h2></section>
      {subjectRows.length ? <>
        <PopularBooks rows={subjectRows} sq={sq}/>
        <div className="route-wrap library-tools">
          <label className="route-field library-search">{sq?"Kërko në bibliotekë":"Search the library"}<input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder={sq?"Titulli ose autori":"Title or author"}/></label>
          <label className="route-field">{sq?"Lloji i materialit":"Material type"}<select value={filters.kind} onChange={event=>setKind(event.target.value)}>
            <option value="">{sq?"Të gjitha":"All types"}</option>
            {Object.entries(kinds).map(([key,label])=><option key={key} value={key}>{label[sq?0:1]}</option>)}
          </select></label>
          {filters.kind==="book"&&<label className="route-field">{sq?"Vështirësia":"Difficulty"}<select value={filters.level} onChange={event=>setFilter("level",event.target.value)}>
            <option value="">{sq?"Të gjitha":"All levels"}</option>{BOOK_LEVELS.map(level=><option key={level}>{level}</option>)}
          </select></label>}
          <label className="route-field">{sq?"Tema":"Topic"}<select value={filters.discipline} onChange={event=>setFilter("discipline",event.target.value)}><option value="">{sq?"Të gjitha":"All topics"}</option>
            {[...new Set(optionsRows.map(row=>row.discipline).filter(Boolean))].sort().map(value=><option key={value}>{value}</option>)}
          </select></label>
          <label className="route-field">{sq?"Gjuha":"Language"}<select value={filters.language} onChange={event=>setFilter("language",event.target.value)}><option value="">{sq?"Të gjitha":"All languages"}</option>
            {["sq","en","other"].map(code=><option key={code} value={code}>{languageLabel(code,sq)}</option>)}
          </select></label>
          <label className="route-field">{sq?"Renditja":"Sort by"}<select value={order} onChange={event=>setOrder(event.target.value)}>
            <option value="az">{sq?"Emri A–Z":"Name A–Z"}</option><option value="za">{sq?"Emri Z–A":"Name Z–A"}</option><option value="newest">{sq?"Më të rejat":"Newest"}</option>
          </select></label>
          <button className="route-button route-button--line library-reset" type="button" onClick={()=>{setQuery("");setFilters(emptyFilters);setOrder("az");}}>{sq?"Pastro filtrat":"Clear filters"}</button>
        </div>
        <div className="route-wrap library-view-bar">
          <p role="status" className="library-result-count">{found.length} {sq?"rezultate":"results"}</p>
          <ViewPicker view={view} onChange={changeView} sq={sq}/>
        </div>
        {found.length > 0 && view==="shelf" ? <Shelf key={subject} books={found} sq={sq}/> : <Results rows={found} sq={sq}/>}
      </> : <section className="route-wrap shelf-choice"><p className="route-note">{sq?"Nuk ka ende materiale për këtë lëndë.":"No materials have been added for this subject yet."}</p></section>}
    </>}
  </main>;
}
