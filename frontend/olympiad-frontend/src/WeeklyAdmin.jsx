import React, {useCallback, useEffect, useMemo, useRef, useState} from "react";
import axios from "axios";
import {PublishingHeader} from "./components/PublishingWorkspace";
import {subjectLabel} from "./navigation";
import {shortDate, monthYear} from "./dates";
import {useLanguage} from "./context/LanguageContext";
import MathRenderer from "./MathRenderer";
import {SubmittedFiles, WeeklyFigures, WeeklyPictures} from "./WeeklyFiles";
import WeeklyImport, {importError} from "./WeeklyImport";
import {addWeek, calendarDate, chronologicalWeeks, earliestMonday, firstFreeMonday, isMonday, occupiedChain, statusLabel} from "./weeklyCalendar";
import "./WeeklyWorkspace.css";

const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";
const root = API + "/core/weekly/admin";
const hdr = () => ({Authorization: "Bearer " + localStorage.getItem("token")});
const adminError = (error, sq) => error?.response?.data?.detail
  ? importError(error, sq)
  : (sq ? "Veprimi nuk u krye. Provo përsëri." : "The action failed. Please retry.");
const subjects = ["Mathematics", "Physics", "Chemistry", "Biology", "Computer Science", "Other"];
const levels = ["E lehtë", "Mesatare", "E vështirë", "Shumë e vështirë"];

