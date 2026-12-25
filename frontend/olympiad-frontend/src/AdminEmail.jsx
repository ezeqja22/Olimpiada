import React, { useEffect, useState } from "react";
import axios from "axios";
import { AdminTemplates } from "./AdminExperience";
import { accountError } from "./accountText";
import { API, authHeaders } from "./catalogue";
import { AdminState, AdminStatus, AdminTable, useAdminText } from "./components/AdminKit";
import { useConfirm } from "./components/ConfirmProvider";
import Dialog from "./components/Dialog";
import { PublishingHeader } from "./components/PublishingWorkspace";
import { useToast } from "./components/ToastProvider";
import { shortDate, utcMillis } from "./dates";

const url = `${API}/admin/email/campaigns`;
const blank = { subject: "", content: "", target_audience: "all", target_user_ids: "" };
const audiences = (t) => ({
  all: t("Të gjithë anëtarët", "All members"), marketing_opt_in: t("Kush ka pranuar lajme", "Members who accept news"),
  users: t("Nxënësit", "Students"), teachers: t("Mësuesit", "Teachers"), moderators: t("Moderatorët", "Moderators"),
  admins: t("Administratorët", "Administrators"), specific: t("Anëtarë të caktuar", "Chosen members"),
});
const statusLabel = (status, t) => ({ draft: t("Pa dërguar", "Not sent"), sent: t("Dërguar", "Sent"), scheduled: t("Programuar", "Scheduled"), failed: t("Dështoi", "Failed") })[status] || status;

