import React, { useState } from "react";
import axios from "axios";
import { API, authHeaders } from "./catalogue";
import Dialog from "./components/Dialog";
import { useLanguage } from "./context/LanguageContext";
import { useFeatureSettings } from "./hooks/useFeatureSettings";
import { useToast } from "./components/ToastProvider";
import { getDisplayName } from "./utils";

const categories = [
  ["harassment", "Ngacmim, kërcënim ose sulm personal", "Harassment, threats or personal attacks"],
  ["spam", "Spam ose përsëritje e padëshiruar", "Spam or unwanted repetition"],
  ["inappropriate", "Përmbajtje e papërshtatshme ose fyese", "Inappropriate or offensive content"],
  ["copyright", "Shkelje e të drejtës së autorit", "Copyright violation"],
  ["fake", "Informacion i rremë ose çorientues", "False or misleading information"],
  ["other", "Tjetër", "Something else"],
];
const targets = {
  comment: { sq: "Raporto komentin", en: "Report comment", field: "comment_id" },
  message: { sq: "Raporto mesazhin", en: "Report message", field: "message_id" },
  user: { sq: "Raporto anëtarin", en: "Report member", field: "user_id" },
};

/** Sends a report about a comment, a message or a member to the site's moderators. */
export default function ReportModal({ isOpen, onClose, reportType, targetId, targetUser }) {
  const { lang } = useLanguage();
  const t = (sq, en) => (lang === "sq" ? sq : en);
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [sending, setSending] = useState(false);
  const { checkFeatureEnabled } = useFeatureSettings();
  const { showToast } = useToast();
  if (!isOpen) return null;

  const target = targets[reportType] || targets.message;
  const submit = async (event) => {
    event.preventDefault();
    if (sending) return;
    if (!checkFeatureEnabled("reports_enabled")) {
      showToast(t("Raportimet janë mbyllur përkohësisht.", "Reports are closed for now."), "error");
      return;
    }
    setSending(true);
    try {
      await axios.post(`${API}/auth/reports/${reportType}`, { [target.field]: targetId, category, description: description.trim() }, { headers: authHeaders() });
      showToast(t("Raportimi u dërgua. Moderatorët do ta shqyrtojnë.", "Your report was sent. The moderators will review it."), "success");
      setCategory("");
      setDescription("");
      onClose();
    } catch (error) {
      const detail = error.response?.data?.detail;
      showToast(lang === "en" && typeof detail === "string" ? detail : t("Raportimi nuk u dërgua. Provo përsëri.", "The report was not sent. Please try again."), "error");
    } finally {
      setSending(false);
    }
  };
  return <Dialog title={target[lang]} onClose={onClose}>
    <form className="route-form" onSubmit={submit}>
      {targetUser && <p>{reportType === "user" ? t("Anëtari", "Member") : t("Shkruar nga", "From")} <strong>{getDisplayName(targetUser.username, lang)}</strong></p>}
      <label className="route-field">{t("Arsyeja", "Reason")}<select value={category} onChange={(event) => setCategory(event.target.value)} required>
        <option value="">{t("Zgjidh arsyen", "Choose a reason")}</option>
        {categories.map(([value, sq, en]) => <option key={value} value={value}>{t(sq, en)}</option>)}</select></label>
      <label className="route-field">{t("Çfarë ndodhi?", "What happened?")}<textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={4} required /></label>
      <div className="route-actions"><button type="submit" className="route-button" disabled={sending || !description.trim()}>{t("Dërgo raportimin", "Send report")}</button>
        <button type="button" className="route-button route-button--line" onClick={onClose}>{t("Anulo", "Cancel")}</button></div>
    </form>
  </Dialog>;
}
