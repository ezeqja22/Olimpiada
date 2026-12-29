import React from "react";
import { useLanguage } from "../context/LanguageContext";
import { dateTime, timeAgo, utcMillis } from "../dates";
import { noticeKind, noticeText, notificationTarget } from "../notices";

const ANSWERS = { accepted: ["E pranove.", "You accepted."], declined: ["E refuzove.", "You declined."], expired: ["Ftesa ka skaduar.", "The invitation has expired."] };

/** One notification, in the panel behind the bell and on the full page. */
export default function NoticeLine({ line, onOpen, onAnswer }) {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const { text, detail } = noticeText(line, lang);
  const { score, out_of: outOf, due_at: due } = line.data || {};
  const content = <>
    <span className="notice__text">{text}{!line.is_read && <span className="visually-hidden">, {t("e palexuar", "unread")}</span>}</span>
    {score != null && <span className="notice__score">{score} <small>{t("nga", "out of")} {outOf}</small></span>}
    {detail && <span className="notice__detail">{detail}</span>}
    {due && <span className="notice__detail">{t("Afati", "Due")}: {dateTime(utcMillis(due), lang)}</span>}
    <time dateTime={line.created_at}>{timeAgo(line.created_at, lang)}</time>
  </>;
  const classes = ["notice", noticeKind(line) !== "community" && "notice--major", !line.is_read && "is-unread"];
  return <li className={classes.filter(Boolean).join(" ")}>
    {notificationTarget(line) || !line.is_read ? <button type="button" className="notice__open" onClick={() => onOpen(line)}>{content}</button> : <div className="notice__open">{content}</div>}
    {line.answer === "pending" ? <div className="notice__answers">
      <button type="button" onClick={() => onAnswer(line, true)}>{t("Prano", "Accept")}</button>
      <button type="button" onClick={() => onAnswer(line, false)}>{t("Refuzo", "Decline")}</button>
    </div> : ANSWERS[line.answer] && <p className="notice__answered">{t(...ANSWERS[line.answer])}</p>}
  </li>;
}
