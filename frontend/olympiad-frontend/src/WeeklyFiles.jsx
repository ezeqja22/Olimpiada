import React, { useEffect, useRef, useState } from "react";
import axios from "axios";

const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";
const headers = () => ({ Authorization: "Bearer " + localStorage.getItem("token") });
const MAX_FILES = 5, MAX_BYTES = 10 * 1024 * 1024;
const PICTURES = "image/jpeg,image/png,image/webp";
const pictureUrl = (id) => `${API}/core/weekly/files/${id}`;
/** Only members may open these files, so each is fetched with the login. The caller frees the address it gets. */
export const openPicture = (id) => axios.get(pictureUrl(id), { headers: headers(), responseType: "blob" }).then(({ data }) => URL.createObjectURL(data));

/** Figures that every member may see, below the text they belong to. */
export function WeeklyFigures({ figures = [], pictures = [], sq }) {
  if (!figures.length && !pictures.length) return null;
  return <div className="weekly-figures">{figures.map((source, index) => <a key={source} href={source} target="_blank" rel="noreferrer" aria-label={`${sq ? "Hap figurën" : "Open figure"} ${index + 1}`}>
    <img src={source} alt={`${sq ? "Figura" : "Figure"} ${index + 1}`} loading="lazy" />
  </a>)}{pictures.map((picture, index) => <PrivateFile key={picture.id} file={picture} sq={sq} label={`${sq ? "Figura" : "Figure"} ${figures.length + index + 1}`} />)}</div>;
}

/** A file that needs the login: pictures show, PDFs open in a new tab. */
function PrivateFile({ file, label, sq }) {
  const [url, setUrl] = useState(""), [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true, created = "";
    openPicture(file.id).then((address) => {
      if (!active) { URL.revokeObjectURL(address); return; }
      created = address;
      setUrl(created);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; if (created) URL.revokeObjectURL(created); };
  }, [file.id]);
  if (failed) return <p role="alert">{file.name}: {sq ? "skedari nuk u hap." : "the file could not be opened."}</p>;
  if (!url) return <p role="status">{sq ? "Duke ngarkuar…" : "Loading…"}</p>;
  return <a href={url} target="_blank" rel="noreferrer">{file.type === "application/pdf" ? `${sq ? "Hap" : "Open"} ${file.name}` : <img src={url} alt={label} />}</a>;
}

export function SubmittedFiles({ files, sq }) {
  if (!files?.length) return null;
  return <div className="weekly-figures">{files.map((file, index) => <PrivateFile key={file.id} file={file} sq={sq} label={`${sq ? "Faqja" : "Page"} ${index + 1}`} />)}</div>;
}

