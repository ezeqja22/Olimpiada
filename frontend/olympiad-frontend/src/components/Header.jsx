import React, { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import { Menu, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useLanguage, LanguageSwitch } from "../context/LanguageContext";
import { useSiteSettings } from "../hooks/useSiteSettings";
import { UserAvatar } from "./problem-detail/commentUi";
import { primaryNavigation, moreNavigation, subjects, subjectLabel, subjectPath, opensOnSun } from "../navigation";
import NotificationBell from "./NotificationBell";
import ForumsSidebar from "./ForumsSidebar";
import "./UnifiedNavigation.css";
const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";
// The live settings still hold this old green icon. The icons in index.html replace it.
const OLD_FAVICON = "Olimpiada_Logo_green_1_n9agy9";
export default function Header({ onSun = false }) {
  const { currentUser, logout } = useAuth(),
    { lang, t } = useLanguage(),
    { siteSettings } = useSiteSettings();
  const location = useLocation(),
    navigate = useNavigate();
  const [open, setOpen] = useState(false),
    [forumsOpen, setForumsOpen] = useState(false),
    [forums, setForums] = useState([]),
    [loading, setLoading] = useState(false);
  const [pins, setPins] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("pinnedForums") || "[]");
    } catch {
      return [];
    }
  });
  const trigger = useRef(null),
    panel = useRef(null),
    forumTrigger = useRef(null);
  const forumsEnabled = siteSettings.forums_enabled !== false;
  useEffect(() => {
    if (siteSettings.site_favicon && !siteSettings.site_favicon.includes(OLD_FAVICON)) {
      const link =
        document.querySelector('link[rel*="icon"]') ||
        document.createElement("link");
      link.rel = "icon";
      link.href = siteSettings.site_favicon;
      document.head.appendChild(link);
    }
  }, [siteSettings.site_favicon]);
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  useEffect(() => {
    setOpen(false);
    setForumsOpen(false);
  }, [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    };
    const outside = (e) => {
      if (
        !panel.current?.contains(e.target) &&
        !trigger.current?.contains(e.target)
      )
        setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", outside);
    panel.current?.querySelector("a")?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", outside);
    };
  }, [open]);
  const myForums = async () => {
    setOpen(false);
    setForumsOpen(true);
    setLoading(true);
    try {
      const r = await axios.get(API + "/auth/forums/my-forums", {
        headers: { Authorization: "Bearer " + localStorage.getItem("token") },
      });
      setForums(r.data);
    } catch {
      setForums([]);
    } finally {
      setLoading(false);
    }
  };
  const nav = (item) =>
    item.to === "/forums" && !forumsEnabled ? null : (
      <NavLink
        key={item.to}
        to={item.to}
        className={({ isActive }) => isActive || (item.to === "/feed" && /^\/(subject|problem)\//.test(location.pathname)) ? "active" : undefined}
        onClick={() => setOpen(false)}>
        {item[lang]}
      </NavLink>
    );
  const author =
    currentUser &&
    (currentUser.is_superuser ||
      ["teacher", "admin", "super_admin"].includes(currentUser.role));
  const staff =
    currentUser &&
    ["admin", "super_admin", "moderator", "reviewer"].includes(
      currentUser.role,
    );
  return (
    <>
      <header className={onSun || opensOnSun(location.pathname) ? "ol-nav on-sun" : "ol-nav"}>
        <a className="ol-skip" href="#main-content">
          {lang === "sq" ? "Kalo te përmbajtja" : "Skip to content"}
        </a>
        <div className="ol-nav-bar">
          <Link className="ol-brand" to="/homepage">
            <span className="ol-brand-mark" aria-hidden="true" />
            <span>Olimpiada</span>
          </Link>
          <nav className="ol-primary" aria-label={lang === "sq" ? "Navigimi kryesor" : "Primary navigation"}>
            {primaryNavigation.map(nav)}
          </nav>
          <div className="ol-nav-actions">
            <NavLink className="ol-quick" to="/learning">{lang === "sq" ? "Mësimi" : "Learning"}</NavLink>
            {currentUser && <NotificationBell />}
            {currentUser && (
              <Link className="ol-me" to="/profile" aria-label={t("profile")}>
                <UserAvatar user={currentUser} size={36} />
              </Link>
            )}
            {!currentUser && (
              <Link to="/login" state={null} className="ol-login">
                {t("login")}
              </Link>
            )}
            <button
              ref={trigger}
              type="button"
              aria-expanded={open}
              aria-controls="ol-menu"
              onClick={() => (open ? close() : setOpen(true))}
            >
              {open ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
              <span>Menu</span>
            </button>
          </div>
        </div>
        {open && (
          <nav
            id="ol-menu"
            className="ol-menu"
            ref={panel}
            aria-label={lang === "sq" ? "Navigimi i plotë" : "All navigation"}
          >
            <div>
              <h2>{lang === "sq" ? "Platforma" : "Browse"}</h2>
              {primaryNavigation.map(nav)}
              {moreNavigation.map(nav)}
            </div>
            <div>
              <h2>{t("subjects")}</h2>
              {subjects.map((subject) => (
                <NavLink
                  key={subject}
                  to={subjectPath(subject)}
                >
                  {subjectLabel(subject, lang)}
                </NavLink>
              ))}
            </div>
            <div>
              <h2>{currentUser?.username || t("login")}</h2>
              {currentUser ? (
                <>
                  <Link to="/profile">{t("profile")}</Link>
                  <Link to="/profile?tab=drafts">
                    {lang === "sq" ? "Draftet" : "Drafts"}
                  </Link>
                  <Link to="/profile?tab=bookmarks">
                    {lang === "sq" ? "Të ruajturat" : "Bookmarks"}
                  </Link>
                  <button ref={forumTrigger} onClick={myForums}>
                    {lang === "sq" ? "Forumet e mia" : "My forums"}
                  </button>
                  <Link to="/progress">
                    {lang === "sq" ? "Progresi im" : "My progress"}
                  </Link>
                  <Link to="/family">{t("family")}</Link>
                  <Link to="/settings">{t("settings")}</Link>
                  {staff && <Link to="/admin">{t("admin")}</Link>}
                  <button
                    onClick={() => {
                      logout();
                      setOpen(false);
                      navigate("/homepage", { replace: true, state: null });
                    }}
                  >
                    {t("logout")}
                  </button>
                </>
              ) : (
                <>
                  <Link to="/login" state={null}>
                    {t("login")}
                  </Link>
                  <Link to="/signup">{t("signup")}</Link>
                </>
              )}
              <LanguageSwitch />
            </div>
          </nav>
        )}
      </header>
      {forumsOpen && (
        <ForumsSidebar
          open
          onClose={() => {
            setForumsOpen(false);
            trigger.current?.focus();
          }}
          forumsEnabled={forumsEnabled}
          loading={loading}
          forums={forums}
          pinnedForums={pins}
          onForumClick={(id) => navigate("/forum/" + id)}
          onTogglePin={(id) => {
            const next = pins.includes(id)
              ? pins.filter((x) => x !== id)
              : [...pins, id];
            setPins(next);
            localStorage.setItem("pinnedForums", JSON.stringify(next));
          }}
        />
      )}
    </>
  );
}
