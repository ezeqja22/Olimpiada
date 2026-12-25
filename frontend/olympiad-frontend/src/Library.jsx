import React, { useEffect, useState } from "react";
import axios from "axios";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import { useLanguage } from "./context/LanguageContext";
import { loginIntent } from "./navigation";
import { API, authHeaders, CatalogueState, textKey, useCatalogue } from "./catalogue";
import SitePageIntro from "./components/SitePageIntro";
import "./Library.css";

const kinds = {
  book: ["Libër", "Book"], magazine: ["Revistë", "Magazine"], booklet: ["Broshurë", "Booklet"],
  training: ["Material trajnimi", "Training material"],
};
const details = (doc, sq) => [kinds[doc.kind]?.[sq ? 0 : 1], doc.subject, doc.discipline, doc.level].filter(Boolean).join(", ");

function Reader({ doc, sq }) {
  const { currentUser, authLoading } = useAuth();
  const [page, setPage] = useState(1);
  const [image, setImage] = useState(null);
  const [error, setError] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [retry, setRetry] = useState(0);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    if (!currentUser || !doc.available) return undefined;
    const controller = new AbortController();
    let objectUrl;
    setImage(null);
    setError("");
    axios.get(API + "/core/library/" + doc.id + "/pages/" + page, {
      headers: authHeaders(), responseType: "blob", signal: controller.signal,
    }).then(({ data }) => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(data);
      setImage(objectUrl);
    }).catch(() => {
      if (!controller.signal.aborted) setError(sq ? "Faqja nuk u hap." : "The page failed to load.");
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [currentUser, doc.id, doc.available, page, retry, sq]);

  async function download() {
    setDownloading(true);
    setDownloadError("");
    try {
      const { data } = await axios.get(API + "/core/library/" + doc.id + "/download", { headers: authHeaders(), responseType: "blob" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(data);
      link.download = "olimpiada-material-" + doc.id + ".pdf";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch {
      setDownloadError(sq ? "Shkarkimi dështoi. Provo përsëri." : "Download failed. Please try again.");
    } finally {
      setDownloading(false);
    }
  }

  if (!doc.available) return <p className="route-note">{sq ? "PDF-ja ende nuk është gati." : "The PDF is not available yet."}</p>;
  if (authLoading) return <p role="status">{sq ? "Duke ngarkuar…" : "Loading…"}</p>;
  if (!currentUser) return <Link className="route-button" to="/login" state={loginIntent("/library/" + doc.id)}>{sq ? "Hyr për të lexuar" : "Sign in to read"}</Link>;
  return <section className="reader" aria-label={sq ? "Lexuesi" : "Reader"}>
    <div className="reader-tools">
      <button type="button" className="route-text-button" aria-label={sq ? "Faqja e mëparshme" : "Previous page"} disabled={page === 1} onClick={() => setPage(page - 1)}>{sq ? "Mbrapa" : "Previous"}</button>
      <label>{sq ? "Faqja" : "Page"} <select value={page} onChange={(event) => setPage(Number(event.target.value))}>
        {Array.from({ length: doc.page_count }, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
      </select> {sq ? "nga" : "of"} {doc.page_count}</label>
      <button type="button" className="route-text-button" aria-label={sq ? "Faqja tjetër" : "Next page"} disabled={page >= doc.page_count} onClick={() => setPage(page + 1)}>{sq ? "Përpara" : "Next"}</button>
      <label className="reader-zoom">{sq ? "Zmadhimi" : "Zoom"} <select value={zoom} onChange={(event) => setZoom(Number(event.target.value))}>
        <option value={1}>{sq ? "Sa gjerësia" : "Fit width"}</option><option value={1.5}>150%</option><option value={2}>200%</option><option value={3}>300%</option>
      </select></label>
      {doc.kind === "training" && <button type="button" className="route-button route-button--line" disabled={downloading} onClick={download}>{sq ? "Shkarko PDF" : "Download PDF"}</button>}
    </div>
    {downloadError && <p role="alert">{downloadError}</p>}
    {error ? <p role="alert">{error} <button type="button" className="route-text-button" onClick={() => setRetry((value) => value + 1)}>{sq ? "Riprovo" : "Retry"}</button></p>
      : image ? <div className="reader-viewport" tabIndex={0} aria-label={sq ? "Faqja e dokumentit; lëviz për të lexuar" : "Document page; scroll to read"}><img src={image} style={{ width: `${zoom * 100}%`, maxWidth: `${zoom * 800}px` }} alt={(sq ? "Faqja " : "Page ") + page + ", " + doc.title} /></div>
        : <p role="status">{sq ? "Duke ngarkuar faqen…" : "Loading page…"}</p>}
  </section>;
}

function Book({ doc }) {
  const sq = useLanguage().lang === "sq";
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

export default function Library() {
  const sq = useLanguage().lang === "sq";
  const catalogue = useCatalogue("/public/library");
  const { id } = useParams();
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState({ subject: "", discipline: "", level: "" });
  const rows = catalogue.rows || [];
  const doc = id && rows.find((row) => String(row.id) === id);
  if (doc) return <main className="library-page"><Book doc={doc} /></main>;

  const found = rows.filter((row) => Object.entries(filters).every(([key, value]) => !value || row[key] === value)
    && textKey([row.title, row.author, row.subject, row.discipline, row.level].join(" ")).includes(textKey(query.trim())));
  const names = sq ? { subject: "Lënda", discipline: "Tema", level: "Niveli" } : { subject: "Subject", discipline: "Topic", level: "Level" };
  return <main className="library-page">
    <SitePageIntro contentKey="page_library" title={sq ? "Biblioteka" : "Library"} subtitle={sq ? "Libra, revista dhe materiale trajnimi. Zgjidh një libër nga rafti." : "Books, magazines and training material. Pick a book from the shelf."} />
    {!catalogue.rows ? <div className="route-wrap route-body"><CatalogueState state={catalogue} /></div> : <>
      {id && <p className="route-wrap library-missing" role="status">{sq ? "Dokumenti nuk u gjet." : "Document not found."}</p>}
      {!rows.length ? <>
        <div className="bookshelf bookshelf--empty" aria-hidden="true"><div className="route-wrap"><div className="bookshelf__board" /></div></div>
        <section className="route-wrap shelf-choice">
          <h2>{sq ? "Rafti është ende bosh" : "The shelf is still empty"}</h2>
          <p>{sq ? "Librat e parë do të shfaqen këtu sapo të shtohen. Deri atëherë mund të ushtrohesh me problemet." : "The first books will appear here as soon as they are added. Until then you can practise with the problems."}</p>
          <Link className="route-button" to="/feed">{sq ? "Hap problemet" : "Open the problems"}</Link>
        </section>
      </> : <>
        <div className="route-wrap library-tools">
          <label className="route-field library-search">{sq ? "Kërko në bibliotekë" : "Search the library"}
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={sq ? "Titulli, autori ose tema" : "Title, author or topic"} /></label>
          {Object.entries(names).map(([key, label]) => <label className="route-field" key={key}>{label}
            <select value={filters[key]} onChange={(event) => setFilters({ ...filters, [key]: event.target.value })}>
              <option value="">{sq ? "Të gjitha" : "All"}</option>
              {[...new Set(rows.map((row) => row[key]).filter(Boolean))].sort().map((value) => <option key={value}>{value}</option>)}
            </select></label>)}
        </div>
        {found.length ? <Shelf books={found} sq={sq} /> : <p className="route-wrap shelf-choice" role="status">{sq ? "Nuk u gjet asnjë dokument." : "No documents found."}</p>}
      </>}
    </>}
  </main>;
}
