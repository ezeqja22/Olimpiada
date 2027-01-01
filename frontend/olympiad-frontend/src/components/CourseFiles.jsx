import React, { useRef, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { canPreview, discardFile, fileSize, megabytes, openFile, uploadFile } from "../courseFiles";

/** The files of a material, for reading. */
export function FileList({ files }) {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "en" ? en : sq);
  const [busy, setBusy] = useState(null), [error, setError] = useState("");
  if (!files?.length) return null;
  const open = async (file, preview) => {
    setBusy(file.id);
    setError("");
    try {
      await openFile(file, preview);
    } catch {
      setError(t("Skedari nuk u hap. Provo përsëri.", "The file could not be opened. Try again."));
    } finally {
      setBusy(null);
    }
  };
  return <section className="course-files" aria-label={t("Skedarët", "Files")}>
    <ul className="route-rows">{files.map((file) => <li key={file.id}>
      <p><strong>{file.name}</strong><span className="route-note">{fileSize(file.size, lang)}</span></p>
      <div className="route-actions">
        {canPreview(file) && <button type="button" className="route-button" disabled={busy !== null} aria-label={t("Hap", "Open") + " " + file.name} onClick={() => open(file, true)}>{t("Hap", "Open")}</button>}
        <button type="button" className="route-button route-button--line" disabled={busy !== null} aria-label={t("Shkarko", "Download") + " " + file.name} onClick={() => open(file, false)}>{t("Shkarko", "Download")}</button>
      </div>
    </li>)}</ul>
    {busy !== null && <p role="status">{t("Duke hapur skedarin…", "Opening the file…")}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}

/** Choose files and send them at once; the material keeps the list. */
export function FileUpload({ files, onChange, limits, onBusy, homework = false, disabled = false }) {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "en" ? en : sq);
  const input = useRef(null), [sending, setSending] = useState(null), [errors, setErrors] = useState([]);
  const enabled = limits?.enabled;
  const label = homework ? t("Detyrat e leksionit (opsionale)", "Lesson homework (optional)") : t("Skedarët", "Files");
  const reason = (status) => ({
    413: t(`është mbi ${megabytes(limits.file_bytes)} MB`, `is over ${megabytes(limits.file_bytes)} MB`),
    415: t("nuk është i një lloji të pranuar", "is not an accepted type"),
    429: t("nuk u ngarkua: shumë ngarkime njëherësh, provo më vonë", "was not uploaded: too many uploads, try later"),
    503: t("nuk u ngarkua: shërbimi i ruajtjes nuk është i disponueshëm; provo përsëri ose kontakto administratorin", "was not uploaded: file storage is unavailable; try again or contact the administrator"),
  }[status] || t("nuk u ngarkua, provo përsëri", "was not uploaded, try again"));
  const choose = async (event) => {
    const chosen = [...event.target.files];
    event.target.value = "";
    let kept = files;
    const failed = [];
    onBusy(true);
    for (const file of chosen) {
      if (kept.length >= limits.files) {
        failed.push(t(`Mund të shtosh deri në ${limits.files} skedarë.`, `You can add up to ${limits.files} files.`));
        break;
      }
      if (file.size > limits.file_bytes) {
        failed.push(`${file.name} ${reason(413)}.`);
        continue;
      }
      setSending({ name: file.name, percent: 0 });
      try {
        kept = [...kept, await uploadFile(file, (percent) => setSending({ name: file.name, percent }))];
        onChange(kept);
      } catch (error) {
        failed.push(`${file.name} ${reason(error.response?.status)}.`);
      }
    }
    setSending(null);
    setErrors(failed);
    onBusy(false);
  };
  const remove = (file) => {
    onChange(files.filter((other) => other.id !== file.id));
    // Files of a saved material are left alone until the change is saved.
    if (!file.saved) discardFile(file.id);
  };
  return <div className="course-upload" role="group" aria-label={label}>
    <strong>{label}</strong>
    <input ref={input} type="file" multiple hidden accept={limits?.extensions?.join(",")} disabled={disabled || !!sending} aria-label={homework ? t("Zgjidh dokumentet e detyrës", "Choose homework files") : t("Zgjidh skedarët", "Choose files")} onChange={choose} />
    <button type="button" className="route-button" disabled={disabled || !enabled || !!sending} onClick={() => input.current.click()}>{homework ? t("Ngarko dokumentet e detyrës", "Upload homework files") : t("Ngarko skedarë", "Upload files")}</button>
    {limits && <p className="route-note">{enabled
      ? t(`PDF, Word, PowerPoint, Excel ose foto, deri në ${megabytes(limits.file_bytes)} MB secili.`, `PDF, Word, PowerPoint, Excel or pictures, up to ${megabytes(limits.file_bytes)} MB each.`)
      : t("Ngarkimi i skedarëve nuk është aktiv ende.", "File upload is not available yet.")}</p>}
    {sending && <p role="status">{t("Duke ngarkuar", "Uploading")} {sending.name}, {sending.percent}%<progress max="100" value={sending.percent} aria-hidden="true" /></p>}
    {errors.map((text) => <p role="alert" key={text}>{text}</p>)}
    {!!files.length && <ul className="route-rows">{files.map((file) => <li key={file.id}><p><strong>{file.name}</strong><span className="route-note">{fileSize(file.size, lang)}</span></p>
      <button type="button" className="route-text-button route-text-button--danger" aria-label={t("Hiq", "Remove") + " " + file.name} disabled={disabled || !!sending} onClick={() => remove(file)}>{t("Hiq", "Remove")}</button></li>)}</ul>}
  </div>;
}