function WeekPlanner({rows, initialWeek, onScheduled, onCancel, queueReady, sq}) {
  const t = (a, b) => sq ? a : b;
  const lang = sq ? "sq" : "en";
  const [mode, setMode] = useState("new");
  const [week, setWeek] = useState(initialWeek || firstFreeMonday(rows));
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("Mathematics");
  const [level, setLevel] = useState("Mesatare");
  const [statement, setStatement] = useState("");
  const [solution, setSolution] = useState("");
  const [query, setQuery] = useState("");
  const [problem, setProblem] = useState("");
  const [options, setOptions] = useState([]);
  const [searchError, setSearchError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const earliest = earliestMonday();
  const chain = occupiedChain(rows, week);
  const validDate = isMonday(week) && week >= earliest;
  const blocked = chain.some((row) => row.status !== "scheduled");
  const dateLabel = (day) => shortDate(calendarDate(day), lang);

  useEffect(() => {
    let active = true;
    setSearchError("");
    setOptions([]);
    if (mode !== "existing" || query.trim().length < 2) return;
    const timer = setTimeout(() => axios.get(API + "/auth/problems/search", {
      params: {q: query, limit: 20}, headers: hdr(),
    }).then(({data}) => {if (active) setOptions(data.problems || []);})
      .catch(() => {if (active) setSearchError(t("Kërkimi dështoi. Provo përsëri.", "Search failed. Please retry."));}), 250);
    return () => {active = false; clearTimeout(timer);};
  }, [mode, query, sq]);

  const schedule = async (event) => {
    event.preventDefault();
    if (busy || !queueReady || !validDate || blocked) return;
    if (!solution.trim() || (mode === "new" && (!title.trim() || !statement.trim()))) {
      setError(t("Plotëso të gjitha fushat e problemës dhe zgjidhjen.", "Complete the problem fields and solution."));
      return;
    }
    if (mode === "existing" && !problem) return;
    setBusy(true);
    setError("");
    try {
      const body = mode === "new" ? {
        week, title: title.trim(), subject, level, statement: statement.trim(), solution: solution.trim(),
        expected_shift_count: chain.length,
      } : {
        week_date: week, problem_id: Number(problem), official_solution: solution.trim(),
        insert: true, expected_shift_count: chain.length,
      };
      const {data} = await axios.post(root + (mode === "new" ? "/insert" : "/schedule"), body, {headers: hdr()});
      await onScheduled(data);
    } catch (failure) {
      setError(adminError(failure, sq));
    } finally {
      setBusy(false);
    }
  };

  return <section className="publishing-section weekly-admin-planner" aria-label={t("Shto problemë", "Add problem")}>
    <header className="weekly-admin-section-heading">
      <div><h2>{t("Shto problemë të javës", "Add a weekly problem")}</h2>
        <p className="route-note">{t("Çdo javë hapet të hënën në 08:00 dhe mbyllet të dielën në 20:00, sipas orës së Tiranës.", "Each week opens Monday at 08:00 and closes Sunday at 20:00, Tirana time.")}</p></div>
      <button type="button" className="route-text-button" disabled={busy} onClick={onCancel}>{t("Mbyll", "Close")}</button>
    </header>
    <div className="weekly-admin-tabs" aria-label={t("Lloji i problemës", "Problem type")}>
      <button type="button" className="route-button route-button--line" aria-pressed={mode === "new"} disabled={busy} onClick={() => setMode("new")}>{t("Problemë e re", "New problem")}</button>
      <button type="button" className="route-button route-button--line" aria-pressed={mode === "existing"} disabled={busy} onClick={() => setMode("existing")}>{t("Nga problemat ekzistuese", "From existing problems")}</button>
    </div>
    <form className="publishing-form" onSubmit={schedule}>
      <div className="weekly-admin-date-line">
        <label>{t("Data e publikimit (e hënë)", "Publication date (Monday)")}
          <input type="date" required min={earliest} step="7" value={week} onChange={(e) => setWeek(e.target.value)} disabled={busy}/>
        </label>
        <button type="button" className="route-button route-button--line" disabled={busy || !queueReady}
          onClick={() => setWeek(firstFreeMonday(rows))}>{t("E hëna e parë e lirë", "First free Monday")}</button>
      </div>
      {!validDate && <p role="alert" className="route-note">{t("Zgjidh një të hënë të ardhshme.", "Choose a future Monday.")}</p>}
      {validDate && blocked && <p role="alert" className="route-note">{t("Kjo javë nuk mund të zhvendoset.", "This week cannot be moved.")}</p>}
      {validDate && !blocked && chain.length > 0 && <div className="weekly-admin-shift" role="status">
        <strong>{t("Data është e zënë", "This date is occupied")}</strong>
        <p>{t(
          `Problema e re vendoset më ${dateLabel(week)}. ${chain.length} problemat e planifikuara nga kjo datë shtyhen me nga 7 ditë, pa ndryshuar rendin. Data e fundit bëhet ${dateLabel(addWeek(chain[chain.length - 1].week_date))}.`,
          `The new problem takes ${dateLabel(week)}. The ${chain.length} consecutive scheduled problems move forward by seven days, in the same order. The last moves to ${dateLabel(addWeek(chain[chain.length - 1].week_date))}.`
        )}</p>
      </div>}
      {validDate && chain.length === 0 && <p className="route-note">{t("Data është e lirë. Problema e re do të fshihet deri në hapjen e javës.", "The date is free. The new problem stays hidden until its week opens.")}</p>}
      {mode === "new" ? <>
        <label>{t("Titulli", "Title")}<input required maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} disabled={busy}/></label>
        <div className="weekly-admin-form-pair">
          <label>{t("Lënda", "Subject")}<select value={subject} onChange={(e) => setSubject(e.target.value)} disabled={busy}>{subjects.map((item) => <option key={item} value={item}>{subjectLabel(item, lang)}</option>)}</select></label>
          <label>{t("Niveli", "Difficulty")}<select value={level} onChange={(e) => setLevel(e.target.value)} disabled={busy}>{levels.map((item, i) => <option key={item} value={item}>{sq ? item : ["Easy", "Intermediate", "Hard", "Very hard"][i]}</option>)}</select></label>
        </div>
        <label>{t("Teksti i problemës", "Problem statement")}<textarea required rows={5} maxLength={50000} value={statement} onChange={(e) => setStatement(e.target.value)} disabled={busy} placeholder={t("Shkruaj tekstin dhe formulat me $...$.", "Enter text and formulas using $...$.")}/></label>
      </> : <>
        <label>{t("Kërko problemat", "Search problems")}<input value={query} onChange={(e) => {setQuery(e.target.value); setProblem("");}} disabled={busy} placeholder={t("Të paktën dy shkronja", "At least two characters")}/></label>
        {searchError && <p role="alert">{searchError}</p>}
        <label>{t("Problema", "Problem")}<select required value={problem} onChange={(e) => setProblem(e.target.value)} disabled={busy}>
          <option value="">{t("Zgjidh një problemë", "Choose a problem")}</option>{options.map((p) => <option key={p.id} value={p.id}>{p.title}, {subjectLabel(p.subject, lang)}</option>)}
        </select></label>
      </>}
      <label>{t("Zgjidhja zyrtare (private deri në publikimin e rezultateve)", "Official solution (private until results are published)")}
        <textarea required rows={7} maxLength={60000} value={solution} onChange={(e) => setSolution(e.target.value)} disabled={busy}/>
      </label>
      <button type="button" className="route-button route-button--line" aria-expanded={preview} onClick={() => setPreview(!preview)}>{preview ? t("Fshih parapamjen", "Hide preview") : t("Parapamje LaTeX", "LaTeX preview")}</button>
      {preview && <div className="weekly-admin-preview">
        {mode === "new" && <><h3><MathRenderer text={title}/></h3><div className="weekly-admin-math"><MathRenderer text={statement}/></div></>}
        <h3>{t("Zgjidhja", "Solution")}</h3><div className="weekly-admin-math"><MathRenderer text={solution}/></div>
      </div>}
      {error && <p role="alert" className="publishing-notice">{error}</p>}
      <button className="route-button" type="submit" disabled={busy || !queueReady || !validDate || blocked}>
        {busy ? t("Duke programuar…", "Scheduling…") : chain.length ? t("Shto dhe zhvendos javët", "Insert and move weeks") : t("Programo problemën", "Schedule problem")}
      </button>
    </form>
  </section>;
}

