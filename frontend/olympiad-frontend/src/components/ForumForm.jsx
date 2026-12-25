import React, { useState } from "react";
import Dialog from "./Dialog";
import { useLanguage } from "../context/LanguageContext";
import { subjects, subjectLabel } from "../navigation";

/** Creates a forum, or changes the given one. `onSave` gets the fields and may throw to keep the dialog open. */
export default function ForumForm({ forum, onSave, onClose }) {
  const { lang } = useLanguage();
  const t = (sq, en) => (lang === "sq" ? sq : en);
  const [data, setData] = useState({
    title: forum?.title || "", description: forum?.description || "", is_private: forum?.is_private || false,
    subject: forum?.subject || "", level: forum?.level || "", tags: forum?.tags || "",
  });
  const [saving, setSaving] = useState(false);
  const field = (name) => ({ value: data[name], onChange: (event) => setData({ ...data, [name]: event.target.value }) });
  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    const tags = data.tags.split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 5).join(", ");
    try { await onSave({ ...data, tags }); } finally { setSaving(false); }
  };
  return <Dialog title={forum ? t("Ndrysho forumin", "Edit forum") : t("Krijo forum", "Create forum")} onClose={onClose}>
    <form className="route-form" onSubmit={submit}>
      <label className="route-field">{t("Emri i forumit", "Forum name")}<input {...field("title")} required placeholder={t("p.sh. Gjeometria e rrethit", "e.g. Circle geometry")} /></label>
      <label className="route-field">{t("Përshkrimi", "Description")}<textarea {...field("description")} rows={3} placeholder={t("Për çfarë do të flitet këtu?", "What will people talk about here?")} /></label>
      <div className="route-pair">
        <label className="route-field">{t("Lënda", "Subject")}<select {...field("subject")}><option value="">{t("Zgjidh lëndën", "Choose a subject")}</option>
          {subjects.map((subject) => <option key={subject} value={subject}>{subjectLabel(subject, lang)}</option>)}</select></label>
        <label className="route-field">{t("Niveli", "Level")}<input {...field("level")} placeholder={t("p.sh. Klasa 12, JBMO", "e.g. Grade 12, JBMO")} /></label>
      </div>
      <label className="route-field">{t("Deri në 5 tema, të ndara me presje", "Up to 5 topics, separated by commas")}<input {...field("tags")} placeholder={t("p.sh. algjebër, gjeometri", "e.g. algebra, geometry")} /></label>
      <label className="route-check"><input type="checkbox" checked={data.is_private} onChange={(event) => setData({ ...data, is_private: event.target.checked })} />
        <span>{t("Forum privat", "Private forum")}<small>{t("Anëtarët e rinj hyjnë vetëm me miratimin tënd.", "New members can enter only with your approval.")}</small></span></label>
      <div className="route-actions"><button type="submit" className="route-button" disabled={saving}>{forum ? t("Ruaj", "Save") : t("Krijo forumin", "Create forum")}</button>
        <button type="button" className="route-button route-button--line" onClick={onClose}>{t("Anulo", "Cancel")}</button></div>
    </form>
  </Dialog>;
}
