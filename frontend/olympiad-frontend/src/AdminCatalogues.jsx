import React, {useEffect, useState} from "react";
import axios from "axios";
import {API, authHeaders} from "./catalogue";
import {megabytes, uploadLimits} from "./courseFiles";
import {subjectLabel} from "./navigation";
import {PublishingHeader} from "./components/PublishingWorkspace";
import {EditorialEditor} from "./OlympiadEditorial";
import {useLanguage} from "./context/LanguageContext";
import {BOOK_LEVELS, librarySubjects, librarySubjectLabel, languageLabel} from "./libraryMeta";

const emptyGuide = {slug: "", name: "", acronym: "", subject: "", scope: "international", audience: "",
  importance: "", history: "", steps: "", source_url: "", local_url: "", published: false, editorial: {}};
const emptyDocument = {title: "", author: "", subject: "", discipline: "", level: "",
  kind: "book", description: "", visible: true, language: "", source_url: ""};
const guideFields = {name: "Emri", acronym: "Shkurtimi", slug: "Identifikuesi në adresë", subject: "Lënda",
  audience: "Kujt i drejtohet", importance: "Rëndësia", history: "Historiku",
  steps: "Rruga e pjesëmarrjes (një hap për rresht)", source_url: "Burimi", local_url: "Njoftimet për Shqipërinë"};
const documentFields = {title: "Titulli", author: "Autori", subject: "Kategoria / lënda",
  discipline: "Disiplina", description: "Përshkrimi"};
const limits = {name:250, title:250, author:250, acronym:30, slug:100, audience:180, level:30,
  source_url:500, local_url:500, importance:2500, history:2500, description:3000};

