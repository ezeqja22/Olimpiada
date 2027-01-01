import React, { useEffect, useRef, useState } from "react";
import axios from "axios";
import { useLanguage } from "./context/LanguageContext";
import { useConfirm } from "./components/ConfirmProvider";
import { PublishingHeader } from "./components/PublishingWorkspace";
import VisualMathEditor from "./components/VisualMathEditor";
import { FileUpload } from "./components/CourseFiles";
import { uploadLimits } from "./courseFiles";
import { subjectLabel, subjects } from "./navigation";
import { dateTime, utcMillis } from "./dates";
import "./Learning.css";

const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000",
  hdr = () => ({ Authorization: "Bearer " + localStorage.getItem("token") });
const toUTC = (local) => new Date(local).toISOString().slice(0, 19);
/** The value a datetime-local field needs, in the time of this device. */
const toLocal = (millis) => {
  const date = new Date(millis);
  return new Date(millis - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export default function AdminCourses({ rooms = [], initialRoom = null, initialLesson = null, approvedSubjects = null, embedded = false }) {
  const { lang } = useLanguage(), { confirm } = useConfirm();
  const t = (sq, en) => (lang === "en" ? en : sq);
  const kinds = { material: t("Material", "Material"), homework: t("Detyrë", "Assignment"), test: "Test" };
  const blank = (values = {}) => {
    const room = rooms.find((r) => r.id === Number(initialRoom));
    return { forum_id: null, classroom_id: room?.id || null, lesson_id: room && initialLesson ? Number(initialLesson) : null, kind: "material",
      title: "", subject: room?.subject || approvedSubjects?.[0] || "Mathematics", topic: "", instructions: "", body: "",
      published_at: toLocal(Date.now()), due_at: "", duration_minutes: 60, files: [], homeworkFiles: [], ...values };
  };
  const [classes, setClasses] = useState([]), [published, setPublished] = useState([]), [limits, setLimits] = useState(null);
  const [loadError, setLoadError] = useState(false), [busy, setBusy] = useState(false), [uploading, setUploading] = useState(false);
  const [item, setItem] = useState(blank), [editing, setEditing] = useState(null), [notice, setNotice] = useState(null);
  const [query, setQuery] = useState(""), [kind, setKind] = useState("");
  const form = useRef(null);
  const set = (values) => setItem((current) => ({ ...current, ...values }));

  const reload = () => {
    setLoadError(false);
    Promise.all([
      axios.get(API + "/experience/teacher/classes", { headers: hdr() }),
      axios.get(API + "/core/courses/admin/items", { headers: hdr() }),
    ]).then(([c, i]) => {
      setClasses(c.data);
      setPublished(i.data);
    }).catch(() => setLoadError(true));
  };
  useEffect(() => {
    reload();
    uploadLimits().then(setLimits).catch(() => setLimits({ enabled: false }));
  }, []);

  const selectedRoom = rooms.find((r) => r.id === item.classroom_id);
  const started = !!editing?.attempts;
  const options = [...new Set([...(approvedSubjects || subjects), item.subject])];
  const topics = [...new Set(published.filter((i) => i.subject === item.subject && i.topic).map((i) => i.topic))].sort();

  const edit = (row) => {
    setNotice(null);
    setEditing(row);
    setItem(blank({
      ...Object.fromEntries(["forum_id", "classroom_id", "lesson_id", "kind", "title", "subject", "topic", "instructions", "body"].map((key) => [key, row[key]])),
      published_at: toLocal(utcMillis(row.published_at)),
      due_at: row.due_at ? toLocal(utcMillis(row.due_at)) : "",
      duration_minutes: row.duration_minutes || 60,
      files: row.files.map((file) => ({ ...file, saved: true })),
    }));
    form.current?.scrollIntoView?.({ block: "start" });
    form.current?.querySelector("input[name=title]")?.focus({ preventScroll: true });
  };
  const reset = (values) => {
    setEditing(null);
    setItem(blank(values));
  };
  const submit = async (event) => {
    event.preventDefault();
    if (busy || uploading) return;
    if (!item.body.trim() && !item.files.length) {
      setNotice({ error: true, text: t("Ngarko një skedar ose shkruaj përmbajtjen.", "Upload a file or write the content.") });
      return;
    }
    setBusy(true);
    setNotice(null);
    const { files, homework, homeworkFiles, ...values } = item;
    const task = !editing && item.kind === "material" && (homework?.trim() || homeworkFiles.length);
    const payload = { ...values, file_ids: files.map((f) => f.id), published_at: toUTC(item.published_at),
      ...(task ? {homework: homework?.trim() || "", homework_file_ids: homeworkFiles.map(f => f.id)} : {}),
      due_at: (item.kind !== "material" || task) && item.due_at ? toUTC(item.due_at) : null,
      duration_minutes: item.kind === "test" ? Number(item.duration_minutes) : null };
    const url = API + "/core/courses/admin/items";
    try {
      await (editing ? axios.put(url + "/" + editing.id, payload, { headers: hdr() }) : axios.post(url, payload, { headers: hdr() }));
      setNotice({ text: editing ? t("Ndryshimet u ruajtën.", "Changes saved.")
        : new Date(item.published_at) > new Date() ? t("U programua. Do të shfaqet në datën që zgjodhe.", "Scheduled. It appears on the date you chose.")
          : t("U publikua.", "Published.") });
      // The next one usually goes to the same class and topic.
      reset({ classroom_id: item.classroom_id, lesson_id: item.lesson_id, forum_id: item.forum_id, kind: item.kind === "homework" ? "material" : item.kind, subject: item.subject, topic: item.topic });
      reload();
    } catch (error) {
      const detail = error.response?.data?.detail;
      setNotice({ error: true, text: error.response?.status === 409
        ? t("Nxënësit e kanë nisur tashmë, prandaj lloji, grupi dhe kohëzgjatja nuk ndryshojnë.", "Students have already started, so the type, class and duration cannot change.")
        : typeof detail === "string" ? detail : t("Nuk u ruajt. Kontrollo fushat dhe provo përsëri.", "Could not save. Check the fields and try again.") });
    } finally {
      setBusy(false);
    }
  };
  const remove = async (row) => {
    const ok = await confirm({
      title: t("Ta fshij?", "Delete it?") + " " + row.title,
      message: row.attempts
        ? t("Nxënësit nuk do ta shohin më. Përgjigjet dhe pikët e tyre ruhen.", "Students will no longer see it. Their answers and scores are kept.")
        : t("Fshihet bashkë me skedarët e tij. Nuk mund të kthehet.", "It is deleted with its files. This cannot be undone."),
      confirmText: t("Fshi", "Delete"),
    });
    if (!ok) return;
    try {
      await axios.delete(API + "/core/courses/admin/items/" + row.id, { headers: hdr() });
      if (editing?.id === row.id) reset();
      setNotice({ text: t("U fshi.", "Deleted.") });
      reload();
    } catch {
      setNotice({ error: true, text: t("Nuk u fshi. Provo përsëri.", "Could not delete. Try again.") });
    }
  };

  const listed = published.filter((i) => (!kind || i.kind === kind) && [i.title, i.topic, i.subject, subjectLabel(i.subject, lang)].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="publishing-workspace">
      <PublishingHeader nested={embedded} title={t("Materiale dhe teste", "Materials & tests")} description={t("Ngarko skedarë ose shkruaj tekstin, zgjidh grupin dhe temën, pastaj publiko.", "Upload files or write the text, choose the class and topic, then publish.")} to="/learning?tab=materials" linkLabel={t("Shiko materialet", "View materials")} />
      {notice && <p className="publishing-notice" role={notice.error ? "alert" : "status"}>{notice.text}</p>}
      <div className="publishing-columns">
        <form ref={form} className="publishing-section publishing-form course-form" onSubmit={submit}>
          <header><h2>{editing ? t("Ndrysho", "Edit") + ": " + editing.title : t("Publikim i ri", "New publication")}</h2>
            {started && <p className="route-note">{t("Nxënësit e kanë nisur, prandaj lloji, grupi dhe kohëzgjatja janë të kyçura.", "Students have started this, so the type, class and duration are locked.")}</p>}</header>
          <label>{t("Format", "Format")}
            <select value={item.kind} disabled={started || busy || uploading} onChange={(e) => set({ kind: e.target.value })}>{Object.entries(kinds).filter(([key]) => key !== "homework" || editing?.kind === "homework").map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
          {rooms.length > 0 && <label>{t("Grupi mësimor", "Classroom")}<select value={item.classroom_id || ""} disabled={started} onChange={(e) => {
            const room = rooms.find((r) => r.id === Number(e.target.value));
            set({ classroom_id: room?.id || null, lesson_id: null, forum_id: null, subject: room?.subject || approvedSubjects?.[0] || item.subject });
          }}><option value="">{t("Pa grup mësimor", "No classroom")}</option>{rooms.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</select></label>}
          {selectedRoom && <label>{t("Leksioni (opsional)", "Lesson (optional)")}<select value={item.lesson_id || ""} onChange={(e) => set({ lesson_id: Number(e.target.value) || null })}><option value="">{t("I gjithë grupi", "Entire classroom")}</option>{selectedRoom.lessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</select></label>}
          {!item.classroom_id && classes.length > 0 && <label>{t("Klasa/forumi (i detyrueshëm për mësuesit)", "Class/forum (required for teachers)")}
            <select required value={item.forum_id || ""} disabled={started} onChange={(e) => set({ forum_id: Number(e.target.value) || null, classroom_id: null, lesson_id: null })}>
              <option value="">{t("Zgjidh klasën", "Choose class")}</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>}
          <label>{t("Titulli", "Title")}<input name="title" required minLength={2} maxLength={250} value={item.title} onChange={(e) => set({ title: e.target.value })} /></label>
          <div className="publishing-details">
            <label>{t("Lënda", "Subject")}<select required value={item.subject} disabled={!!item.classroom_id} onChange={(e) => set({ subject: e.target.value })}>{options.map((s) => <option key={s} value={s}>{subjectLabel(s, lang)}</option>)}</select></label>
            <label>{t("Tema", "Topic")}<input value={item.topic} maxLength={120} list="course-topics" placeholder={t("p.sh. Pabarazimet", "e.g. Inequalities")} onChange={(e) => set({ topic: e.target.value })} /><datalist id="course-topics">{topics.map((s) => <option key={s} value={s} />)}</datalist></label>
          </div>
          <FileUpload disabled={busy || uploading} files={item.files} limits={limits} onBusy={setUploading} onChange={(files) => set({ files })} />
          <details className="course-text" key={editing?.id || "new"} open={!!editing?.body || undefined}>
            <summary>{t("Shkruaj tekst ose formula", "Write text or formulas")}</summary>
            <VisualMathEditor value={item.body} onChange={(body) => set({ body })} minHeight={200} />
          </details>
          <label>{t("Udhëzimet (opsionale)", "Instructions (optional)")}<textarea rows={2} maxLength={2000} value={item.instructions} onChange={(e) => set({ instructions: e.target.value })} /></label>
          {!editing && item.kind === "material" && <>
            <FileUpload homework disabled={busy || uploading} files={item.homeworkFiles} limits={limits}
              onBusy={setUploading} onChange={homeworkFiles => set({homeworkFiles})} />
            <label>{t("Teksti i detyrës (opsional)", "Homework text (optional)")}
              <textarea rows={3} maxLength={100000} value={item.homework || ""} onChange={e=>set({homework:e.target.value})}
                placeholder={t("Mund ta lësh bosh kur ngarkon një dokument.", "Leave blank when attaching a document.")}/>
            </label>
          </>}
          <fieldset className="publishing-details"><legend>{t("Orari dhe afati", "Schedule and deadline")}</legend>
            <label>{t("Publikimi", "Publication")}<input type="datetime-local" required value={item.published_at} onChange={(e) => set({ published_at: e.target.value })} /></label>
          {(item.kind !== "material" || (!editing && (!!item.homework?.trim() || item.homeworkFiles.length > 0))) && <label>{t("Afati (opsional)", "Deadline (optional)")}<input type="datetime-local" value={item.due_at} onChange={(e) => set({ due_at: e.target.value })} /></label>}
            {item.kind === "test" && <label>{t("Kohëzgjatja (minuta)", "Duration (minutes)")}<input required type="number" min="1" max="360" disabled={started} value={item.duration_minutes} onChange={(e) => set({ duration_minutes: Number(e.target.value) })} /></label>}
          </fieldset>
          <div className="publishing-actions">
            <button type="submit" disabled={busy || uploading} className="route-button">{busy ? t("Duke ruajtur…", "Saving…") : editing ? t("Ruaj ndryshimet", "Save changes") : new Date(item.published_at) > new Date() ? t("Programo publikimin", "Schedule publication") : t("Publiko", "Publish")}</button>
            {editing && <button type="button" className="route-button route-button--line" disabled={busy || uploading} onClick={() => reset()}>{t("Anulo", "Cancel")}</button>}
          </div>
        </form>
        <section className="publishing-section publishing-history">
          <h2>{t("Të publikuarat", "Published")}</h2>
          {loadError && <p role="alert">{t("Lista ose klasat nuk u ngarkuan.", "The list or the classes could not load.")} <button onClick={reload}>{t("Riprovo", "Retry")}</button></p>}
          {!loadError && !published.length && <p>{t("Çfarë publikon shfaqet këtu, që ta ndryshosh ose ta fshish.", "What you publish appears here, to edit or delete.")}</p>}
          {published.length > 0 && <div className="publishing-details">
            <label>{t("Kërko", "Search")}<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
            <label>{t("Shfaq", "Show")}<select value={kind} onChange={(e) => setKind(e.target.value)}><option value="">{t("Të gjitha", "All")}</option>{Object.entries(kinds).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
          </div>}
          {published.length > 0 && !listed.length && <p>{t("Asgjë nuk përputhet me kërkimin.", "Nothing matches this search.")}</p>}
          {listed.map((i) => <article key={i.id} aria-current={editing?.id === i.id || undefined}>
            <h3>{i.title}</h3>
            <p>{[kinds[i.kind], subjectLabel(i.subject, lang), i.topic].filter(Boolean).join(", ")}</p>
            <p>{utcMillis(i.published_at) > Date.now() && t("Programuar për ", "Scheduled for ")}{dateTime(utcMillis(i.published_at), lang)}{i.files.length > 0 && ", " + (i.files.length === 1 ? t("1 skedar", "1 file") : `${i.files.length} ${t("skedarë", "files")}`)}</p>
            {i.can_edit && <div className="publishing-actions">
              <button type="button" className="route-text-button" disabled={busy || uploading} aria-label={t("Ndrysho", "Edit") + " " + i.title} onClick={() => edit(i)}>{t("Ndrysho", "Edit")}</button>
              <button type="button" className="route-text-button route-text-button--danger" disabled={busy || uploading} aria-label={t("Fshi", "Delete") + " " + i.title} onClick={() => remove(i)}>{t("Fshi", "Delete")}</button>
            </div>}
          </article>)}
        </section>
      </div>
    </div>
  );
}
