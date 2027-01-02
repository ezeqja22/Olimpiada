import {useLanguage} from "./context/LanguageContext";
import React, { useEffect, useRef, useState } from "react";
import axios from "axios";
import MathRenderer from "./MathRenderer";
import { FileList } from "./components/CourseFiles";
import { groupItems } from "./courseFiles";
import "./Learning.css";
import SectionIntro from "./components/SectionIntro";
import { subjectLabel } from "./navigation";
import { dateTime, shortDate, utcMillis } from "./dates";
import { tokenClaims } from "./session";
const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000",
  hdr = () => ({ Authorization: "Bearer " + localStorage.getItem("token") });
// The server still accepts a test for a short time after the timer, for slow connections.
const HAND_IN_WINDOW = 25;
// Unsent answers stay in this browser, separately for each account.
const draftKey = (itemId) =>
  `olimpiada_answer_${tokenClaims(localStorage.getItem("token") || "").user_id || "guest"}_${itemId}`;
const saveDraft = (itemId, text) => {
  try {
    if (text) localStorage.setItem(draftKey(itemId), text);
    else localStorage.removeItem(draftKey(itemId));
  } catch {
    // Storage may be full or blocked; the answer is still on the page.
  }
};
export default function CourseHub({ classroomId = null, lessonId = null, initialKind = null }) {
  const {lang}=useLanguage();
  const t=(sq,en)=>lang==="en"?en:sq;
  const kindLabel=k=>lang==="en"?k:({material:"materialin",homework:"detyrën",test:"testin"}[k]||k);
  const kindName=k=>({material:t("Material","Material"),homework:t("Detyrë","Homework"),test:t("Test","Test")}[k]||k);
  const [items, setItems] = useState([]),
    [status, setStatus] = useState("loading"),
    [retry, setRetry] = useState(0),
    [query, setQuery] = useState(""),
    [subject, setSubject] = useState(""),
    [kind, setKind] = useState(["material", "homework", "test"].includes(initialKind) ? initialKind : "");
  const [notice, setNotice] = useState(""),
    [active, setActive] = useState(null),
    [attempt, setAttempt] = useState(null),
    [documentFile, setDocumentFile] = useState(null),
    [answer, setAnswer] = useState(""),
    [busy, setBusy] = useState(false),
    [now, setNow] = useState(Date.now()),
    [clockOffset, setClockOffset] = useState(0);
  useEffect(() => {
    let live = true;
    setStatus("loading");
    axios
      .get(API + "/core/courses/items", { headers: hdr(), params: { ...(classroomId ? {classroom_id: classroomId} : {}), ...(lessonId ? {lesson_id: lessonId} : {}) } })
      .then((r) => {
        if (live) {
          setItems(r.data);
          setStatus("ready");
        }
      })
      .catch(() => {
        if (live) setStatus("error");
      });
    return () => {
      live = false;
    };
  }, [retry,classroomId,lessonId]);
  useEffect(() => {
    if (!active || !attempt || attempt.submitted || active.my_attempt?.submitted_at) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active, attempt]);
  useEffect(() => {
    const before = (e) => {
      if (answer || documentFile) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [answer, documentFile]);
  const leave = () =>
    (!answer && !documentFile) || window.confirm(t("Të largohesh pa dorëzuar përgjigjen?","Leave this answer without submitting?"));
  const open = (item) => {
    if (!leave()) return;
    setActive(item);
    setKind(item.kind);
    setAttempt(null);
    setDocumentFile(null);
    setAnswer(item.kind !== "test" || item.my_attempt?.submitted_at ? "" : localStorage.getItem(draftKey(item.id)) || "");
    setNotice("");
  };
  const start = async () => {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      const r = await axios.post(
        API + "/core/courses/items/" + active.id + "/start",
        {},
        { headers: hdr() },
      );
      const receivedAt = Date.now();
      setClockOffset(utcMillis(r.data.server_now) - receivedAt);
      setNow(receivedAt);
      setAttempt(r.data);
      setActive({ ...active, body: r.data.body, files: r.data.files });
    } catch (e) {
      setNotice(
        e.response?.data?.detail || t("Testi nuk filloi. Provo përsëri.","Could not start the test. Try again."),
      );
    } finally {
      setBusy(false);
    }
  };
  const submit = async (e) => {
    e?.preventDefault();
    const homework = active.kind === "homework";
    if (busy || (homework && !documentFile)) return;
    setBusy(true);
    setNotice("");
    try {
      const payload = homework ? new FormData() : { answers: answer };
      if (homework) payload.append("file", documentFile);
      await axios.post(
        API + "/core/courses/items/" + active.id + (homework ? "/document" : "/submit"),
        payload,
        { headers: hdr() },
      );
      setDocumentFile(null);
      saveDraft(active.id, "");
      setAnswer("");
      setActive(null);
      setNotice(
        t("Përgjigjja u dorëzua. Rezultati dhe komenti do të shfaqen pas vlerësimit.","Answer submitted. Your result and feedback will appear with this item after review."),
      );
      setRetry((x) => x + 1);
    } catch (e) {
      setNotice(
        (typeof e.response?.data?.detail === "string" && e.response.data.detail) ||
          t("Dorëzimi dështoi. Përgjigjja është ende këtu; provo përsëri.","Could not submit. Your answer is still here; please try again."),
      );
    } finally {
      setBusy(false);
    }
  };
  const secondsLeft = attempt
    ? Math.floor((utcMillis(attempt.deadline) - (now + clockOffset)) / 1000)
    : null;
  const seconds = attempt ? Math.max(0, secondsLeft) : null;
  const canHandIn = secondsLeft > -HAND_IN_WINDOW;
  const submitted = active?.my_attempt?.submitted_at || attempt?.submitted;
  const handedIn = useRef(null);
  useEffect(() => {
    // Hand in what is written when the time ends, once per test.
    if (seconds !== 0 || !canHandIn || submitted || !answer.trim() || handedIn.current === active?.id) return;
    handedIn.current = active.id;
    submit();
  });
  const visible = items.filter(
    (i) =>
      (!classroomId || Number(i.classroom_id) === Number(classroomId)) &&
      (!lessonId || Number(i.lesson_id) === Number(lessonId)) &&
      (!subject || i.subject === subject) &&
      [i.title, i.topic, i.subject, subjectLabel(i.subject, lang)].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
  );
  const waiting = items.filter((i) => i.my_attempt && !i.my_attempt.submitted_at).length;
  const state = (item) => {
    if (!item.my_attempt) return null;
    if (item.my_attempt.graded_at) return `${item.my_attempt.score}/100`;
    return item.my_attempt.submitted_at ? t("Pret vlerësimin", "Awaiting review") : t("Në vazhdim", "In progress");
  };
  const names = { material: t("Materiale", "Materials"), homework: t("Detyra", "Homework"), test: t("Teste", "Tests") };
  const counts = Object.fromEntries(Object.keys(names).map((k) => [k, visible.filter((i) => i.kind === k).length]));
  const shown = kind || Object.keys(names).find((k) => counts[k]) || "material";
  const groups = groupItems(visible.filter((i) => i.kind === shown), (s) => subjectLabel(s, lang));
  // A short list stays open; a long one opens topic by topic, unless the student is searching.
  const allOpen = counts[shown] <= 12 || !!query.trim();
  const rowList = (rows) => <ul className="route-rows course-list">{rows.map(item=><li key={item.id}>
    <div><h4 id={"course-item-"+item.id}>{item.title}</h4><p className="route-note">{[shortDate(utcMillis(item.published_at),lang),item.duration_minutes&&`${item.duration_minutes} min`,item.due_at&&t("afati ","due ")+dateTime(utcMillis(item.due_at),lang),item.files?.length>0&&(item.files.length===1?t("1 skedar","1 file"):`${item.files.length} ${t("skedarë","files")}`)].filter(Boolean).join(", ")}</p></div>
    {state(item)&&<strong>{state(item)}</strong>}
    <button className="route-button route-button--line" aria-describedby={"course-item-"+item.id} onClick={()=>open(item)}>{t("Hap","View")} {kindLabel(item.kind)}</button>
  </li>)}</ul>;
  if (!active) return <section>
    <SectionIntro contentKey="page_courses" title={t("Materiale, detyra dhe teste","Materials, homework and tests")} subtitle={t("Zgjidh lëndën, lexo materialet dhe shiko përparimin.","Choose a subject, read materials and review your progress.")}/>
    {notice&&<p className="route-message" role="status">{notice}</p>}
    {waiting>0&&<p className="route-message">{t(`Ke ${waiting} detyra ose teste të nisura e të padorëzuara.`,`You have ${waiting} started and not handed in.`)}</p>}
    {status==='loading'&&<p role="status">{t("Duke ngarkuar materialet…","Loading materials…")}</p>}
    {status==='error'&&<p role="alert">{t("Materialet nuk u ngarkuan.","Materials could not load.")} <button className="route-text-button" onClick={()=>setRetry(x=>x+1)}>{t("Riprovo","Retry")}</button></p>}
    {items.length>0&&<>
    <div className="route-tabs course-kinds" role="group" aria-label={t("Lloji","Type")}>{Object.entries(names).map(([k,name])=><button type="button" key={k} aria-pressed={shown===k} onClick={()=>setKind(k)}>{name} <span>{counts[k]}</span></button>)}</div>
    <div className="course-filter"><label className="route-field">{t("Kërko","Search")}<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("Titulli, tema ose lënda","Title, topic or subject")}/></label><label className="route-field">{t("Lënda","Subject")}<select value={subject} onChange={e=>setSubject(e.target.value)}><option value="">{t("Të gjitha lëndët","All subjects")}</option>{[...new Set(items.map(i=>i.subject))].map(s=><option key={s} value={s}>{subjectLabel(s,lang)}</option>)}</select></label></div>
    {groups.map((group,place)=><section className="course-subject" key={shown+group.subject} aria-label={subjectLabel(group.subject,lang)}>
      <h3>{subjectLabel(group.subject,lang)} <span>{group.count}</span></h3>
      {group.topics.length===1&&!group.topics[0].topic?rowList(group.topics[0].items):group.topics.map(({topic,items:rows},index)=><details className="course-topic" key={topic+allOpen} open={allOpen||(place===0&&index===0)||undefined}>
        <summary><strong>{topic||t("Të përgjithshme","General")}</strong> <span>{rows.length}</span></summary>
        {rowList(rows)}</details>)}
    </section>)}
    {!groups.length&&<p>{query||subject?t("Asgjë nuk përputhet me kërkimin këtu.","Nothing here matches this search."):t("Ende nuk ka asgjë këtu.","Nothing here yet.")}</p>}
    </>}
    {status==='ready'&&!items.length&&<p>{t("Ende nuk ka materiale. Ato shfaqen këtu sapo mësuesi t’i publikojë.","No materials yet. They appear here as soon as a teacher publishes them.")}</p>}
  </section>;
  return <section className="course-reader">
          <button type="button" disabled={busy} className="route-back" onClick={() => { if (leave()) { setActive(null); setDocumentFile(null); setAnswer(""); } }}>{t("Kthehu te materialet","Back to materials")}</button>
          <h2>{active.title}</h2>
          <p className="route-note">{[kindName(active.kind),subjectLabel(active.subject,lang),active.topic,active.due_at&&t("afati ","due ")+dateTime(utcMillis(active.due_at),lang)].filter(Boolean).join(", ")}</p>
          {notice&&<p className="route-message" role="status">{notice}</p>}
          {active.instructions && <p>{active.instructions}</p>}
          {active.kind === "test" && !attempt && !submitted ? (
            <>
              <p>
                {t("Kohëzgjatja:","Duration:")} {active.duration_minutes} {t("minuta. Nisja aktivizon kohëmatësin e serverit. Largimi nga faqja nuk e ndalon.","minutes. Starting begins a server-controlled timer. Leaving this page does not pause it.")}
              </p>
              <button className="route-button" disabled={busy} onClick={start}>
                {busy
                  ? t("Duke filluar…","Starting…")
                  : active.my_attempt
                    ? t("Vazhdo testin","Resume test")
                    : t("Fillo testin me kohëmatës","Start timed test")}
              </button>
            </>
          ) : (
            <>
              <FileList files={active.files} />
              {active.body && <div className="course-reading-body" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}><MathRenderer text={active.body} /></div>}
            </>
          )}
          {attempt && !submitted && (
            <p role="timer">
              {t("Koha e mbetur:","Time remaining:")} <strong>{Math.floor(seconds / 60)}:
              {String(seconds % 60).padStart(2, "0")}</strong>
            </p>
          )}
          {submitted ? (
            <div className="route-message">
              <strong>{t("Dorëzuar","Submitted")}</strong>
              <FileList files={active.my_attempt?.files} />
              {active.my_attempt?.graded_at ? (
                <p>
                  {t("Pikët:","Score:")} {active.my_attempt.score}/100. {active.my_attempt.feedback}
                </p>
              ) : (
                <p>{t("Në pritje të vlerësimit.","Awaiting review.")}</p>
              )}
            </div>
          ) : (
            active.kind !== "material" &&
            (active.kind !== "test" || attempt) && (
              <form className="route-form" onSubmit={submit}>
                {active.kind === "homework" ? (
                  <label className="route-field">
                    {t("Dokumenti yt","Your document")} (PDF, DOCX · 25 MB max)
                    <input type="file" required disabled={busy} accept=".pdf,.docx"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file && (!/\.(pdf|docx)$/i.test(file.name) || !file.size || file.size > 25 * 1024 * 1024)) {
                          e.target.value = "";
                          setDocumentFile(null);
                          setNotice(t("Zgjidh një dokument PDF ose DOCX deri në 25 MB.","Choose a PDF or DOCX up to 25 MB."));
                          return;
                        }
                        setDocumentFile(file || null);
                        setNotice("");
                      }} />
                  </label>
                ) : (
                <label className="route-field">
                  {t("Përgjigjja jote","Your answer")}
                  <textarea
                    rows={8}
                    required
                    value={answer}
                    onChange={(e) => {
                      setAnswer(e.target.value);
                      saveDraft(active.id, e.target.value);
                    }}
                  />
                </label>)}
                <button
                  className="route-button course-submit"
                  disabled={busy || (active.kind === "homework" && !documentFile) || (active.kind === "test" && !canHandIn)}
                >
                  {busy
                    ? t("Duke dorëzuar…","Submitting…")
                    : active.kind === "test" && !canHandIn
                      ? t("Koha mbaroi","Time expired")
                      : active.kind === "homework" ? t("Dorëzo dokumentin","Submit document") : t("Dorëzo përgjigjen","Submit answer")}
                </button>
              </form>
            )
          )}
  </section>;
}
