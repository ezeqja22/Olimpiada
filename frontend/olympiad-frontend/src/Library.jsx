import React, { useEffect, useRef, useState } from "react";
import axios from "axios";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import { useLanguage } from "./context/LanguageContext";
import { loginIntent } from "./navigation";
import { API, authHeaders, CatalogueState, useCatalogue } from "./catalogue";
import { BOOK_LEVELS, LIBRARY_KINDS as kinds, filterLibrary, popularBooks } from "./libraryMeta";
import BookReader from "./BookReader";
import SitePageIntro from "./components/SitePageIntro";
import "./Library.css";

const details = (doc, sq) => [kinds[doc.kind]?.[sq ? 0 : 1], doc.subject, doc.discipline, doc.kind === "book" && doc.level].filter(Boolean).join(", ");

function Reader({ doc, sq }) {
  const { currentUser, authLoading } = useAuth();
  if (!doc.available) return <p className="route-note">{sq ? "PDF-ja ende nuk është gati." : "The PDF is not available yet."}</p>;
  if (authLoading) return <p role="status">{sq ? "Duke ngarkuar…" : "Loading…"}</p>;
  if (!currentUser) return <div className="route-actions"><Link className="route-button" to="/login" state={loginIntent("/library/" + doc.id)}>{sq ? "Hyr për të lexuar" : "Sign in to read"}</Link><Link className="route-button route-button--line" to="/signup" state={loginIntent("/library/" + doc.id)}>{sq ? "Krijo llogari" : "Create an account"}</Link></div>;
  return <BookReader key={doc.id + ":" + currentUser.id} doc={doc} sq={sq} />;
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
      <Link className="route-link" to="/library">{sq ? "Kthehu te biblioteka" : "Back to the library"}</Link>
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
      <Link className="route-button" to={"/library/" + book.id}>{sq ? "Lexo" : "Read"}</Link>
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
            <span className="library-card-meta">{[doc.subject, doc.kind==="book"&&doc.level, doc.page_count>0&&`${doc.page_count} ${sq?"faqe":"pages"}`].filter(Boolean).join(" · ")}</span>
          </span>
        </Link>
      </li>)}</ul>}
  </div>;
}
const emptyFilters={kind:"",subject:"",discipline:"",level:""};
export default function Library() {
  const language = useLanguage().lang;
  const sq = language === "sq";
  const catalogue = useCatalogue("/public/library");
  const { id } = useParams();
  const previousId = useRef(id);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState(emptyFilters);
  const [order, setOrder] = useState("az");
  const [view, setView] = useState(initialView);
  const rows = catalogue.rows || [];
  const doc = id && rows.find(row=>String(row.id)===id);
  useEffect(()=>{
    if (previousId.current && !id) catalogue.retry();
    previousId.current=id;
  },[id,catalogue.retry]);
  if(doc) return <main className="library-page"><Book key={doc.id} doc={doc}/></main>;
  const found=filterLibrary(rows,filters,query,order,sq?"sq":"en");
  const optionsRows=rows.filter(row=>!filters.kind||row.kind===filters.kind);
  function setKind(kind){setFilters(prev=>({...prev,kind,level:"",subject:"",discipline:""}));}
  function setFilter(key,value){setFilters(prev=>({...prev,[key]:value}));}
  function changeView(value) {
    setView(value);
    try { localStorage.setItem(VIEW_KEY,value); } catch { /* The selected view still works for this visit. */ }
  }
  return <main className="library-page">
    <SitePageIntro contentKey="page_library" title={sq?"Biblioteka":"Library"} subtitle={sq?"Gjej libra, booklet-e dhe materiale trajnimi.":"Find books, booklets and training materials."}/>
    {!catalogue.rows ? <div className="route-wrap route-body"><CatalogueState state={catalogue}/></div> : <>
      {id && <p className="route-wrap library-missing" role="status">{sq?"Dokumenti nuk u gjet.":"Document not found."}</p>}
      {rows.length ? <>
        <PopularBooks rows={rows} sq={sq}/>
        <div className="route-wrap library-tools">
          <label className="route-field library-search">{sq?"Kërko në bibliotekë":"Search the library"}<input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder={sq?"Titulli ose autori":"Title or author"}/></label>
          <label className="route-field">{sq?"Lloji i materialit":"Material type"}<select value={filters.kind} onChange={event=>setKind(event.target.value)}>
            <option value="">{sq?"Të gjitha":"All types"}</option>
            {Object.entries(kinds).map(([key,label])=><option key={key} value={key}>{label[sq?0:1]}</option>)}
          </select></label>
          {filters.kind==="book"&&<label className="route-field">{sq?"Vështirësia":"Difficulty"}<select value={filters.level} onChange={event=>setFilter("level",event.target.value)}>
            <option value="">{sq?"Të gjitha":"All levels"}</option>{BOOK_LEVELS.map(level=><option key={level}>{level}</option>)}
          </select></label>}
          {Object.entries(sq?{subject:"Lënda",discipline:"Tema"}:{subject:"Subject",discipline:"Topic"}).map(([key,label])=><label className="route-field" key={key}>{label}
            <select value={filters[key]} onChange={event=>setFilter(key,event.target.value)}><option value="">{sq?"Të gjitha":"All"}</option>
              {[...new Set(optionsRows.map(row=>row[key]).filter(Boolean))].sort().map(value=><option key={value}>{value}</option>)}
            </select>
          </label>)}
          <label className="route-field">{sq?"Renditja":"Sort by"}<select value={order} onChange={event=>setOrder(event.target.value)}>
            <option value="az">{sq?"Emri A–Z":"Name A–Z"}</option><option value="za">{sq?"Emri Z–A":"Name Z–A"}</option><option value="newest">{sq?"Më të rejat":"Newest"}</option>
          </select></label>
          <button className="route-button route-button--line library-reset" type="button" onClick={()=>{setQuery("");setFilters(emptyFilters);setOrder("az");}}>{sq?"Pastro filtrat":"Clear filters"}</button>
        </div>
        <div className="route-wrap library-view-bar">
          <p role="status" className="library-result-count">{found.length} {sq?"rezultate":"results"}</p>
          <ViewPicker view={view} onChange={changeView} sq={sq}/>
        </div>
        {found.length && view==="shelf" ? <Shelf books={found} sq={sq}/> : <Results rows={found} sq={sq}/>}
      </> : <section className="route-wrap shelf-choice"><h2>{sq?"Biblioteka është ende bosh":"The library is empty"}</h2>
        <Link className="route-button" to="/feed">{sq?"Hap problemet":"Open the problems"}</Link></section>}
    </>}
  </main>;
}
