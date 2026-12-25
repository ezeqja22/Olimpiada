import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LevelPeak } from "./Landscape";
import { UserAvatar } from "./problem-detail/commentUi";
import { useConfirm } from "./ConfirmProvider";
import MathRenderer from "../MathRenderer";
import { textKey } from "../catalogue";
import { shortDate } from "../dates";
import { forumRequest, roleNames } from "../forums";
import { useForumActions, useText } from "../hooks/useForum";
import { subjects, subjectLabel } from "../navigation";
import { getDisplayName } from "../utils";

export function Problems({ problems, forumId }) {
  const { lang, t } = useText();
  const blank = { subject: "", level: "", year: "", tag: "" };
  const [filters, setFilters] = useState(blank);
  const [order, setOrder] = useState("newest");
  if (!problems) return <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>;
  if (!problems.length) return <p>{t("Ende nuk ka probleme. Shtoji nga diskutimi, me butonin “Problem”.", "No problems yet. Add them from the discussion with the “Problem” button.")}</p>;
  const field = (name) => ({ value: filters[name], onChange: (event) => setFilters({ ...filters, [name]: event.target.value }) });
  const visible = problems.filter((problem) => (!filters.subject || problem.subject === filters.subject)
    && textKey(problem.level).includes(textKey(filters.level)) && (!filters.year || String(problem.year) === filters.year)
    && textKey(problem.tags).includes(textKey(filters.tag)));
  if (order === "oldest") visible.reverse();
  return <>
    {problems.length > 5 && <div className="forum-filters">
      <label className="route-field">{t("Lënda", "Subject")}<select {...field("subject")}><option value="">{t("Të gjitha", "All")}</option>{subjects.map((subject) => <option key={subject} value={subject}>{subjectLabel(subject, lang)}</option>)}</select></label>
      <label className="route-field">{t("Niveli", "Level")}<input {...field("level")} /></label>
      <label className="route-field">{t("Viti", "Year")}<input type="number" {...field("year")} /></label>
      <label className="route-field">{t("Tema", "Topic")}<input {...field("tag")} /></label>
      <label className="route-field">{t("Renditja", "Order")}<select value={order} onChange={(event) => setOrder(event.target.value)}><option value="newest">{t("Më të rejat", "Newest first")}</option><option value="oldest">{t("Më të vjetrat", "Oldest first")}</option></select></label>
    </div>}
    {visible.length ? <ul className="route-rows">{visible.map((problem) => <li key={problem.id} className="forum-problem">
      <LevelPeak level={problem.competition_level} />
      <div><h3><Link to={`/problem/${problem.id}?from=forum&forumId=${forumId}`}><MathRenderer text={problem.title} /></Link></h3>
        <div className="forum-problem__text"><MathRenderer text={problem.description} /></div>
        <p className="route-note">{[subjectLabel(problem.subject, lang), problem.level !== "Any Level" && problem.level, problem.year, getDisplayName(problem.author?.username, lang), shortDate(problem.created_at, lang)].filter(Boolean).join(", ")}</p></div>
    </li>)}</ul> : <p>{t("Asnjë problem nuk përputhet me këto filtra.", "No problems match these filters.")} <button type="button" className="route-text-button" onClick={() => setFilters(blank)}>{t("Hiqi filtrat", "Clear filters")}</button></p>}
  </>;
}

export function Members({ members, forumId, can, manages, currentUser, onChange }) {
  const { lang, t } = useText();
  const { confirm } = useConfirm();
  const attempt = useForumActions();
  const setRole = async (member, role) => {
    if (await attempt(() => forumRequest("post", `/${forumId}/members/${member.id}/assign-role`, { role }), "Roli nuk u ndryshua.", "The role could not be changed.")) onChange();
  };
  const remove = async (member, ban) => {
    const name = getDisplayName(member.user?.username, lang);
    const accepted = await confirm(ban
      ? { title: t(`Ta përjashtosh ${name}?`, `Ban ${name}?`), message: t("Nuk do të mund të hyjë më në forum derisa ta lejosh përsëri.", "They cannot enter the forum again until you allow it."), confirmText: t("Përjashto", "Ban"), cancelText: t("Anulo", "Cancel") }
      : { title: t(`Ta heqësh ${name} nga forumi?`, `Remove ${name} from the forum?`), message: t("Mund të bashkohet përsëri më vonë.", "They can join again later."), confirmText: t("Hiqe", "Remove"), cancelText: t("Anulo", "Cancel") });
    if (!accepted) return;
    if (await attempt(() => forumRequest(ban ? "post" : "delete", `/${forumId}/members/${member.id}${ban ? "/ban" : ""}`), "Anëtari nuk u hoq.", "The member could not be removed.")) onChange();
  };
  return <ul className="route-rows">{members.map((member) => {
    const name = getDisplayName(member.user?.username, lang), changeable = member.role !== "creator" && member.user_id !== currentUser?.id;
    return <li key={member.id} className="forum-member">
      <UserAvatar user={member.user} size={42} />
      <div><strong>{name}</strong><span className="route-note">{t("Që nga", "Since")} {shortDate(member.joined_at, lang)}</span></div>
      {manages && changeable ? <select aria-label={`${t("Roli i", "Role of")} ${name}`} value={member.role} onChange={(event) => setRole(member, event.target.value)}>
        {["member", "helper", "moderator"].map((role) => <option key={role} value={role}>{roleNames[role][lang]}</option>)}</select>
        : <span>{(roleNames[member.role] || roleNames.member)[lang]}</span>}
      {changeable && can("kick") && (manages || member.role !== "moderator") && <button type="button" className="route-text-button" onClick={() => remove(member, false)}>{t("Hiqe", "Remove")}</button>}
      {changeable && manages && <button type="button" className="route-text-button route-text-button--danger" onClick={() => remove(member, true)}>{t("Përjashto", "Ban")}</button>}
    </li>;
  })}</ul>;
}

export function Banned({ forumId, onChange }) {
  const { lang, t } = useText();
  const attempt = useForumActions();
  const [members, setMembers] = useState(null);
  const load = useCallback(() => forumRequest("get", `/${forumId}/banned-members`).then(setMembers).catch(() => setMembers([])), [forumId]);
  useEffect(() => { load(); }, [load]);
  const allow = async (member) => {
    if (await attempt(() => forumRequest("post", `/${forumId}/members/${member.id}/unban`), "Anëtari nuk u lejua.", "The member could not be allowed back.")) { load(); onChange(); }
  };
  if (!members) return <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>;
  if (!members.length) return <p>{t("Askush nuk është përjashtuar.", "Nobody is banned.")}</p>;
  return <ul className="route-rows">{members.map((member) => <li key={member.id} className="forum-member">
    <UserAvatar user={member.user} size={42} /><div><strong>{getDisplayName(member.user?.username, lang)}</strong></div>
    <button type="button" className="route-text-button" onClick={() => allow(member)}>{t("Lejo përsëri", "Allow back")}</button>
  </li>)}</ul>;
}
