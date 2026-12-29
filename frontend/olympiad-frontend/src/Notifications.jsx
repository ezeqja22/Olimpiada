import React, { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useLanguage } from "./context/LanguageContext";
import { PeakScene } from "./components/Landscape";
import NoticeLine from "./components/NoticeLine";
import { byDay, noticeKind, notificationTarget, useNotices } from "./notices";
import "./components/NotificationBell.css";
import "./Notifications.css";

/** Every notification of the member. The bell shows only the latest. */
export default function Notifications() {
  const { lang } = useLanguage(), t = (sq, en) => (lang === "sq" ? sq : en);
  const navigate = useNavigate();
  const { lines, more, failed, load, loadMore, markRead, answer, markAll } = useNotices();
  useEffect(() => { load(); }, [load]);

  const open = (line) => {
    markRead(line);
    const target = notificationTarget(line);
    if (target) navigate(target);
  };
  const row = (line) => <NoticeLine key={line.id} line={line} onOpen={open} onAnswer={answer} />;
  const waiting = lines?.filter((line) => line.answer === "pending") || [];
  const rest = lines?.filter((line) => line.answer !== "pending") || [];
  const group = (title, kind, empty) => {
    const rows = rest.filter((line) => noticeKind(line) === kind);
    return <section>
      <h2>{title}</h2>
      {rows.length ? byDay(rows).map(([sq, en, items]) => <React.Fragment key={en}><h3>{t(sq, en)}</h3><ul>{items.map(row)}</ul></React.Fragment>) : <p>{empty}</p>}
    </section>;
  };
  const retry = failed && <p role="alert" className="notices-page__state">{t("Njoftimet nuk u ngarkuan.", "The notifications could not be loaded.")} <button type="button" className="route-text-button" onClick={() => (lines ? loadMore() : load())}>{t("Provo përsëri", "Try again")}</button></p>;

  return <main className="route-page notices-page">
    <header className="sun-head"><PeakScene />
      <div className="route-wrap">
        <h1>{t("Njoftimet", "Notifications")}</h1>
        <div className="notices-page__actions">
          {lines?.some((line) => !line.is_read) && <button type="button" className="route-text-button" onClick={markAll}>{t("Shëno të gjitha si të lexuara", "Mark all as read")}</button>}
          <Link className="route-text-button" to="/settings#notifications">{t("Zgjidh çfarë merr", "Choose what you get")}</Link>
        </div>
      </div>
    </header>
    {waiting.length > 0 && <section className="notices-page__waiting"><div className="route-wrap">
      <h2>{t("Pret përgjigjen tënde", "Waiting for your answer")}</h2><ul>{waiting.map(row)}</ul></div></section>}
    {!lines ? retry || <p role="status" className="notices-page__state">{t("Duke ngarkuar…", "Loading…")}</p> : <>
      <div className="notices-page__columns">
        <div>
          {rest.some((line) => noticeKind(line) === "staff") && group(t("Administrimi", "Administration"), "staff")}
          {group(t("Mësimi", "Learning"), "learning", t("Detyrat, rezultatet dhe problemi i javës do të dalin këtu.", "Homework, results and the weekly problem will show up here."))}
        </div>
        <div>{group(t("Komuniteti", "Community"), "community", t("Pëlqimet, komentet dhe ndjekësit e rinj do të dalin këtu.", "Likes, comments and new followers will show up here."))}</div>
      </div>
      {retry || (more && <div className="notices-page__more"><button type="button" className="route-button route-button--line" onClick={loadMore}>{t("Shfaq më të vjetrat", "Show older ones")}</button></div>)}
    </>}
  </main>;
}
