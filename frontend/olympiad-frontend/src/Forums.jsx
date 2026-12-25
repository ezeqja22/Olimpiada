import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import RoutePage from "./components/RoutePage";
import SitePageIntro from "./components/SitePageIntro";
import ForumForm from "./components/ForumForm";
import { CampScene, ForumRow } from "./components/ForumDirectory";
import ForumInviteModal from "./ForumInviteModal";
import SearchBar from "./SearchBar";
import { textKey } from "./catalogue";
import { forumRequest, isSiteStaff, problemText } from "./forums";
import { useAuth } from "./context/AuthContext";
import { useLanguage } from "./context/LanguageContext";
import { useFeatureSettings } from "./hooks/useFeatureSettings";
import { useToast } from "./components/ToastProvider";

const PAGE_SIZE = 20;
const words = (text) => textKey(text).split(",").map((word) => word.trim()).filter(Boolean);
const readFilters = (value) => { try { return JSON.parse(value) || {}; } catch { return {}; } };

/** Applies the search text and the filters of the search dialog. */
function matches(forum, query, filters) {
  const text = textKey([forum.title, forum.description, forum.subject, forum.level, forum.tags].join(" "));
  const tags = textKey(forum.tags);
  return text.includes(textKey(query).trim())
    && (!filters.subjects?.length || filters.subjects.includes(forum.subject))
    && (!filters.level || textKey(forum.level).includes(textKey(filters.level).trim()))
    && (!filters.tags || words(filters.tags).some((word) => tags.includes(word)));
}

