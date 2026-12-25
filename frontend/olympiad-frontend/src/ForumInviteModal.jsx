import React, { useEffect, useState } from "react";
import Dialog from "./components/Dialog";
import { UserAvatar } from "./components/problem-detail/commentUi";
import { useToast } from "./components/ToastProvider";
import { useLanguage } from "./context/LanguageContext";
import { forumRequest } from "./forums";
import "./Forums.css";

/** Finds members by username and invites the chosen ones to a forum. */
export default function ForumInviteModal({ forumId, onClose, onInvite }) {
  const { lang } = useLanguage();
  const t = (sq, en) => (lang === "sq" ? sq : en);
  const { showToast } = useToast();
  const [tab, setTab] = useState("all");
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState(null);
  const [chosen, setChosen] = useState([]);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const text = query.trim();
    if (!text && tab === "all") { setUsers(null); return undefined; }
    let active = true;
    const timer = setTimeout(() => {
      forumRequest("get", `/${forumId}/invite-users?search=${encodeURIComponent(text)}&tab=${tab}`)
        .then((data) => { if (active) setUsers(data.users || []); })
        .catch(() => { if (active) setUsers([]); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [forumId, query, tab]);

  const toggle = (id) => setChosen((ids) => (ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]));
  const invite = async (event) => {
    event.preventDefault();
    setSending(true);
    const results = await Promise.allSettled(chosen.map((id) => forumRequest("post", `/${forumId}/invite`, { forum_id: Number(forumId), invitee_id: id })));
    setSending(false);
    const failedIds = chosen.filter((_, index) => results[index].status === "rejected");
    const sent = chosen.length - failedIds.length;
    if (sent) { showToast(sent === 1 ? t("U dërgua 1 ftesë.", "1 invitation sent.") : t(`U dërguan ${sent} ftesa.`, `${sent} invitations sent.`), "success"); onInvite?.(); }
    if (failedIds.length) { setChosen(failedIds); showToast(t("Disa ftesa nuk u dërguan.", "Some invitations were not sent."), "error"); }
    else onClose();
  };
  return <Dialog title={t("Fto anëtarë", "Invite members")} onClose={onClose}>
    <form className="route-form" onSubmit={invite}>
      <label className="route-field">{t("Emri i përdoruesit", "Username")}<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} autoComplete="off" /></label>
      <div className="route-tabs">
        {[["all", t("Të gjithë", "Everyone")], ["following", t("Ata që ndjek", "People you follow")], ["followers", t("Ndjekësit", "Your followers")]].map(([id, label]) =>
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>)}
      </div>
      {!users ? <p className="route-note">{t("Shkruaj një emër për të gjetur anëtarë.", "Type a name to find members.")}</p>
        : !users.length ? <p role="status">{t("Nuk u gjet asnjë anëtar.", "No members found.")}</p>
          : <ul className="route-rows invite-list">{users.map((user) => {
            const taken = user.is_member || user.has_pending_invitation;
            return <li key={user.id}><label className="route-check"><input type="checkbox" checked={chosen.includes(user.id)} disabled={taken} onChange={() => toggle(user.id)} />
              <UserAvatar user={user} size={36} /><span>{user.username}{taken && <small>{user.is_member ? t("Është anëtar", "Already a member") : t("Është ftuar", "Already invited")}</small>}</span></label></li>;
          })}</ul>}
      <div className="route-actions"><button type="submit" className="route-button" disabled={!chosen.length || sending}>{t("Dërgo ftesat", "Send invitations")}{chosen.length > 0 && ` (${chosen.length})`}</button></div>
    </form>
  </Dialog>;
}