/** The files a student is about to send. They leave the browser together with the answer. */
export function AnswerFiles({ files, onChange, disabled, sq }) {
  const input = useRef(null), [error, setError] = useState("");
  const choose = (event) => {
    const chosen = [...event.target.files];
    event.target.value = "";
    const large = chosen.filter((file) => file.size > MAX_BYTES);
    const kept = [...files, ...chosen.filter((file) => file.size <= MAX_BYTES)];
    setError([
      ...large.map((file) => sq ? `${file.name} është mbi 10 MB.` : `${file.name} is over 10 MB.`),
      ...(kept.length > MAX_FILES ? [sq ? "Lejohen deri në 5 skedarë." : "Up to 5 files are allowed."] : []),
    ].join(" "));
    onChange(kept.slice(0, MAX_FILES));
  };
  return <div className="weekly-answer-files">
    <input ref={input} type="file" hidden multiple accept={PICTURES + ",application/pdf"} aria-label={sq ? "Foto ose PDF e zgjidhjes" : "Photos or PDF of your solution"} onChange={choose} />
    <button type="button" className="route-button route-button--line" disabled={disabled || files.length >= MAX_FILES} onClick={() => input.current.click()}>{sq ? "Shto foto ose PDF" : "Add photos or a PDF"}</button>
    <p className="route-note">{sq ? "Mund ta zgjidhësh në letër dhe ta fotografosh. Deri në 5 skedarë, 10 MB secili." : "You can solve it on paper and take a photo. Up to 5 files, 10 MB each."}</p>
    {files.length > 0 && <ul className="route-rows">{files.map((file, index) => <li key={`${file.name}-${index}`}><span>{file.name}</span>
      <button type="button" className="route-text-button route-text-button--danger" disabled={disabled} aria-label={`${sq ? "Hiq" : "Remove"} ${file.name}`} onClick={() => onChange(files.filter((_, other) => other !== index))}>{sq ? "Hiq" : "Remove"}</button></li>)}</ul>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

export function submitWeekly(challengeId, answer, files) {
  const url = `${API}/core/weekly/${challengeId}/submit`;
  if (!files.length) return axios.post(url, { answer }, { headers: headers() });
  const form = new FormData();
  form.append("answer", answer);
  files.forEach((file) => form.append("files", file));
  return axios.post(url + "-with-files", form, { headers: headers() });
}

function PictureGroup({ week, purpose, title, note, onChange, sq }) {
  const pictures = week[purpose + "_pictures"] || [];
  const input = useRef(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const run = async (action) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      const detail = failure.response?.data?.detail;
      setError(typeof detail === "string" ? detail : sq ? "Figura nuk u ruajt. Provo përsëri." : "The picture could not be saved. Please retry.");
    } finally {
      await onChange();
      setBusy(false);
    }
  };
  const add = (event) => {
    const chosen = [...event.target.files];
    event.target.value = "";
    if (chosen.length) run(async () => {
      for (const file of chosen) {
        const form = new FormData();
        form.append("purpose", purpose);
        form.append("file", file);
        await axios.post(`${API}/core/weekly/admin/${week.id}/pictures`, form, { headers: headers() });
      }
    });
  };
  const remove = (id) => run(() => axios.delete(`${API}/core/weekly/admin/pictures/${id}`, { headers: headers() }));
  return <div className="weekly-picture-group">
    <h3>{title}</h3>
    <p className="route-note">{note}</p>
    {pictures.length > 0 && <div className="weekly-figures">{pictures.map((picture, index) => <figure key={picture.id}>
      <PrivateFile file={picture} sq={sq} label={`${title} ${index + 1}`} />
      <button type="button" className="route-text-button route-text-button--danger" disabled={busy} aria-label={`${sq ? "Hiq" : "Remove"} ${picture.name}`} onClick={() => remove(picture.id)}>{sq ? "Hiq" : "Remove"}</button>
    </figure>)}</div>}
    <input ref={input} type="file" hidden multiple accept={PICTURES} aria-label={title} onChange={add} />
    <button type="button" className="route-button route-button--line" disabled={busy || !week.accepts_files || pictures.length >= MAX_FILES} onClick={() => input.current.click()}>{busy ? (sq ? "Duke ruajtur…" : "Saving…") : (sq ? "Shto figurë" : "Add picture")}</button>
    {error && <p role="alert">{error}</p>}
  </div>;
}

/** Staff add drawings to a week at any time; each group appears together with its text. */
export function WeeklyPictures({ week, onChange, sq }) {
  return <section className="weekly-pictures">
    <PictureGroup week={week} purpose="problem" onChange={onChange} sq={sq} title={sq ? "Figurat e problemit" : "Pictures of the problem"} note={sq ? "Shfaqen kur hapet java." : "They appear when the week opens."} />
    <PictureGroup week={week} purpose="solution" onChange={onChange} sq={sq} title={sq ? "Figurat e zgjidhjes" : "Pictures of the solution"} note={sq ? "Shfaqen kur publikohen rezultatet." : "They appear when the results are published."} />
    {!week.accepts_files && <p className="route-note">{sq ? "Ngarkimi i skedarëve nuk është aktiv në server." : "File storage is not active on the server."}</p>}
  </section>;
}
