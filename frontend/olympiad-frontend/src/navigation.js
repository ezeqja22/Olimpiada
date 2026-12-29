export const primaryNavigation = [
  { to: "/homepage", en: "Home", sq: "Kreu" },
  { to: "/learning", en: "Learning", sq: "Mësimi" },
  { to: "/feed", en: "Problems", sq: "Probleme" },
  { to: "/forums", en: "Forums", sq: "Forumet" },
  { to: "/weekly", en: "Weekly", sq: "Sfida e javës" },
  { to: "/olympiads", en: "Olympiads", sq: "Olimpiadat" },
];
export const moreNavigation = [
  { to: "/library", en: "Library", sq: "Biblioteka" },
  { to: "/faq", en: "FAQ", sq: "Pyetje të shpeshta" },
  { to: "/support", en: "Support", sq: "Ndihmë" },
  { to: "/teacher/apply", en: "Become a teacher", sq: "Bëhu mësues" },
];
export const subjects = [
  "Mathematics",
  "Physics",
  "Chemistry",
  "Biology",
  "Computer Science",
  "Other",
];
const subjectNames = {
  Mathematics: "Matematikë",
  Physics: "Fizikë",
  Chemistry: "Kimi",
  Biology: "Biologji",
  "Computer Science": "Informatikë",
  Other: "Të tjera",
};
/** Problems store the English subject name; this is the name readers see. */
export const subjectLabel = (subject, lang) => (lang === "sq" && subjectNames[subject]) || subject;
export const subjectPath = (subject) => "/subject/" + subject.toLowerCase().replaceAll(" ", "-");
// Only explicit, recent in-app navigation may supply a login return destination.
export function loginIntent(to) {
  return { redirectTo: to, loginIntentAt: Date.now() };
}
export function loginDestination(
  state,
  now = Date.now(),
  logoutAt = Number(sessionStorage.getItem("olimpiada_logout_at") || 0),
) {
  const to = state?.redirectTo;
  if (
    typeof to !== "string" ||
    !to.startsWith("/") ||
    to.startsWith("//") ||
    /[\\\\\r\n]/.test(to)
  )
    return "/homepage";
  if (state?.loginIntentAt <= logoutAt) return "/homepage";
  if (
    !Number.isFinite(state?.loginIntentAt) ||
    now - state.loginIntentAt > 15 * 60 * 1000 ||
    now < state.loginIntentAt
  )
    return "/homepage";
  if (
    /^\/(login|signup|logout|verify-email|reset-password|forgot-password)([/?#]|$)/.test(
      to,
    )
  )
    return "/homepage";
  return to;
}
/** Pages whose heading is on the sun-coloured landscape, so the navigation has no background of its own there. */
export const opensOnSun = (pathname) => /^\/(homepage|feed|subject|weekly|olympiads|library|explore|teacher\/apply|profile|user|login|signup|forgot-password|reset-password|verify-email|parent-invitation|notifications)(\/|$)/.test(pathname);
/** The olympiad guides store the Albanian name of their subject. */
export const guideSubjectLabel = (subject, lang) => {
  if (lang === "sq") return subject;
  if (subject === "Inteligjencë artificiale") return "Artificial intelligence";
  return { Gjeografi: "Geography", Histori: "History" }[subject]
    || Object.keys(subjectNames).find((name) => subjectNames[name] === subject) || subject;
};
