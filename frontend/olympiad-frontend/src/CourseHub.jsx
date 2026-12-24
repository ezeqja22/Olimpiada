import {useLanguage} from "./context/LanguageContext";
import {PublishingHeader,PublishingSection} from "./components/PublishingWorkspace";
import React, { useEffect, useRef, useState } from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import MathRenderer from "./MathRenderer";
import VisualMathEditor from "./components/VisualMathEditor";
import "./phase1.css";
import "./LearningWorkspace.css";
import SitePageIntro from "./components/SitePageIntro";
import { tokenClaims } from "./session";
const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000",
  hdr = () => ({ Authorization: "Bearer " + localStorage.getItem("token") });
const toUTC = (local) => new Date(local).toISOString().slice(0, 19);
const utcMillis = (s) =>
  Date.parse(/[zZ]|[+-]\d{2}:\d{2}$/.test(s) ? s : s + "Z");
const readUTC = (s) =>
  new Date(utcMillis(s)).toLocaleString("sq-AL", { timeZone: "Europe/Tirane" });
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
export default function CourseHub({ classroomId = null, lessonId = null, embedded = false }) {
  const {lang}=useLanguage();
  const t=(sq,en)=>lang==="en"?en:sq;
  const kindLabel=k=>lang==="en"?k:({material:"material",homework:"detyrë",test:"test"}[k]||k);
  const [items, setItems] = useState([]),
    [status, setStatus] = useState("loading"),
    [retry, setRetry] = useState(0),
    [query, setQuery] = useState(""),
    [subject, setSubject] = useState("");
  const [notice, setNotice] = useState(""),
    [active, setActive] = useState(null),
    [attempt, setAttempt] = useState(null),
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
      if (answer) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [answer]);
  const leave = () =>
    !answer || window.confirm(t("Të largohesh pa dorëzuar përgjigjen?","Leave this answer without submitting?"));
  const open = (item) => {
    if (!leave()) return;
    setActive(item);
    setAttempt(null);
    setAnswer(item.my_attempt?.submitted_at ? "" : localStorage.getItem(draftKey(item.id)) || "");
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
      setActive({ ...active, body: r.data.body });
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
    if (busy) return;
    setBusy(true);
    try {
      await axios.post(
        API + "/core/courses/items/" + active.id + "/submit",
        { answers: answer },
        { headers: hdr() },
      );
      saveDraft(active.id, "");
      setAnswer("");
      setActive(null);
      setNotice(
        t("Përgjigjja u dorëzua. Rezultati dhe komenti do të shfaqen pas vlerësimit.","Answer submitted. Your result and feedback will appear with this item after review."),
      );
      setRetry((x) => x + 1);
    } catch (e) {
      setNotice(
        e.response?.data?.detail ||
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
      (i.title + " " + i.subject).toLowerCase().includes(query.toLowerCase()),
  );
  return <main id="main-content" className="learning-workspace">
    <div className="learning-heading"><SitePageIntro contentKey="page_courses" title={t("Materiale, detyra dhe teste","Materials, homework and tests")} subtitle={t("Zgjidh lëndën, lexo materialet dhe shiko përparimin.","Choose a subject, read materials and review your progress.")}/>{!embedded&&<nav aria-label={t("Lidhjet mësimore","Learning links")}><Link to="/learning">{t("Mësimi","Learning")} ↗</Link></nav>}</div>
    <div className="learning-overview"><div><span>{t("Në dispozicion","Available")}</span><strong>{items.length}</strong><small>{t("materiale dhe aktivitete","materials & activities")}</small></div><div><span>{t("Puna jote","Your work")}</span><strong>{items.filter(i=>i.my_attempt&&!i.my_attempt.submitted_at).length}</strong><small>{t("në vazhdim","in progress")}</small></div><div><span>{t("Dorëzuar","Submitted")}</span><strong>{items.filter(i=>i.my_attempt?.submitted_at).length}</strong><small>{t("aktivitete të përfunduara","completed activities")}</small></div></div>
    {notice&&<p className="ol-status" role="status">{notice}</p>}
    <div className={'learning-layout'+(active?' learning-layout--reading':'')}>
      <section className="learning-catalog" aria-label={t("Katalogu i materialeve","Materials catalog")}>
        <div className="learning-filter"><label>{t("Kërko materiale","Search materials")}<input className="p1-input" type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("Titulli ose lënda","Title or subject")}/></label><label>{t("Lënda","Subject")}<select className="p1-select" value={subject} onChange={e=>setSubject(e.target.value)}><option value="">{t("Të gjitha lëndët","All subjects")}</option>{[...new Set(items.map(i=>i.subject))].map(s=><option key={s}>{s}</option>)}</select></label></div>
        {status==='loading'&&<p role="status">{t("Duke ngarkuar materialet…","Loading materials…")}</p>}
        {status==='error'&&<div role="alert" className="ol-status">{t("Materialet nuk u ngarkuan.","Materials could not load.")} <button onClick={()=>setRetry(x=>x+1)}>{t("Riprovo","Retry")}</button></div>}
        <div className="learning-list">{visible.map((item,index)=><article className={'learning-item'+(active?.id===item.id?' learning-item--selected':'')} key={item.id}>
          <span className="learning-item__number">{String(index+1).padStart(2,'0')}</span><div className="learning-item__description"><div className="learning-item__meta"><span>{kindLabel(item.kind)}</span><span>{item.subject}</span>{item.duration_minutes&&<span>{item.duration_minutes} min</span>}</div><h2>{item.title}</h2><p>{item.due_at?t("Afati ","Due ")+readUTC(item.due_at):t("Pa afat","No due date")}</p>{item.my_attempt&&<span className="learning-item__progress">{item.my_attempt.graded_at?t("Vlerësuar · ","Reviewed · ")+item.my_attempt.score+"/100":item.my_attempt.submitted_at?t("Dorëzuar · në pritje","Submitted · awaiting review"):t("Në vazhdim","In progress")}</span>}</div><button className="learning-item__open" onClick={()=>open(item)} aria-current={active?.id===item.id?'true':undefined}>{t("Shiko","View")} {kindLabel(item.kind)}<span aria-hidden="true"> ↗</span></button>
        </article>)}</div>
        {status==='ready'&&!visible.length&&<p className="learning-empty">{t("Nuk ka materiale për këtë përzgjedhje.","No materials match this selection.")}</p>}
      </section>
      {active && (
        <section className="learning-reader">
          <div className="p1-row">
            <h2>{active.title}</h2>
            <button
              className="p1-btn alt"
              onClick={() => {
                if (leave()) {
                  setActive(null);
                  setAnswer("");
                }
              }}
            >
              {t("Kthehu te materialet","Back to materials")}
            </button>
          </div>
          <p>{active.instructions}</p>
          {active.due_at && <p>{t("Afati:","Due:")} {readUTC(active.due_at)}</p>}
          {active.kind === "test" && !attempt && !submitted ? (
            <>
              <p>
                {t("Kohëzgjatja:","Duration:")} {active.duration_minutes} {t("minuta. Nisja aktivizon kohëmatësin e serverit. Largimi nga faqja nuk e ndalon.","minutes. Starting begins a server-controlled timer. Leaving this page does not pause it.")}
              </p>
              <button className="p1-btn" disabled={busy} onClick={start}>
                {busy
                  ? t("Duke filluar…","Starting…")
                  : active.my_attempt
                    ? t("Vazhdo testin","Resume test")
                    : t("Fillo testin me kohëmatës","Start timed test")}
              </button>
            </>
          ) : (
            <div className="course-reading-body" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}><MathRenderer text={active.body} /></div>
          )}
          {attempt && !submitted && (
            <p role="timer">
              {t("Koha e mbetur:","Time remaining:")} {Math.floor(seconds / 60)}:
              {String(seconds % 60).padStart(2, "0")}
            </p>
          )}
          {submitted ? (
            <div className="ol-status">
              <strong>{t("Dorëzuar","Submitted")}</strong>
              {active.my_attempt?.graded_at ? (
                <p>
                  {t("Pikët:","Score:")} {active.my_attempt.score}/100 ·{" "}
                  {active.my_attempt.feedback}
                </p>
              ) : (
                <p>{t("Në pritje të vlerësimit.","Awaiting review.")}</p>
              )}
            </div>
          ) : (
            active.kind !== "material" &&
            (active.kind !== "test" || attempt) && (
              <form className="p1-form" onSubmit={submit}>
                <label>
                  {t("Përgjigjja jote","Your answer")}
                  <textarea
                    className="p1-input"
                    rows={8}
                    required
                    value={answer}
                    onChange={(e) => {
                      setAnswer(e.target.value);
                      saveDraft(active.id, e.target.value);
                    }}
                  />
                </label>
                <button
                  className="p1-btn"
                  disabled={busy || (active.kind === "test" && !canHandIn)}
                >
                  {busy
                    ? t("Duke dorëzuar…","Submitting…")
                    : active.kind === "test" && !canHandIn
                      ? t("Koha mbaroi","Time expired")
                      : t("Dorëzo përgjigjen","Submit answer")}
                </button>
              </form>
            )
          )}
        </section>
      )}

    </div>
  </main>;
}

