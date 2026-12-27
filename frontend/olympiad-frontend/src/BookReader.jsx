import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import axios from "axios";
import { API, authHeaders } from "./catalogue";
import { createReaderPages } from "./readerPages";

const denied = error => [401, 403].includes(error?.response?.status);
const editing = target => target instanceof Element && target.closest("input, select, textarea, [contenteditable]:not([contenteditable=false])");

function PageImage({ blob, page, doc, zoom, sq }) {
  const [url, setUrl] = useState(null);
  useLayoutEffect(() => {
    const objectUrl = URL.createObjectURL(blob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [blob]);
  return <img src={url || undefined} draggable={false}
    style={{ width: `${zoom * 100}%`, maxWidth: `${zoom * 800}px` }}
    alt={(sq ? "Faqja " : "Page ") + page + ", " + doc.title} />;
}

// Mounted only for the authenticated reader, and keyed by document and user.
// Navigation never requests the original PDF (except the existing training download).
export default function BookReader({ doc, sq }) {
  const total = Math.max(1, doc.page_count || 1);
  const [page, setPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [shown, setShown] = useState(null);
  const [error, setError] = useState(null);
  const [blocked, setBlocked] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [retry, setRetry] = useState(0);
  const [downloadError, setDownloadError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const readerRef = useRef(null);
  const viewport = useRef(null);
  const targetPage = useRef(1);
  const direction = useRef(1);
  const gesture = useRef(null);
  const [pages] = useState(() => createReaderPages((number, signal) =>
    axios.get(API + "/core/library/" + doc.id + "/pages/" + number, {
      headers: authHeaders(), responseType: "blob", signal,
    }).then(({ data }) => data)
  ));

  useEffect(() => () => pages.clear(), [pages]);

  const goTo = useCallback(value => {
    if (!Number.isSafeInteger(value)) return;
    const next = Math.max(1, Math.min(total, value));
    setPageInput(String(next));
    if (next === targetPage.current) return;
    direction.current = Math.sign(next - targetPage.current);
    targetPage.current = next;
    setError(null);
    setPage(next);
  }, [total]);

  const step = useCallback(delta => goTo(targetPage.current + delta), [goTo]);

  useEffect(() => {
    if (blocked) return undefined;
    let active = true;
    let prefetchTimer;
    pages.cancelExcept(page);

    const handleDenied = () => {
      pages.clear();
      setShown(null);
      setBlocked(true);
      setError("denied");
    };

    pages.load(page).then(blob => {
      if (!active) return;
      setShown({ page, blob });
      setError(null);
      // Only one speculative page, after the requested page arrives. Reuse its
      // in-flight request if the reader immediately turns to it; cancel on jumps.
      if (navigator.connection?.saveData || total <= 1) return;
      const candidate = page + direction.current;
      const adjacent = candidate >= 1 && candidate <= total ? candidate : page - direction.current;
      prefetchTimer = window.setTimeout(() => {
        if (!active || document.visibilityState === "hidden") return;
        pages.load(adjacent).catch(problem => {
          if (active && denied(problem)) handleDenied();
        });
      }, 250);
    }).catch(problem => {
      if (!active) return;
      if (denied(problem)) handleDenied();
      else setError(problem?.response?.status === 429 ? "rate" : "load");
    });

    return () => {
      active = false;
      window.clearTimeout(prefetchTimer);
    };
  }, [page, retry, blocked, pages, total]);

  const shownPage = shown?.page;
  useLayoutEffect(() => {
    if (!viewport.current || shownPage == null) return;
    viewport.current.scrollTop = 0;
    viewport.current.scrollLeft = 0;
  }, [shownPage]);

  useEffect(() => {
    function keydown(event) {
      if (blocked || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
          || editing(event.target) || (event.target instanceof Element && event.target !== document.body && !readerRef.current?.contains(event.target))) return;
      if (zoom > 1 && event.target instanceof Node && viewport.current?.contains(event.target)) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        // Holding a key should not create a torrent of PDF render requests.
        if (!event.repeat) step(event.key === "ArrowRight" ? 1 : -1);
      }
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [step, zoom, blocked]);

  function startSwipe(event) {
    if (zoom !== 1 || blocked || !event.isPrimary || !["touch", "pen"].includes(event.pointerType)) {
      gesture.current = null;
      return;
    }
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }

  function endSwipe(event) {
    const start = gesture.current;
    gesture.current = null;
    if (!start || start.id !== event.pointerId || zoom !== 1) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) >= 55 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
  }

  function jump(event) {
    event.preventDefault();
    if (blocked) return;
    if (/^\d+$/.test(pageInput.trim())) goTo(Number(pageInput));
    else setPageInput(String(page));
  }

  function retryPage() {
    setError(null);
    setBlocked(false);
    setRetry(value => value + 1);
  }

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

  const previousLabel = sq ? "Faqja e mëparshme" : "Previous page";
  const nextLabel = sq ? "Faqja tjetër" : "Next page";
  const loading = !error && shownPage !== page;
  const errorMessage = error === "denied"
    ? (sq ? "Nuk ke akses ose sesioni nuk është më i vlefshëm. Hyr përsëri nëse nevojitet." : "Access denied or session expired. Sign in again if needed.")
    : error === "rate"
      ? (sq ? "Prit pak përpara se të vazhdosh." : "Wait a moment before continuing.")
      : (sq ? "Faqja nuk u hap." : "The page failed to load.");

  function arrow(delta, className = "") {
    return <button type="button" className={"reader-arrow " + className}
      aria-label={delta < 0 ? previousLabel : nextLabel} title={delta < 0 ? previousLabel : nextLabel}
      disabled={blocked || (delta < 0 ? page === 1 : page >= total)} onClick={() => step(delta)}>
      <span aria-hidden="true">{delta < 0 ? "‹" : "›"}</span>
    </button>;
  }

  return <section className="reader" ref={readerRef} aria-label={sq ? "Lexuesi" : "Reader"}>
    <div className="reader-tools">
      <div className="reader-navigation">
        {arrow(-1)}
        <form className="reader-jump" onSubmit={jump}>
          <label htmlFor="reader-page-number">{sq ? "Faqja" : "Page"}</label>
          <input id="reader-page-number" inputMode="numeric" autoComplete="off" value={pageInput}
            disabled={blocked} maxLength={String(total).length}
            onFocus={event => event.target.select()} onChange={event => setPageInput(event.target.value)} />
          <span>{sq ? "nga" : "of"} {total}</span>
          <button type="submit" className="route-text-button reader-go" disabled={blocked}>{sq ? "Shko" : "Go"}</button>
        </form>
        {arrow(1)}
      </div>
      <label className="reader-zoom">{sq ? "Zmadhimi" : "Zoom"} <select value={zoom} onChange={event => setZoom(Number(event.target.value))}>
        <option value={1}>{sq ? "Sa gjerësia" : "Fit width"}</option><option value={1.5}>150%</option><option value={2}>200%</option><option value={3}>300%</option>
      </select></label>
      {doc.kind === "training" && <button type="button" className="route-button route-button--line" disabled={downloading || blocked} onClick={download}>{sq ? "Shkarko PDF" : "Download PDF"}</button>}
    </div>
    <div className="reader-progress" aria-hidden="true"><span style={{ width: `${(shownPage || 0) / total * 100}%` }} /></div>
    {downloadError && <p role="alert">{downloadError}</p>}
    {error && <p className="reader-feedback" role="alert">{errorMessage} <button type="button" className="route-text-button" onClick={retryPage}>{sq ? "Riprovo" : "Retry"}</button></p>}
    <div className="reader-stage">
      {arrow(-1, "reader-side reader-side--previous")}
      <div className={"reader-viewport" + (zoom === 1 ? " reader-viewport--fit" : "")} tabIndex={0}
        ref={viewport} onPointerDown={startSwipe} onPointerUp={endSwipe} onPointerCancel={() => { gesture.current = null; }}
        aria-busy={loading} aria-label={sq ? "Faqja e dokumentit; lëviz për të lexuar" : "Document page; scroll to read"}>
        {shown && <PageImage key={shown.page} blob={shown.blob} page={shown.page} doc={doc} zoom={zoom} sq={sq} />}
      </div>
      {arrow(1, "reader-side reader-side--next")}
      {loading && <p className="reader-loading" role="status">{sq ? "Duke hapur faqen " : "Opening page "}{page}…</p>}
    </div>
    <p className="reader-caption" aria-live="polite">
      {shownPage ? `${sq ? "Faqja" : "Page"} ${shownPage} / ${total}` : ""}
      {shownPage && zoom === 1 && total > 1 && <span className="reader-swipe-hint">{sq ? " · Rrëshqit majtas ose djathtas" : " · Swipe left or right"}</span>}
    </p>
  </section>;
}