function CalendarList({rows, selected, onSelect, onReload, loading, error, sq}) {
  const lang = sq ? "sq" : "en";
  const t = (a, b) => sq ? a : b;
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const matching = rows.filter((row) => (status === "all" || row.status === status) &&
    (!search.trim() || [row.problem_title, row.week_date, row.level, row.subject].join(" ").toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())));
  const sections = [];
  for (const row of matching) {
    const month = String(row.week_date || "").slice(0, 7);
    if (sections.at(-1)?.month !== month) sections.push({month, rows: []});
    sections.at(-1).rows.push(row);
  }
  return <section className="publishing-section weekly-admin-calendar" aria-label={t("Kalendari i problemave", "Problem calendar")}>
    <header className="weekly-admin-section-heading">
      <div><h2>{t("Kalendari i problemave", "Problem calendar")}</h2>
        <p className="route-note">{rows.length} {t("javë", "weeks")} · {rows.filter((r) => r.status === "scheduled").length} {t("të planifikuara", "scheduled")}</p></div>
      <button className="route-button route-button--line" onClick={onReload} disabled={loading}>{t("Ringarko", "Refresh")}</button>
    </header>
    <div className="weekly-admin-filters">
      <label>{t("Kërko", "Search")}<input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("Titulli ose data", "Title or date")}/></label>
      <label>{t("Gjendja", "Status")}<select value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="all">{t("Të gjitha", "All")}</option>
        {["scheduled","open","closed","published"].map((state) => <option key={state} value={state}>{statusLabel(state, sq)}</option>)}
      </select></label>
    </div>
    {loading && <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>}
    {error && <p role="alert">{error}</p>}
    {!loading && !error && !matching.length && <p className="route-note">{t("Nuk ka problema për këtë përzgjedhje.", "No problems match this selection.")}</p>}
    <div className="weekly-admin-list">
      {sections.map(({month, rows: list}) => <div key={month} className="weekly-admin-month">
        <h3>{Number.isNaN(Date.parse(calendarDate(month + "-01"))) ? t("Pa datë", "Undated") : monthYear(new Date(calendarDate(month + "-01")), lang)}</h3>
        {list.map((row) => <button key={row.id} className="weekly-admin-row" type="button" aria-pressed={selected === row.id} onClick={() => onSelect(row.id)}>
          <time dateTime={row.week_date}>{shortDate(calendarDate(row.week_date), lang) || t("Pa datë", "Undated")}</time>
          <span className="weekly-admin-row-title"><strong><MathRenderer text={row.problem_title || t("Problema ", "Problem ") + row.problem_id}/></strong>
            <small>{[row.subject && subjectLabel(row.subject, lang), row.level].filter(Boolean).join(" · ")}</small></span>
          <span className="weekly-admin-status">{statusLabel(row.status, sq)}<span aria-hidden="true"> ›</span></span>
        </button>)}
      </div>)}
    </div>
  </section>;
}

