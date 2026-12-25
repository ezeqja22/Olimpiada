import React, { useState } from "react";
import axios from "axios";
import { API, authHeaders } from "./catalogue";
import { forumRequest, problemText } from "./forums";
import Dialog from "./components/Dialog";
import ImageUpload from "./components/ImageUpload";
import { ProblemFields } from "./components/ProblemFields";
import VisualMathEditor from "./components/VisualMathEditor";
import { useToast } from "./components/ToastProvider";
import { useLanguage } from "./context/LanguageContext";

/** Adds a problem to a forum and announces it in the discussion. */
export default function ForumProblemModal({ forumId, onClose, onCreated }) {
  const { lang } = useLanguage();
  const t = (sq, en) => (lang === "sq" ? sq : en);
  const { showToast } = useToast();
  const [data, setData] = useState({ title: "", description: "", subject: "", level: "", competition_level: "", year: "" });
  const [tags, setTags] = useState([""]);
  const [images, setImages] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    if (!data.title.trim() || !data.description.trim() || !data.subject) {
      setError(t("Plotëso titullin, lëndën dhe tekstin.", "Please fill in the title, subject and statement."));
      return;
    }
    setSaving(true);
    setError("");
    let problem;
    try {
      problem = await forumRequest("post", `/${forumId}/problems`, {
        ...data,
        level: data.level || "Any Level",
        competition_level: data.competition_level || null,
        year: data.year ? parseInt(data.year, 10) : null,
        tags: tags.map((tag) => tag.trim()).filter(Boolean).join(", "),
      });
    } catch (failure) {
      setError(problemText(failure, lang, "Problemi nuk u shtua. Provo përsëri.", "The problem was not added. Please try again."));
      setSaving(false);
      return;
    }
    try {
      for (const image of images) {
        const form = new FormData();
        form.append("file", image.file);
        await axios.post(`${API}/auth/problems/${problem.id}/images`, form, { headers: authHeaders() });
      }
    } catch {
      showToast(t("Problemi u shtua, por disa figura nuk u ngarkuan. Mund t’i shtosh duke ndryshuar problemin.", "The problem was added, but some figures were not uploaded. You can add them by editing the problem."), "error");
    }
    await forumRequest("post", `/${forumId}/messages`, { content: `Posted a new problem: ${data.title}`, message_type: "problem", problem_id: problem.id })
      .catch(() => showToast(t("Problemi u shtua, por nuk u njoftua në diskutim.", "The problem was added, but not announced in the discussion."), "error"));
    onCreated?.();
    onClose();
  };
  return <Dialog wide title={t("Shto një problem në forum", "Add a problem to the forum")} onClose={() => { if (!saving) onClose(); }}>
    <form className="route-form problem-form-page" onSubmit={submit}>
      <label className="route-field">{t("Titulli", "Title")}<input value={data.title} onChange={(event) => setData({ ...data, title: event.target.value })} required /></label>
      <div><span className="route-field">{t("Teksti i problemit", "Problem statement")}</span>
        <VisualMathEditor value={data.description} onChange={(description) => setData((current) => ({ ...current, description }))} minHeight={150} /></div>
      <ProblemFields idPrefix="forum-problem" data={data} onChange={(name, value) => setData({ ...data, [name]: value })} tags={tags}
        onTagChange={(index, value) => setTags(tags.map((tag, position) => (position === index ? value : tag)))}
        onAddTag={() => setTags([...tags, ""])} onRemoveTag={(index) => setTags(tags.filter((_, position) => position !== index))} />
      <ImageUpload images={images} onImagesChange={setImages} maxImages={10} />
      {error && <p className="route-error" role="alert">{error}</p>}
      <div className="route-actions"><button type="submit" className="route-button" disabled={saving}>{saving ? t("Duke u shtuar…", "Adding…") : t("Shto problemin", "Add problem")}</button>
        <button type="button" className="route-button route-button--line" onClick={onClose} disabled={saving}>{t("Anulo", "Cancel")}</button></div>
    </form>
  </Dialog>;
}
