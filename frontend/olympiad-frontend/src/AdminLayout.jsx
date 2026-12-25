/* eslint-disable react-hooks/exhaustive-deps */
import React, { useEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import {loginIntent} from "./navigation";
import { Menu, PanelLeftClose, PanelLeftOpen, Undo2, X } from "lucide-react";
import "./routePages.css";
import "./Admin.css";
import {useDialogFocus} from "./hooks/useDialogFocus";
import {useLanguage} from "./context/LanguageContext";
import {visibleAdminGroups, adminLabel, adminPathActive, adminRoleLabel} from "./adminNavigation";

const API_URL = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";

const AdminLayout = () => {
  const {lang, setLang} = useLanguage();
  const t = (sq, en) => lang === "en" ? en : sq;
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isMobile, setIsMobile] = useState(false);
  const sidebarRef = useDialogFocus(isMobile && sidebarOpen, () => setSidebarOpen(false));

  useEffect(() => {
    fetchCurrentUser();
  }, []);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 768px)");

    const syncLayout = (event) => {
      const mobile = event.matches;
      setIsMobile(mobile);
      setSidebarOpen(!mobile);
    };

    syncLayout(mediaQuery);
    mediaQuery.addEventListener("change", syncLayout);

    return () => mediaQuery.removeEventListener("change", syncLayout);
  }, []);

  useEffect(() => {
    if (isMobile) {
      setSidebarOpen(false);
    }
  }, [location.pathname, isMobile]);

  useEffect(() => {
    if (!loading) document.querySelector(".administration-navigation [aria-current]")?.scrollIntoView?.({ block: "nearest" });
  }, [location.pathname, loading]);

  const fetchCurrentUser = async () => {
    try {
      const token = localStorage.getItem("token");

      if (!token) {
        navigate("/login", { replace: true, state: loginIntent(location.pathname+location.search+location.hash) });
        return;
      }

      const response = await axios.get(`${API_URL}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!["admin", "moderator", "reviewer", "super_admin"].includes(response.data.role)) {
        navigate("/", { replace: true });
        return;
      }

      setCurrentUser(response.data);
    } catch (error) {
      console.error("Error fetching current user:", error);
      navigate("/login", { replace: true, state: loginIntent(location.pathname+location.search+location.hash) });
    } finally {
      setLoading(false);
    }
  };

  const groups = visibleAdminGroups(currentUser?.role);
  const isActiveRoute = path => adminPathActive(path, location.pathname);

  if (loading) {
    return <p className="admin-auth-loading" role="status">{t("Duke ngarkuar panelin…", "Loading the admin panel…")}</p>;
  }

  if (!currentUser) {
    return null;
  }

  const closeLabel = t("Mbyll menunë", "Collapse sidebar");
  const Toggle = isMobile ? X : sidebarOpen ? PanelLeftClose : PanelLeftOpen;
  return (
    <div className={`admin-layout ${sidebarOpen ? "sidebar-expanded" : "sidebar-collapsed"}`}>
      {isMobile && sidebarOpen && (
        <button
          type="button"
          className="admin-overlay"
          aria-label={t("Mbyll menunë e administrimit", "Close admin navigation")}
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside ref={sidebarRef} id="admin-navigation" role={isMobile && sidebarOpen ? "dialog" : undefined} aria-modal={isMobile && sidebarOpen ? true : undefined} aria-label={t("Menuja e administrimit", "Admin navigation")} inert={isMobile && !sidebarOpen ? true : undefined} className="admin-sidebar">
        <div className="admin-sidebar-top">
          {sidebarOpen && <Link className="admin-brand" to="/homepage"><span className="ol-brand-mark" aria-hidden="true" />Olimpiada</Link>}
          <button type="button" onClick={() => setSidebarOpen((open) => !open)} aria-label={sidebarOpen ? closeLabel : t("Hap menunë", "Expand sidebar")}>
            <Toggle size={22} aria-hidden="true" />
          </button>
        </div>

        <nav className="administration-navigation" aria-label={t("Seksionet e administrimit", "Administration sections")}>
          {groups.map((group) => (
            <div key={group.id}>
              {sidebarOpen && <h2>{adminLabel(group, lang)}</h2>}
              {group.items.map((item) => (
                <Link key={item.path} to={item.path}
                  aria-current={isActiveRoute(item.path) ? "page" : undefined}
                  title={!sidebarOpen ? adminLabel(item, lang) : undefined}
                  aria-label={!sidebarOpen ? adminLabel(item, lang) : undefined}>
                  <item.icon size={19} aria-hidden="true" />
                  {sidebarOpen && adminLabel(item, lang)}
                </Link>
              ))}
            </div>
          ))}
        </nav>

        <Link className="admin-back" to="/homepage" aria-label={t("Kthehu në faqe", "Back to the site")}>
          <Undo2 size={19} aria-hidden="true" />{sidebarOpen && t("Kthehu në faqe", "Back to the site")}
        </Link>
      </aside>

      <div className="admin-content">
        <header className="admin-header">
          {isMobile && (
            <button
              type="button"
              className="admin-menu-button"
              onClick={() => setSidebarOpen(true)}
              aria-label={t("Hap menunë e administrimit", "Open admin navigation")}
              aria-expanded={sidebarOpen}
              aria-controls="admin-navigation"
            >
              <Menu size={24} aria-hidden="true" />
            </button>
          )}
          <p><strong>{currentUser.username}</strong> {adminRoleLabel(currentUser.role, lang)}</p>
          <select aria-label={t("Gjuha", "Language")} value={lang} onChange={(event) => setLang(event.target.value)}>
            <option value="sq">Shqip</option>
            <option value="en">English</option>
          </select>
        </header>

        <main className="admin-main">
          <Outlet context={{ role: currentUser.role }} />
        </main>
      </div>
    </div>
  );
};

export default AdminLayout;