export default function WeeklyAdmin() {
  const sq = useLanguage().lang === "sq", lang = sq ? "sq" : "en";
  const t = (a,b) => sq ? a : b;
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true), [queueError, setQueueError] = useState("");
  const [selected, setSelected] = useState(null), [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false), [detailError, setDetailError] = useState("");
  const [submissions, setSubmissions] = useState([]), [submissionsLoading, setSubmissionsLoading] = useState(false);
  const [submissionsReady,setSubmissionsReady] = useState(false), [submissionsError,setSubmissionsError] = useState("");
  const [notice, setNotice] = useState(""), [grades,setGrades] = useState({});
  const [savingReview,setSavingReview] = useState(null), [publishing,setPublishing] = useState(false);
  const [removing,setRemoving] = useState(null), [planner,setPlanner] = useState(null), [importOpen,setImportOpen] = useState(false);
  const selectedRef = useRef(null), queueVersion = useRef(0), detailVersion = useRef(0), submissionVersion = useRef(0);
  const panel = useRef(null), plannerRef = useRef(null);
  const ordered = useMemo(() => chronologicalWeeks(rows), [rows]);
  const chosen = ordered.find((r) => r.id === selected);
  const queueReady = !loading && !queueError;

  const clearSelection = () => {
    selectedRef.current = null;
    detailVersion.current++;
    submissionVersion.current++;
    setSelected(null);
    setDetail(null);
    setSubmissions([]);
  };

  const reload = useCallback(async () => {
    const version = ++queueVersion.current;
    setLoading(true);
    setQueueError("");
    try {
      const {data} = await axios.get(root + "/queue", {params: {compact: true}, headers: hdr()});
      if (version !== queueVersion.current) return;
      setRows(data);
      if (selectedRef.current !== null && !data.some((row) => row.id === selectedRef.current)) clearSelection();
    } catch {
      if (version === queueVersion.current) setQueueError(sq ? "Sfidat nuk u ngarkuan. Provo përsëri." : "Could not load the calendar. Please retry.");
    } finally {
      if (version === queueVersion.current) setLoading(false);
    }
  }, [sq]);

  useEffect(() => {reload();}, [reload]);
  useEffect(() => () => {
    queueVersion.current++; detailVersion.current++; submissionVersion.current++; selectedRef.current = null;
  }, []);

  const fetchDetail = async (id) => {
    if (selectedRef.current !== id) return;
    const version = ++detailVersion.current;
    setDetailLoading(true);
    setDetailError("");
    try {
      const {data} = await axios.get(root + "/" + id + "/detail", {headers: hdr()});
      if (version === detailVersion.current && selectedRef.current === id) setDetail(data);
    } catch {
      if (version === detailVersion.current && selectedRef.current === id) setDetailError(t("Problema nuk u ngarkua. Provo përsëri.", "Could not load the problem. Please retry."));
    } finally {
      if (version === detailVersion.current && selectedRef.current === id) setDetailLoading(false);
    }
  };

  const fetchSubmissions = async (id) => {
    if (selectedRef.current !== id) return;
    const version = ++submissionVersion.current;
    setSubmissionsLoading(true);
    setSubmissionsError("");
    setSubmissionsReady(false);
    try {
      const {data} = await axios.get(root + "/" + id + "/submissions", {headers: hdr()});
      if (version === submissionVersion.current && selectedRef.current === id) {
        setSubmissions(data);
        setGrades({});
        setSubmissionsReady(true);
      }
    } catch {
      if (version === submissionVersion.current && selectedRef.current === id) setSubmissionsError(t("Nuk u lexuan zgjidhjet. Provo përsëri.", "Could not load submissions. Please retry."));
    } finally {
      if (version === submissionVersion.current && selectedRef.current === id) setSubmissionsLoading(false);
    }
  };

  const open = (id) => {
    selectedRef.current = id;
    setSelected(id);
    setDetail(null);
    setSubmissions([]);
    setGrades({});
    return Promise.all([fetchDetail(id), fetchSubmissions(id)]);
  };

  useEffect(() => {
    if (selected !== null && window.matchMedia?.("(max-width: 1050px)")?.matches) panel.current?.scrollIntoView?.({behavior: "smooth", block: "start"});
  }, [selected]);
  useEffect(() => {if (planner) plannerRef.current?.scrollIntoView?.({behavior: "smooth", block: "nearest"});}, [planner]);

  const startPlanner = (date = "") => {setImportOpen(false); setPlanner({date});};
  const onScheduled = async (data) => {
    setPlanner(null);
    await reload();
    if (data.id) await open(data.id);
    const count = data.shifted?.length || 0;
    setNotice(count ? t(`Problema u programua; ${count} javë u zhvendosën pa ndryshuar rendin.`, `Problem scheduled; ${count} weeks moved in the same order.`) : t("Problema u programua me sukses.", "Problem scheduled."));
  };

  const decide = async (submission, approve) => {
    if (savingReview !== null) return;
    const value = grades[submission.id] ?? submission.score ?? "";
    if (approve && value === "") {
      setNotice(t("Zgjidh pikët nga 0 deri në 10.", "Choose a score from 0 to 10."));
      return;
    }
    const id = selectedRef.current;
    setSavingReview(submission.id);
    try {
      await axios.post(root + "/submissions/" + submission.id + "/review",
        {approve, score: approve ? Number(value) : null, note: submission.review_note || ""}, {headers: hdr()});
      if (selectedRef.current === id) await fetchSubmissions(id);
    } catch (failure) {setNotice(adminError(failure, sq));}
    finally {setSavingReview(null);}
  };

  const remove = async (id) => {
    if (!window.confirm(t("Ta heqim këtë javë nga plani? Problema e ngarkuar vetëm për këtë javë fshihet bashkë me të.", "Remove this week? A problem created solely for this week is also deleted."))) return;
    setRemoving(id);
    try {
      await axios.delete(root + "/" + id, {headers: hdr()});
      if (selectedRef.current === id) clearSelection();
      await reload();
      setNotice(t("Java u hoq nga plani.", "The week was removed from the plan."));
    } catch (failure) {setNotice(adminError(failure, sq));}
    finally {setRemoving(null);}
  };

  const publish = async () => {
    const id = selectedRef.current;
    setPublishing(true);
    try {
      await axios.post(root + "/" + id + "/publish", {}, {headers: hdr()});
      await reload();
      if (selectedRef.current === id) await fetchDetail(id);
      setNotice(t("Rezultatet u publikuan.", "Results published."));
    } catch (failure) {setNotice(adminError(failure, sq));}
    finally {setPublishing(false);}
  };

  const canReview = chosen && chosen.status !== "published";
  const canPublish = chosen?.status === "closed" && submissionsReady && !submissionsLoading &&
    !submissions.some((s) => s.status === "pending" || (s.status === "approved" && s.score == null));

  return <div className="publishing-workspace weekly-admin">
    <PublishingHeader title={t("Problema e javës", "Weekly challenge")}
      description={t("Programo sfidat, shqyrto zgjidhjet dhe publiko rezultatet pas vlerësimit.", "Schedule challenges, review submissions and publish results after grading.")}
      to="/weekly" linkLabel={t("Shiko sfidën publike", "View public challenge")}/>
    <div className="publishing-actions weekly-admin-actions">
      <button className="route-button" disabled={!queueReady} onClick={() => planner ? setPlanner(null) : startPlanner()} aria-expanded={!!planner}>{t("Shto problemë", "Add problem")}</button>
      <button className="route-button route-button--line" onClick={() => {setPlanner(null); setImportOpen(!importOpen);}} aria-expanded={importOpen}>{t("Importo JSON", "Import JSON")}</button>
    </div>
    {notice && <p className="publishing-notice" role="status">{notice}</p>}
    <div ref={plannerRef}>
      {planner && <WeekPlanner key={planner.date || "new"} rows={ordered} initialWeek={planner.date} sq={sq}
        queueReady={queueReady} onCancel={() => setPlanner(null)} onScheduled={onScheduled}/>}
      {importOpen && <WeeklyImport sq={sq} onScheduled={reload}/>}
    </div>
    <div className="weekly-admin-grid">
      <CalendarList rows={ordered} selected={selected} onSelect={open} onReload={reload} loading={loading} error={queueError} sq={sq}/>
      <section className="publishing-section weekly-admin-detail" ref={panel} aria-label={t("Detajet e problemës", "Problem details")} aria-busy={detailLoading}>
        {!chosen ? <div className="weekly-admin-empty"><h2>{t("Detajet e problemës", "Problem details")}</h2><p className="route-note">{t("Zgjidh një javë në kalendar për të lexuar problemën dhe zgjidhjen.", "Select a week in the calendar to read its problem and solution.")}</p></div> : <>
          <header className="weekly-admin-section-heading">
            <div><p className="route-note">{shortDate(calendarDate(chosen.week_date), lang)} · {statusLabel(chosen.status, sq)}</p>
              <h2><MathRenderer text={chosen.problem_title || t("Problema", "Problem")}/></h2>
              <p className="route-note">{[chosen.subject && subjectLabel(chosen.subject, lang), chosen.level].filter(Boolean).join(" · ")}</p></div>
            {chosen.status === "scheduled" && <button type="button" className="route-button route-button--line" disabled={!queueReady} onClick={() => startPlanner(chosen.week_date)}>{t("Shto para kësaj jave", "Insert before this week")}</button>}
          </header>
          {detailLoading && <p role="status">{t("Duke ngarkuar problemën…", "Loading problem…")}</p>}
          {detailError && <div role="alert"><p>{detailError}</p><button className="route-button route-button--line" onClick={() => fetchDetail(selected)}>{t("Riprovo", "Retry")}</button></div>}
          {detail && <>
            <div className="weekly-admin-problem-body">
              <h3>{t("Teksti i problemës", "Problem statement")}</h3>
              <div className="weekly-admin-math"><MathRenderer text={detail.problem?.description}/></div>
              <WeeklyFigures figures={detail.problem?.figures || []} sq={sq}/>
            </div>
            <div className="weekly-admin-problem-body">
              <h3>{t("Zgjidhja zyrtare", "Official solution")}</h3>
              {chosen.status !== "published" && <p className="route-note">{t("E dukshme vetëm për stafin deri në publikimin e rezultateve.", "Visible only to staff until results are published.")}</p>}
              <div className="weekly-admin-math"><MathRenderer text={detail.official_solution}/></div>
            </div>
            <WeeklyPictures key={selected} week={detail} onChange={() => fetchDetail(selected)} sq={sq}/>
          </>}
          <div className="weekly-admin-submissions">
            <header className="weekly-admin-section-heading"><h3>{t("Zgjidhjet e nxënësve", "Student answers")} {submissionsReady ? `(${submissions.length})` : ""}</h3>
              <button className="route-button route-button--line" disabled={submissionsLoading} onClick={() => fetchSubmissions(selected)}>{t("Ringarko zgjidhjet", "Reload submissions")}</button></header>
            {submissionsError && <p role="alert">{submissionsError}</p>}
            {submissionsLoading && <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>}
            {submissionsReady && !submissions.length && <p className="route-note">{t("Nuk ka ende zgjidhje.", "No submissions yet.")}</p>}
            {chosen.status === "closed" && <div><p>{t("Vlerëso të gjitha zgjidhjet përpara publikimit.", "Review all submissions before publishing results.")}</p>
              <button className="route-button" disabled={!canPublish || publishing || savingReview !== null} onClick={publish}>{t("Publiko rezultatet", "Publish results")}</button></div>}
            {submissions.map((s) => <article key={s.id}>
              <div className="publishing-actions"><strong>{s.student || t("Nxënësi ", "Student ") + s.student_id}, {statusLabel(s.status, sq)}</strong>{s.score != null && <span>{s.score}/10</span>}</div>
              {canReview && <div className="publishing-actions weekly-admin-grade">
                <label htmlFor={"score-" + s.id}>{t("Pikët", "Score")}</label>
                <select id={"score-" + s.id} disabled={savingReview !== null} value={grades[s.id] ?? s.score ?? ""} onChange={(e) => setGrades({...grades, [s.id]: e.target.value})}>
                  <option value="">{t("Zgjidh", "Choose")}</option>{Array.from({length: 11}, (_, i) => <option key={i}>{i}</option>)}
                </select>
                <button className="route-button" disabled={savingReview !== null} onClick={() => decide(s, true)}>{t("Ruaj pikët", "Save score")}</button>
                <button className="route-button route-button--line" disabled={savingReview !== null} onClick={() => decide(s, false)}>{t("Refuzo", "Reject")}</button>
              </div>}
              <div className="publishing-submission weekly-admin-math"><MathRenderer text={s.answer}/></div><SubmittedFiles files={s.files} sq={sq}/>
            </article>)}
          </div>
          {chosen.status === "scheduled" && <div className="weekly-admin-remove">
            <button type="button" className="route-text-button route-text-button--danger" disabled={removing !== null} onClick={() => remove(selected)}>{t("Hiqe javën nga plani", "Remove this week from the plan")}</button>
          </div>}
        </>}
      </section>
    </div>
  </div>;
}