export default function Forums() {
  const { lang } = useLanguage();
  const t = (sq, en) => (lang === "sq" ? sq : en);
  const { currentUser } = useAuth();
  const { showToast } = useToast();
  const { checkFeatureEnabled } = useFeatureSettings();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [forums, setForums] = useState(null);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [inviteTo, setInviteTo] = useState(null);

  const query = params.get("q") || "", filterText = params.get("filters");
  const tab = ["public", "private"].includes(params.get("tab")) ? params.get("tab") : "all";
  const change = (values) => setParams((current) => {
    const next = new URLSearchParams(current);
    next.delete("page");
    for (const [name, value] of Object.entries(values)) { if (value) next.set(name, value); else next.delete(name); }
    return next;
  }, { replace: true });

  const load = () => {
    setFailed(false);
    return forumRequest("get", "").then(setForums).catch(() => setFailed(true));
  };
  useEffect(() => { load(); }, []);

  const visible = useMemo(() => {
    const filters = filterText ? readFilters(filterText) : {};
    return (forums || []).filter((forum) => (tab === "all" || forum.is_private === (tab === "private")) && matches(forum, query, filters));
  }, [forums, tab, query, filterText]);
  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number(params.get("page")) || 1));
  const goTo = (number) => { change({ page: String(number) }); window.scrollTo({ top: 0 }); };
  const isOwn = (forum) => forum.creator_id === currentUser?.id;
  const mine = (forums || []).filter((forum) => forum.is_member || isOwn(forum));

  const act = async (call, success, sq, en) => {
    try {
      await call();
      if (success) showToast(success, "success");
      load();
    } catch (error) {
      showToast(problemText(error, lang, sq, en), "error");
    }
  };
  const create = async (data) => {
    try {
      const forum = await forumRequest("post", "", data);
      setCreating(false);
      if (forum.is_approved === false) { showToast(t("Forumi u krijua dhe pret miratimin.", "The forum was created and is waiting for approval."), "success"); load(); }
      else navigate(`/forum/${forum.id}`);
    } catch (error) {
      showToast(problemText(error, lang, "Forumi nuk u krijua. Kontrollo fushat dhe provo përsëri.", "The forum was not created. Please check the fields and try again."), "error");
    }
  };
  const takesPart = (forum) => forum.is_member || isOwn(forum) || isSiteStaff(currentUser);
  const canOpen = (forum) => !forum.is_private || takesPart(forum);
  const actions = (forum) => {
    if (takesPart(forum)) return <>
      <Link className="route-link" to={`/forum/${forum.id}`}>{t("Hap forumin", "Open forum")}</Link>
      {isOwn(forum) && <button type="button" className="route-text-button" onClick={() => setInviteTo(forum.id)}>{t("Fto anëtarë", "Invite members")}</button>}
    </>;
    if (!forum.is_private) return <button type="button" className="route-button" onClick={() => act(() => forumRequest("post", `/${forum.id}/join`), t("U bashkove në forum.", "You joined the forum."), "Nuk u bashkove dot në forum.", "You could not join the forum.")}>{t("Bashkohu", "Join")}</button>;
    return forum.has_pending_request
      ? <button type="button" className="route-text-button" onClick={() => act(() => forumRequest("delete", `/${forum.id}/retract-request`), t("Kërkesa u tërhoq.", "The request was withdrawn."), "Kërkesa nuk u tërhoq.", "The request could not be withdrawn.")}>{t("Tërhiq kërkesën", "Withdraw request")}</button>
      : <button type="button" className="route-button route-button--line" onClick={() => act(() => forumRequest("post", `/${forum.id}/request-join`), t("Kërkesa iu dërgua krijuesit të forumit.", "Your request was sent to the forum's creator."), "Kërkesa nuk u dërgua.", "The request was not sent.")}>{t("Kërko të hysh", "Ask to join")}</button>;
  };

  const heading = <SitePageIntro camp contentKey="page_forums" title={t("Forumet", "Forums")} scene={<CampScene />} />;
  if (!checkFeatureEnabled("forums_enabled")) return <RoutePage className="forums-page-v2">{heading}<p className="route-wrap route-body">{t("Forumet janë mbyllur përkohësisht.", "The forums are closed for now.")}</p></RoutePage>;
  return <RoutePage className="forums-page-v2">
    {heading}
    <div className="route-wrap route-body route-columns">
      <section aria-label={t("Lista e forumeve", "Forum list")}>
        <SearchBar placeholder={t("Kërko forume", "Search forums")} searchMode="forums" initialQuery={query}
          onLocalSearch={(text) => change({ q: text, filters: "" })}
          onAdvancedSearch={({ query: text, subjects, level, tags }) => change({ q: text, filters: subjects.length || level || tags ? JSON.stringify({ subjects, level, tags }) : "" })} />
        <div className="route-tabs forum-tabs">
          {[["all", t("Të gjitha", "All")], ["public", t("Publike", "Public")], ["private", t("Private", "Private")]].map(([id, label]) =>
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => change({ tab: id === "all" ? "" : id })}>{label}</button>)}
        </div>
        {(query || filterText) && forums && <p className="forum-count" role="status">{visible.length} {visible.length === 1 ? t("rezultat", "result") : t("rezultate", "results")} <button type="button" className="route-text-button" onClick={() => change({ q: "", filters: "" })}>{t("Hiq kërkimin", "Clear search")}</button></p>}
        {failed ? <p role="alert">{t("Forumet nuk u ngarkuan.", "The forums could not be loaded.")} <button type="button" className="route-text-button" onClick={load}>{t("Provo përsëri", "Try again")}</button></p>
          : !forums ? <p role="status">{t("Duke ngarkuar…", "Loading…")}</p>
            : visible.length ? <ul className="route-rows">{visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((forum) => <ForumRow key={forum.id} forum={forum} to={canOpen(forum) ? `/forum/${forum.id}` : undefined}>{actions(forum)}</ForumRow>)}</ul>
              : <p>{query || filterText ? t("Nuk u gjetën forume për këtë kërkim.", "No forums match this search.") : t("Ende nuk ka forume këtu. Mund të krijosh të parin.", "There are no forums here yet. You can create the first one.")}</p>}
        {pages > 1 && <nav className="forum-pages" aria-label={t("Faqet", "Pages")}>
          <button type="button" className="route-text-button" disabled={page === 1} onClick={() => goTo(page - 1)}>{t("Para", "Previous")}</button>
          <span>{t("Faqja", "Page")} {page} {t("nga", "of")} {pages}</span>
          <button type="button" className="route-text-button" disabled={page === pages} onClick={() => goTo(page + 1)}>{t("Tjetra", "Next")}</button>
        </nav>}
      </section>
      <aside className="route-aside">
        <button type="button" className="route-button" onClick={() => setCreating(true)}>{t("Krijo forum", "Create forum")}</button>
        <section><h2>{t("Forumet e tua", "Your forums")}</h2>
          {mine.length ? <ul className="route-rows">{mine.map((forum) => <li key={forum.id}><Link to={`/forum/${forum.id}`}>{forum.title}</Link></li>)}</ul>
            : <p className="route-note">{t("Forumet ku bashkohesh do t’i gjesh këtu.", "Forums you join will be listed here.")}</p>}</section>
      </aside>
    </div>
    {creating && <ForumForm onSave={create} onClose={() => setCreating(false)} />}
    {inviteTo && <ForumInviteModal forumId={inviteTo} onClose={() => setInviteTo(null)} onInvite={load} />}
  </RoutePage>;
}
