import { useSyncExternalStore } from "react";

const CHOICE = "olimpiada_analytics_consent";
const saved = () => {
  const value = localStorage.getItem(CHOICE);
  return value === "granted" || value === "denied" ? value : null;
};
let state = { id: "", choice: saved(), asking: false };
const listeners = new Set();
const update = (change) => { state = { ...state, ...change }; listeners.forEach((listener) => listener()); };
const subscribe = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };

/** The site's Google Analytics number (empty when it is off), the visitor's choice, and whether they reopened the question. */
export const useAnalytics = () => useSyncExternalStore(subscribe, () => state);
export const setAnalyticsId = (id) => update({ id: /^G-[A-Z0-9]+$/.test(id || "") ? id : "" });
export const openAnalyticsChoice = () => update({ asking: true });

/** Saves the choice. After a refusal nothing more is sent, and Google's cookies are removed. */
export function chooseAnalytics(choice) {
  localStorage.setItem(CHOICE, choice);
  if (choice === "denied") {
    stopVisits();
    for (const cookie of document.cookie.split(";")) {
      const name = cookie.split("=")[0].trim();
      if (name === "_ga" || name.startsWith("_ga_")) document.cookie = `${name}=; Max-Age=0; path=/`;
    }
  }
  update({ choice, asking: false });
}

/**
 * The address Google is told. Names and numbers of members, and of forums, which can be private, are left out,
 * and so is everything after "?", where password links and searches are. Administration pages return null: they are not counted.
 */
export function analyticsPath(pathname) {
  const [, page, item] = pathname.split("/");
  if (page === "admin") return null;
  if (item && ["user", "profile", "progress", "followers", "following", "forum"].includes(page)) return `/${page}/-`;
  return pathname;
}

let loaded = "", lastAddress = "";

function stopVisits() {
  if (loaded) window[`ga-disable-${loaded}`] = true;
}

/** Tells Google Analytics that a page was opened. The first call loads Google's script. */
export function countVisit(id, { pathname, search = "" }) {
  const path = analyticsPath(pathname);
  if (path === null) return stopVisits();
  // Only the labels of a campaign link are kept, so the statistics can say where visitors came from.
  const labels = new URLSearchParams([...new URLSearchParams(search)].filter(([name]) => /^utm_(source|medium|campaign)$/.test(name))).toString();
  const address = window.location.origin + path + (labels && !lastAddress ? `?${labels}` : "");
  if (address === lastAddress) { window[`ga-disable-${id}`] = false; return undefined; }
  const from = document.referrer.startsWith(window.location.origin) ? window.location.origin : document.referrer;
  const page = { page_location: address, page_title: path, page_referrer: lastAddress || from };
  window[`ga-disable-${id}`] = false;
  window.dataLayer = window.dataLayer || [];
  // Google's script reads the `arguments` object itself, not an array.
  window.gtag = window.gtag || function gtag() { window.dataLayer.push(arguments); };
  if (loaded !== id) window.gtag("js", new Date());
  window.gtag("config", id, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false, ...page, ...(loaded === id && { update: true }) });
  window.gtag("event", "page_view", { send_to: id, ...page });
  if (loaded !== id) {
    const script = document.createElement("script");
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
    document.head.appendChild(script);
    loaded = id;
  }
  lastAddress = address;
  return undefined;
}
