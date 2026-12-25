import React, { useEffect, useState } from "react";
import axios from "axios";
import { accountError } from "./accountText";
import { API, authHeaders } from "./catalogue";
import { AdminState, AdminStatus, ReasonDialog, useAdminText } from "./components/AdminKit";
import Dialog from "./components/Dialog";
import ModerationHistory from "./components/ModerationHistory";
import { useToast } from "./components/ToastProvider";
import { dateTime, utcMillis } from "./dates";
import { reasonLabel, reportStatus, reportTypeLabel } from "./reportText";

const staffRoles = ["admin", "super_admin", "moderator", "reviewer"];

/** Everything about one report: what was reported, the notes and the decision of the person who took it on. */
export default function ReportDetailsModal({ isOpen, onClose, reportId, currentUser, onReportUpdate }) {
  const { lang, t } = useAdminText();
  const { showToast } = useToast();
  const [report, setReport] = useState(null);
  const [failed, setFailed] = useState(false);
  const [notes, setNotes] = useState("");
  const [resolution, setResolution] = useState("");
  const [email, setEmail] = useState(null);
  const [history, setHistory] = useState(null);
  const [action, setAction] = useState(null);
  const [duration, setDuration] = useState("7");
  const [busy, setBusy] = useState(false);
  const config = { headers: authHeaders() };
  const target = report?.target_user;

  const load = async () => {
    setFailed(false);
    try {
      const { data } = await axios.get(`${API}/admin/reports/${reportId}`, config);
      setReport(data);
      setNotes(data.investigation_notes || "");
      setResolution(data.resolution || "");
    } catch {
      setFailed(true);
    }
  };
  useEffect(() => { if (isOpen && reportId) load(); }, [isOpen, reportId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!isOpen) return null;

  const failure = (error) => showToast(accountError(error, lang, "Veprimi dështoi. Provo përsëri.", "That did not work. Please try again."), "error");
  const run = async (request, sq, en) => {
    setBusy(true);
    try {
      await request();
      showToast(t(sq, en), "success");
      await load();
      onReportUpdate?.();
      return true;
    } catch (error) {
      failure(error);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const put = (path, data, sq, en) => run(() => axios.put(`${API}/admin/reports/${reportId}/${path}`, data, config), sq, en);
  const decide = (path, data, sq, en) => {
    if (resolution.trim()) return put(path, data, sq, en);
    return showToast(t("Shkruaj më parë vendimin.", "Write the decision first."), "error");
  };
  const moderate = async (reason) => {
    const chosen = action;
    setAction(null);
    await run(() => axios.post(`${API}/admin/users/${target.id}/${chosen}`, {
      reason, report_id: reportId, ...(chosen === "ban" && { duration: duration === "permanent" ? null : Number(duration) }),
    }, config), "Vendimi u ruajt.", "The decision was saved.");
  };
  const showHistory = async () => {
    if (history) { setHistory(null); return; }
    try {
      setHistory((await axios.get(`${API}/admin/users/${target.id}/moderation-history`, config)).data);
    } catch (error) {
      failure(error);
    }
  };
  const sendEmail = async () => {
    if (await run(() => axios.post(`${API}/admin/reports/${reportId}/send-email`, { email_content: email }, config), "Email-i u dërgua.", "The email was sent.")) setEmail(null);
  };
  const draft = () => t(
    `Përshëndetje ${report.reporter.username},\n\nE shqyrtuam raportimin tënd.\n\n${resolution}\n\nFaleminderit që na njoftove.\n\n${currentUser?.username || "Olimpiada"}`,
    `Hello ${report.reporter.username},\n\nWe have reviewed your report.\n\n${resolution}\n\nThank you for letting us know.\n\n${currentUser?.username || "Olimpiada"}`,
  );

  const title = t(`Raportimi ${reportId}`, `Report ${reportId}`);
  if (!report) return <Dialog title={title} onClose={onClose}>
    <AdminState loading={!failed} onRetry={load} error={failed && t("Raportimi nuk u ngarkua.", "The report could not be loaded.")} />
  </Dialog>;

  const mine = report.assigned_to === currentUser?.username;
  const canTake = !report.assigned_to && report.status === "pending" && staffRoles.includes(currentUser?.role);
  const reviewing = mine && report.status === "under_review";
  const actions = {
    warn: [t("Paralajmëro anëtarin", "Warn member"), t("Anëtari njoftohet dhe lexon arsyen.", "The member is told the reason.")],
    ban: [t("Blloko anëtarin", "Ban member"), t("Anëtari nuk hyn dot më deri në fund të bllokimit.", "The member cannot sign in until the ban ends.")],
    deactivate: [t("Çaktivizo llogarinë", "Deactivate account"), t("Llogaria mbetet e mbyllur derisa ta aktivizosh ti.", "The account stays closed until you activate it.")],
    unban: [t("Zhblloko anëtarin", "Unban member"), t("Anëtari hyn përsëri menjëherë.", "The member can sign in again at once.")],
  };

  return <>
    <Dialog title={title} onClose={onClose} wide>
      <div className="admin-report">
        <dl>{[
          [t("Statusi", "Status"), <AdminStatus tone={report.status === "pending" ? "wait" : undefined}>{reportStatus(report.status, t)}</AdminStatus>],
          [t("Arsyeja", "Reason"), reasonLabel(report.reason, t)],
          [t("Lloji", "Type"), reportTypeLabel(report.report_type, t)],
          [t("Anëtari i raportuar", "Reported member"), target?.username || t("Llogaria ose përmbajtja nuk ekziston më", "The account or content no longer exists")],
          [t("Raportoi", "Reported by"), report.reporter.username],
          [t("Raportuar", "Reported"), dateTime(utcMillis(report.created_at), lang)],
          [t("E shqyrton", "Reviewed by"), report.assigned_to || t("Askush ende", "Nobody yet")],
        ].map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
        {report.content?.text && <section><h3>{t("Përmbajtja e raportuar", "Reported content")}</h3>
          <blockquote>{report.content.text}</blockquote>
          {report.content.link && <a href={report.content.link} target="_blank" rel="noreferrer">{t("Hape në faqe", "Open on the site")}</a>}</section>}
        {report.description && <section><h3>{t("Çfarë shkroi raportuesi", "What the reporter wrote")}</h3><p>{report.description}</p></section>}

        {canTake && <div className="route-actions"><button type="button" className="route-button" disabled={busy}
          onClick={() => put("assign", {}, "Raportimi është tani i yti.", "This report is now yours.")}>{t("Merre përsipër", "Take this report")}</button></div>}
        {!mine && report.assigned_to && report.status === "under_review" && <p className="route-note">{t(`Vetëm ${report.assigned_to} mund të vendosë për këtë raportim.`, `Only ${report.assigned_to} can decide on this report.`)}</p>}

        {mine && target && <section><h3>{t("Anëtari", "The member")}</h3>
          <div className="admin-actions">
            {reviewing && ["warn", target.is_banned ? "unban" : "ban", "deactivate"].map((key) => <button key={key} type="button" className="route-text-button" disabled={busy} onClick={() => setAction(key)}>{actions[key][0]}</button>)}
            <button type="button" className="route-text-button" aria-expanded={!!history} onClick={showHistory}>{t("Historiku i anëtarit", "Member history")}</button>
          </div>
          {history && <ModerationHistory data={history} />}
        </section>}

        {mine && <form className="route-form" onSubmit={(event) => { event.preventDefault(); put("investigation-notes", { notes }, "Shënimet u ruajtën.", "The notes were saved."); }}>
          <label className="route-field">{t("Shënime për moderatorët", "Notes for moderators")}<textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
          <div><button type="submit" className="route-text-button" disabled={busy}>{t("Ruaj shënimet", "Save notes")}</button></div>
        </form>}

        {reviewing && <section className="route-form">
          <label className="route-field">{t("Vendimi", "Decision")}<textarea rows={3} value={resolution} onChange={(event) => setResolution(event.target.value)} /></label>
          <div className="route-actions">
            <button type="button" className="route-button" disabled={busy} onClick={() => decide("resolve", { resolution }, "Raportimi u mbyll.", "The report is resolved.")}>{t("Mbylle si të zgjidhur", "Mark as resolved")}</button>
            <button type="button" className="route-button route-button--line" disabled={busy} onClick={() => decide("dismiss", { reason: resolution }, "Raportimi u hodh poshtë.", "The report is dismissed.")}>{t("Hidhe poshtë", "Dismiss")}</button>
          </div>
        </section>}
        {!reviewing && report.resolution && <section><h3>{t("Vendimi", "Decision")}</h3><p>{report.resolution}</p></section>}

        {mine && report.status === "resolved" && !report.email_sent && (email === null
          ? <div className="route-actions"><button type="button" className="route-button route-button--line" onClick={() => setEmail(draft())}>{t("Shkruaji raportuesit", "Write to the reporter")}</button></div>
          : <form className="route-form" onSubmit={(event) => { event.preventDefault(); sendEmail(); }}>
            <label className="route-field">{t(`Email për ${report.reporter.username}`, `Email to ${report.reporter.username}`)}<textarea rows={9} required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
            <div className="route-actions"><button type="submit" className="route-button" disabled={busy}>{t("Dërgo email-in", "Send email")}</button>
              <button type="button" className="route-button route-button--line" onClick={() => setEmail(null)}>{t("Anulo", "Cancel")}</button></div>
          </form>)}
        {report.email_sent && <section><h3>{t("Email-i për raportuesin", "Email to the reporter")}</h3><p className="route-note">{dateTime(utcMillis(report.email_sent_at), lang)}</p><p>{report.email_content}</p></section>}
      </div>
    </Dialog>
    {action && <ReasonDialog title={actions[action][0]} text={actions[action][1]} confirm={actions[action][0]} danger={action !== "unban"} busy={busy} onClose={() => setAction(null)} onConfirm={moderate}>
      {action === "ban" && <label className="route-field">{t("Sa zgjat bllokimi", "Length of the ban")}<select value={duration} onChange={(event) => setDuration(event.target.value)}>
        {[["1", "1 ditë", "1 day"], ["2", "2 ditë", "2 days"], ["7", "1 javë", "1 week"], ["30", "1 muaj", "1 month"], ["365", "1 vit", "1 year"], ["permanent", "Përgjithmonë", "For good"]].map(([value, sq, en]) => <option key={value} value={value}>{t(sq, en)}</option>)}
      </select></label>}
    </ReasonDialog>}
  </>;
}