export function AdminCourses({ rooms = [], initialRoom = null, initialLesson = null, approvedSubjects = null, embedded = false }) {
  const {lang} = useLanguage();
  const t = (sq,en) => lang === "en" ? en : sq;
  const kindLabel = kind => ({material:t("Material","Material"),homework:t("Detyrë","Assignment"),test:t("Test me kohëmatës","Timed test")}[kind] || kind);
  const [classes, setClasses] = useState([]),
    [published, setPublished] = useState([]),
    [loadError, setLoadError] = useState(false),
    [busy, setBusy] = useState(false);
  const [item, setItem] = useState({
      forum_id: null,
      classroom_id: initialRoom ? Number(initialRoom) : null,
      lesson_id: initialLesson ? Number(initialLesson) : null,
      kind: "material",
      title: "",
      subject: rooms.find(r=>r.id===Number(initialRoom))?.subject || approvedSubjects?.[0] || "Mathematics",
      instructions: "",
      body: "",
      published_at: "",
      due_at: "",
      duration_minutes: 60,
    }),
    [notice, setNotice] = useState("");
  const reload = () => {
    setLoadError(false);
    Promise.all([
      axios.get(API + "/experience/teacher/classes", { headers: hdr() }),
      axios.get(API + "/core/courses/admin/items", { headers: hdr() }),
    ])
      .then(([c, i]) => {
        setClasses(c.data);
        setPublished(i.data);
      })
      .catch(() => setLoadError(true));
  };
  useEffect(() => {
    reload();
  }, []);
  const selectedRoom=rooms.find(r=>r.id===item.classroom_id);
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const payload = {
        ...item,
        published_at: toUTC(item.published_at),
        due_at: item.due_at ? toUTC(item.due_at) : null,
        duration_minutes:
          item.kind === "test" ? Number(item.duration_minutes) : null,
      };
      await axios.post(API + "/core/courses/admin/items", payload, {
        headers: hdr(),
      });
      setNotice(t("Materiali/detyra/testi u programua me sukses.", "Content scheduled successfully."));
      reload();
    } catch (e) {
      setNotice(e.response?.data?.detail || t("Nuk u ruajt përmbajtja.", "Could not save content."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="publishing-workspace">
      <PublishingHeader eyebrow={t("Të nxënit / Publikimi", "Learning / Publishing")} title={t("Materiale dhe Teste", "Materials & tests")} description={t("Përgatit materialin, cakto klasën dhe programo publikimin. Datat shfaqen në orën lokale të pajisjes.", "Prepare materials, select a class and schedule publication. Dates are shown in your device's local time.")} to="/learning?tab=materials" linkLabel={t("Shiko materialet", "View materials")} />
      <div className="publishing-columns">
      <form className="publishing-section publishing-form" onSubmit={submit}>
        <header><h2>{t("Përgatit përmbajtjen", "Prepare content")}</h2><p>{t("Material, detyrë ose test me kohëmatës.", "Material, assignment or timed test.")}</p></header>
        {rooms.length>0&&<label>{t("Grupi mësimor","Classroom")}<select className="p1-select" value={item.classroom_id||""} onChange={e=>{const r=rooms.find(r=>r.id===Number(e.target.value));setItem({...item,classroom_id:r?.id||null,lesson_id:null,forum_id:null,subject:r?.subject||approvedSubjects?.[0]||item.subject});}}><option value="">{t("Pa grup mësimor","No classroom")}</option>{rooms.map(r=><option key={r.id} value={r.id}>{r.title}</option>)}</select></label>}
        {selectedRoom&&<label>{t("Leksioni (opsional)","Lesson (optional)")}<select className="p1-select" value={item.lesson_id||""} onChange={e=>setItem({...item,lesson_id:Number(e.target.value)||null})}><option value="">{t("I gjithë grupi","Entire classroom")}</option>{selectedRoom.lessons.map(l=><option key={l.id} value={l.id}>{l.title}</option>)}</select></label>}
        {!item.classroom_id&&classes.length > 0 && (
          <label>
            {t("Klasa/forumi (i detyrueshëm për mësuesit)", "Class/forum (required for teachers)")}
            <select
              className="p1-select"
              required
              value={item.forum_id || ""}
              onChange={(e) =>
                setItem({ ...item, forum_id: Number(e.target.value) || null, classroom_id:null, lesson_id:null })
              }
            >
              <option value="">{t("Zgjidh klasën", "Choose class")}</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          {t("Format", "Format")}
          <select
            className="p1-select"
            value={item.kind}
            onChange={(e) => setItem({ ...item, kind: e.target.value })}
          >
            <option value="material">{t("Material", "Material")}</option>
            <option value="homework">{t("Detyrë", "Assignment")}</option>
            <option value="test">{t("Test me kohëmatës", "Timed test")}</option>
          </select>
        </label>
        <label>
          {t("Titulli", "Title")}
          <input
            className="p1-input"
            required
            value={item.title}
            onChange={(e) => setItem({ ...item, title: e.target.value })}
          />
        </label>
        <label>
          {t("Lënda", "Subject")}
          <input
            className="p1-input"
            required
            value={item.subject}
            readOnly={!!selectedRoom}
            onChange={(e) => setItem({ ...item, subject: e.target.value })}
            list="approved-course-subjects"
          /><datalist id="approved-course-subjects">{(approvedSubjects||[]).map(s=><option key={s} value={s}/>)}</datalist>
        </label>
        <label>
          {t("Udhëzimet", "Instructions")}
          <textarea
            className="p1-input"
            value={item.instructions}
            onChange={(e) => setItem({ ...item, instructions: e.target.value })}
          />
        </label>
        <label>
          {t("Përmbajtja (formulat shtohen vizualisht)", "Content (add formulas visually)")}
          <VisualMathEditor
            value={item.body}
            onChange={(body) => setItem({ ...item, body })}
            minHeight={200}
          />
        </label>
        <fieldset className="publishing-details"><legend>{t("Orari dhe afati", "Schedule and deadline")}</legend>
        <label>
          {t("Publikimi", "Publication")}
          <input
            type="datetime-local"
            className="p1-input"
            required
            value={item.published_at}
            onChange={(e) => setItem({ ...item, published_at: e.target.value })}
          />
        </label>
        {item.kind !== "material" && (
          <label>
            {t("Afati (opsional)", "Deadline (optional)")}
            <input
              type="datetime-local"
              className="p1-input"
              value={item.due_at}
              onChange={(e) => setItem({ ...item, due_at: e.target.value })}
            />
          </label>
        )}
        {item.kind === "test" && (
          <label>
            {t("Kohëzgjatja (minuta)", "Duration (minutes)")}
            <input
              className="p1-input"
              required
              type="number"
              min="1"
              max="360"
              value={item.duration_minutes}
              onChange={(e) =>
                setItem({ ...item, duration_minutes: Number(e.target.value) })
              }
            />
          </label>
        )}
        </fieldset>
        <button type="submit" disabled={busy} className="p1-btn">
          {busy ? t("Duke ruajtur…", "Saving…") : t("Programo publikimin", "Schedule publication")}
        </button>
      </form>
      {loadError && (
        <p role="alert">
          {t("Historiku ose klasat nuk u ngarkuan.", "Publishing history or classes could not load.")}{" "}
          <button onClick={reload}>{t("Riprovoni", "Retry")}</button>
        </p>
      )}
      <section className="publishing-section publishing-history">
        <h2>{t("Historiku i publikimeve", "Your publishing history")}</h2>
        <p>
          {t("Materialet e programuara shfaqen pas publikimit për nxënësit me qasje në forumin e zgjedhur.", "Scheduled items become visible after publication to learners with access to the selected forum.")} <Link to="/learning?tab=materials">{t("Hap materialet", "Open learning")}</Link>
        </p>
        {published.map((i) => (
          <article key={i.id}><h3>{i.title}</h3><p>{kindLabel(i.kind)} · {i.subject}</p><p>{readUTC(i.published_at)}</p><Link to="/learning?tab=materials">{t("Hap materialet", "Open learning")} →</Link></article>
        ))}
      </section>
      </div>
      {notice && (
        <p className="publishing-notice" role="status">
          {notice}
        </p>
      )}
    </main>
  );
}