export default function AdminEmail() {
  const { lang, t } = useAdminText();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const [campaigns, setCampaigns] = useState(null);
  const [failed, setFailed] = useState(false);
  const [form, setForm] = useState(null);
  const [viewed, setViewed] = useState(null);
  const [busy, setBusy] = useState(false);
  const config = { headers: authHeaders() };

  const load = () => {
    setFailed(false);
    return axios.get(url, config).then(({ data }) => setCampaigns(data)).catch(() => setFailed(true));
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (request, sq, en) => {
    setBusy(true);
    try {
      const response = await request();
      showToast(typeof sq === "function" ? sq(response.data) : t(sq, en), "success");
      await load();
      return true;
    } catch (error) {
      showToast(accountError(error, lang, "Veprimi dështoi. Provo përsëri.", "That did not work. Please try again."), "error");
      load();
      return false;
    } finally {
      setBusy(false);
    }
  };
  const create = async (event) => {
    event.preventDefault();
    const ids = form.target_user_ids.split(",").map((id) => Number(id.trim())).filter((id) => Number.isInteger(id) && id > 0);
    if (await run(() => axios.post(url, { ...form, target_user_ids: ids }, config), "Email-i u ruajt. Nuk është dërguar ende.", "The email was saved. It has not been sent yet.")) setForm(null);
  };
  const send = async (campaign) => {
    if (await confirm({
      title: t("Ta dërgojmë email-in?", "Send this email?"),
      message: t(`"${campaign.subject}" shkon te ${campaign.recipient_count} anëtarë. Dërgimi nuk kthehet pas.`, `"${campaign.subject}" goes to ${campaign.recipient_count} members. This cannot be undone.`),
      confirmText: t("Dërgo", "Send"), variant: "success",
    })) run(() => axios.post(`${url}/${campaign.id}/send`, {}, config), (data) => t(`Email-i shkoi te ${data.successful_sends} anëtarë.`, `The email went to ${data.successful_sends} members.`));
  };
  const remove = async (campaign) => {
    if (await confirm({
      title: t("Ta fshijmë email-in?", "Delete this email?"), message: t(`"${campaign.subject}" fshihet përgjithmonë.`, `"${campaign.subject}" is deleted for good.`),
      confirmText: t("Fshi", "Delete"), variant: "danger",
    })) run(() => axios.delete(`${url}/${campaign.id}`, config), "Email-i u fshi.", "The email was deleted.");
  };
  const view = async (campaign) => {
    try {
      setViewed((await axios.get(`${url}/${campaign.id}`, config)).data);
    } catch (error) {
      showToast(accountError(error, lang, "Email-i nuk u ngarkua.", "The email could not be loaded."), "error");
    }
  };
  const field = (key) => ({ value: form[key], onChange: (event) => setForm({ ...form, [key]: event.target.value }) });
  const editable = (campaign) => ["draft", "failed"].includes(campaign.status);

  return <div className="publishing-workspace">
    <PublishingHeader title="Email" description={t("Shkruaj një email për anëtarët, kontrolloje dhe pastaj dërgoje.", "Write an email to members, check it, then send it.")} />
    <div className="route-actions admin-lead"><button type="button" className="route-button" onClick={() => setForm(blank)}>{t("Shkruaj një email", "Write an email")}</button></div>
    <AdminState loading={!campaigns && !failed} error={failed && t("Email-et nuk u ngarkuan.", "The emails could not be loaded.")} onRetry={load}
      empty={campaigns?.length === 0 && t("Nuk është shkruar ende asnjë email.", "No email has been written yet.")} />
    {campaigns?.length > 0 && <AdminTable label={t("Email-et", "Emails")}
      head={[t("Subjekti", "Subject"), t("Marrësit", "Recipients"), t("Statusi", "Status"), t("Shkroi", "Written by"), t("Data", "Date"), ""]}
      rows={campaigns.map((campaign) => ({ key: campaign.id, cells: [
        <strong>{campaign.subject}</strong>,
        <>{audiences(t)[campaign.target_audience] || campaign.target_audience}<small>{t(`${campaign.recipient_count} anëtarë`, `${campaign.recipient_count} members`)}</small></>,
        <AdminStatus tone={{ draft: "wait", failed: "bad" }[campaign.status]}>{statusLabel(campaign.status, t)}</AdminStatus>,
        campaign.created_by,
        shortDate(utcMillis(campaign.sent_at || campaign.created_at), lang),
        <div className="admin-actions">
          {editable(campaign) && <button type="button" className="route-text-button" disabled={busy} onClick={() => send(campaign)}>{campaign.status === "failed" ? t("Dërgo përsëri", "Send again") : t("Dërgo", "Send")}</button>}
          <button type="button" className="route-text-button" onClick={() => view(campaign)}>{t("Lexo", "Read")}</button>
          {editable(campaign) && <button type="button" className="route-text-button route-text-button--danger" disabled={busy} onClick={() => remove(campaign)}>{t("Fshi", "Delete")}</button>}
        </div>,
      ] }))} />}
    <details className="publishing-maintenance"><summary>{t("Modelet e njoftimeve", "Notification templates")}</summary><AdminTemplates /></details>

    {form && <Dialog title={t("Email i ri", "New email")} onClose={() => setForm(null)} wide>
      <form className="route-form" onSubmit={create}>
        <label className="route-field">{t("Subjekti", "Subject")}<input required maxLength={200} {...field("subject")} /></label>
        <label className="route-field">{t("Teksti", "Text")}<textarea required rows={9} {...field("content")} /></label>
        <label className="route-field">{t("Marrësit", "Recipients")}<select {...field("target_audience")}>{Object.entries(audiences(t)).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        {form.target_audience === "specific" && <label className="route-field">{t("Numrat e anëtarëve, të ndarë me presje", "Member numbers, separated by commas")}<input required inputMode="numeric" pattern="[0-9, ]+" placeholder="12, 35, 90" {...field("target_user_ids")} /></label>}
        <div className="route-actions"><button type="submit" className="route-button" disabled={busy}>{t("Ruaje pa e dërguar", "Save without sending")}</button>
          <button type="button" className="route-button route-button--line" onClick={() => setForm(null)}>{t("Anulo", "Cancel")}</button></div>
      </form>
    </Dialog>}
    {viewed && <Dialog title={viewed.subject} onClose={() => setViewed(null)} wide>
      <p className="route-note">{audiences(t)[viewed.target_audience] || viewed.target_audience}, {t(`${viewed.recipient_count} anëtarë`, `${viewed.recipient_count} members`)}. {statusLabel(viewed.status, t)}.</p>
      <p className="publishing-submission">{viewed.content}</p>
    </Dialog>}
  </div>;
}