function CatalogueEditor({guides}) {
  const sq = useLanguage().lang === "sq";
  const t = (albanian, english) => sq ? albanian : english;
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const blank = guides ? emptyGuide : emptyDocument;
  const enFields = {name:"Name", acronym:"Acronym", slug:"URL identifier", subject:guides?"Subject":"Category / subject",
    audience:"Audience", importance:"Significance", history:"History", steps:"Participation steps (one per line)",
    source_url:"Source", local_url:"Albanian announcements", title:"Title", author:"Author", discipline:"Discipline", level:"Level", description:"Description"};
  const fields = Object.fromEntries(Object.entries(guides ? guideFields : documentFields).map(([key,label]) => [key,sq?label:enFields[key]]));
  const route = guides ? "/core/olympiads/admin" : "/core/library/admin";
  const [rows, setRows] = useState([]);
  const [query, setQuery] = useState("");
  const [publication, setPublication] = useState("all");
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(blank);
  const [file, setFile] = useState(null);
  const [fileKey, setFileKey] = useState(0);
  const [feedback, setFeedback] = useState(null);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(null);
  const [bookBytes, setBookBytes] = useState(null);

  useEffect(() => {
    if (!guides) uploadLimits().then(limits => setBookBytes(limits.book_bytes)).catch(() => {});
  }, [guides]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFeedback(previous => previous?.error ? null : previous);
    axios.get(API + route, {headers: authHeaders(), signal: controller.signal})
      .then(({data}) => setRows(data))
      .catch(() => {
        if (!controller.signal.aborted) setFeedback({error: true, text: t("Lista nuk u ngarkua.", "The list could not be loaded.")});
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [route, reload, sq]);

  function edit(row) {
    setSelected(row?.id ?? null);
    setForm(row ? Object.fromEntries(Object.entries(blank).map(([key, value]) =>
      [key, key === "steps" ? row.steps.join("\n") : row[key] ?? value])) : blank);
    setFeedback(null);
    setFile(null);
    setFileKey(value => value + 1);
  }

  function input(key, value) {
    setForm(previous => {
      const next = {...previous, [key]: value};
      if (!guides && key === "kind" && value !== "book") next.level = "";
      if (guides && key === "acronym" && !selected && (!previous.slug || previous.slug === slugify(previous.acronym))) {
        next.slug = slugify(value);
      }
      return next;
    });
  }

  async function save(event) {
    event.preventDefault();
    if (!guides && file && form.source_url.trim()) {
      setFeedback({error:true,text:t("Zgjidh PDF-në ose burimin online, jo të dyja.","Choose a PDF or an online source, not both.")});
      return;
    }
    if (file && bookBytes && file.size > bookBytes) {
      setFeedback({error: true, text: t(`PDF-ja është ${megabytes(file.size)} MB. Kufiri është ${megabytes(bookBytes)} MB.`, `The PDF is ${megabytes(file.size)} MB. The limit is ${megabytes(bookBytes)} MB.`)});
      return;
    }
    setSaving(true);
    setFeedback(null);
    const url = API + route + (selected ? "/" + selected : guides ? "" : "/upload");
    const config = {headers: authHeaders()};
    if (file) config.onUploadProgress = event => event.total && setProgress(Math.round(event.loaded / event.total * 100));
    let data = {...form};
    if (guides) {
      data.steps = data.steps.split("\n").map(line => line.trim()).filter(Boolean);
      data.local_url = data.local_url || null;
    } else {
      if (data.kind !== "book") data.level = "";
      const payload = new FormData();
      payload.append("metadata", JSON.stringify(data));
      if (file) payload.append("file", file);
      data = payload;
    }
    try {
      const result = await (selected ? axios.put(url, data, config) : axios.post(url, data, config));
      const row = result.data;
      setRows(previous => previous.some(item => item.id === row.id)
        ? previous.map(item => item.id === row.id ? row : item) : [row, ...previous]);
      edit(row);
      setFeedback({text: t("Ndryshimet u ruajtën.", "Changes saved.")});
    } catch (error) {
      const detail = error.response?.data?.detail;
      setFeedback({error: true, text: typeof detail === "string" ? detail : t("Ruajtja dështoi. Kontrollo fushat dhe provo përsëri.", "Could not save. Check the fields and try again.")});
    } finally {
      setProgress(null);
      setSaving(false);
    }
  }

  const visibleField = guides ? "published" : "visible";
  const normalize = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const matchingRows = rows.filter(row => {
    const searchable = [row.name, row.title, row.acronym, row.subject, row.author, row.discipline, row.slug].map(normalize).join(" ");
    return searchable.includes(normalize(query)) && (publication === "all" || Boolean(row[visibleField]) === (publication === "public"));
  });
  return <div className="publishing-workspace">
    <PublishingHeader title={guides ? t("Olimpiadat", "Olympiads") : t("Biblioteka online", "Online library")} to={guides ? "/olympiads" : "/library"} linkLabel={t("Shiko faqen publike", "View public page")}/>
    <div className="publishing-columns">
      <section className="publishing-section">
        <h2>{selected ? t("Përditëso", "Edit") : guides ? t("Shto olimpiadë", "Add olympiad") : t("Shto dokument", "Add document")}</h2>
        <p className="route-note">{t("Teksti i katalogut shfaqet siç e shkruan në të dy gjuhët. Përfshi shqip dhe anglisht kur nevojitet.", "Catalogue text is displayed as entered in both languages. Include Albanian and English where needed.")}</p>
        <form className="publishing-form" onSubmit={save}>
          <fieldset disabled={saving} style={{border:0, padding:0, margin:0, display:"grid", gap:14, minWidth:0}}>
            {Object.entries(fields).map(([key, label]) => {
              const many = ["description", "importance", "history", "steps"].includes(key);
              const props = {name:key, value:form[key], onChange:event => input(key, event.target.value),
                required:!["description", "local_url", "author"].includes(key), maxLength:limits[key] || 2500};
              return <label key={key}>{label}{many ? <textarea rows={key === "steps" ? 5 : 3} {...props}/>
                : <input {...props} list={!guides&&key==="subject"?"library-admin-subjects":undefined} type={key.endsWith("_url") ? "url" : "text"} pattern={key === "slug" ? "[a-z0-9]+(?:-[a-z0-9]+)*" : undefined}/>}</label>;
            })}
            {!guides&&<datalist id="library-admin-subjects">{librarySubjects(rows).map(subject=><option value={librarySubjectLabel(subject,sq)} key={subject}/>)}</datalist>}
            {guides&&<EditorialEditor value={form.editorial} onChange={v=>input("editorial",v)} sq={sq}/>}
            {guides ? <label>{t("Niveli i garës", "Competition scope")}<select value={form.scope} onChange={e => input("scope",e.target.value)}>
              <option value="national">{t("Kombëtare", "National")}</option><option value="regional">{t("Rajonale", "Regional")}</option><option value="international">{t("Ndërkombëtare", "International")}</option>
            </select></label> : <>
              <label>{t("Lloji", "Kind")}<select value={form.kind} onChange={e => input("kind",e.target.value)}>
                <option value="book">{t("Libër", "Book")}</option><option value="magazine">{t("Revistë", "Magazine")}</option><option value="booklet">Booklet</option><option value="training">{t("Material trajnimi", "Training material")}</option>
              </select></label>
              {form.kind === "book" && <label>{t("Vështirësia", "Difficulty")}<select required value={BOOK_LEVELS.includes(form.level)?form.level:""} onChange={e=>input("level",e.target.value)}><option value="">{t("Zgjidh vështirësinë", "Select difficulty")}</option>{BOOK_LEVELS.map(level=><option key={level}>{level}</option>)}</select></label>}
              <label>{t("Gjuha e materialit","Material language")}<select value={form.language} onChange={e=>input("language",e.target.value)}>
                <option value="">{t("E papërcaktuar","Unspecified")}</option>
                {["sq","en","other"].map(code=><option key={code} value={code}>{languageLabel(code,sq)}</option>)}
              </select></label>
              {(!selected||!rows.find(row=>row.id===selected)?.has_file)&&<label>{t("Lidhja e burimit online (nëse nuk ka PDF)","Online source link (if no PDF)")}
                <input name="source_url" type="url" maxLength={1000} placeholder="https://" value={form.source_url} onChange={e=>input("source_url",e.target.value)} disabled={Boolean(file)}/>
                <span className="route-note">{t("Përdor lidhjen zyrtare të botuesit për materialet që nuk mund të ribotohen.","Use the official publisher link for materials that cannot be redistributed.")}</span>
              </label>}
              <label>{selected ? t("Zëvendëso PDF-në (opsionale)", "Replace PDF (optional)") : t("Skedari PDF", "PDF file")}<input key={fileKey} type="file" accept="application/pdf,.pdf" required={!selected&&!form.source_url.trim()} disabled={Boolean(form.source_url.trim())} onChange={e => setFile(e.target.files[0] || null)}/>{bookBytes && <span className="route-note">{t(`Deri në ${megabytes(bookBytes)} MB.`, `Up to ${megabytes(bookBytes)} MB.`)}</span>}</label>
            </>}
            <label><input type="checkbox" checked={form[visibleField]} onChange={e => input(visibleField,e.target.checked)}/> {t("Shfaqe në katalog", "Show in catalogue")}</label>
            <div className="publishing-actions"><button className="route-button" type="submit">{progress !== null && progress < 100 ? t("Duke ngarkuar", "Uploading") + ` ${progress}%` : saving ? t("Duke ruajtur…", "Saving…") : t("Ruaj", "Save")}</button>
              {selected && <button className="route-button route-button--line" type="button" onClick={() => edit(null)}>{t("Shto të re", "Add new")}</button>}</div>
          </fieldset>
        </form>
        {feedback && <p className="publishing-notice" role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
      </section>
      <section className="publishing-section">
        <h2>{guides ? t("Olimpiadat në katalog", "Olympiads in catalogue") : t("Dokumentet në katalog", "Documents in catalogue")}</h2>
        <div className="publishing-form">
          <label>{t("Kërko në katalog", "Search catalogue")}<input type="search" value={query} onChange={event => setQuery(event.target.value)}/></label>
          <label>{t("Statusi i publikimit", "Publication status")}<select value={publication} onChange={event => setPublication(event.target.value)}>
            <option value="all">{t("Të gjitha", "All")}</option><option value="public">{t("Publike", "Public")}</option><option value="hidden">{t("Të fshehura", "Hidden")}</option>
          </select></label>
          <div className="publishing-actions"><button type="button" className="route-button route-button--line" disabled={loading} onClick={() => setReload(n => n + 1)}>{t("Ringarko listën", "Reload list")}</button>
            <button type="button" className="route-button route-button--line" disabled={saving} onClick={() => {edit(null);setQuery("");setPublication("all");}}>{guides?t("Shto olimpiadë", "Add olympiad"):t("Shto dokument", "Add document")}</button></div>
        </div>
        {loading ? <p role="status">{t("Duke ngarkuar…", "Loading…")}</p> : !rows.length && <p>{t("Katalogu është bosh.", "The catalogue is empty.")}</p>}
        {!loading && rows.length> 0 && <p className="route-note" role="status">{t(`${matchingRows.length} nga ${rows.length} rezultate`, `${matchingRows.length} of ${rows.length} results`)}</p>}
        {!loading && rows.length> 0 && !matchingRows.length && <p>{t("Nuk u gjet asnjë rezultat.", "No matching results.")}</p>}
        <div className="publishing-queue">{matchingRows.map(row => <button type="button" key={row.id} disabled={saving}
          aria-pressed={row.id === selected} onClick={() => edit(row)}>
          <span><strong>{guides ? row.name : row.title}</strong><small>{[guides ? subjectLabel(row.subject, sq ? "sq" : "en") : librarySubjectLabel(row.subject,sq), !guides && languageLabel(row.language,sq), !guides && row.source_url && t("burim online","online source"), row[visibleField] ? t("publik", "public") : t("i fshehur", "hidden"), !guides && !row.available && t("pa PDF", "no PDF")].filter(Boolean).join(", ")}</small></span>
          <span>{t("Përditëso", "Edit")}</span>
        </button>)}</div>
      </section>
    </div>
  </div>;
}

const slugify = value => value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
export const AdminOlympiads = () => <CatalogueEditor guides/>;
export const AdminLibrary = () => <CatalogueEditor guides={false}/>;
