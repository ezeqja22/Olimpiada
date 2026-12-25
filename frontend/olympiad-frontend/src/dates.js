// Browsers without Albanian date data fall back to English month names, so they are listed here.
const sqMonths = ["janar", "shkurt", "mars", "prill", "maj", "qershor", "korrik", "gusht", "shtator", "tetor", "nëntor", "dhjetor"];

/** A date such as "25 dhjetor 2026" or "25 Dec 2026". Returns "" when there is no valid date. */
export function shortDate(value, lang) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "";
  return lang === "sq"
    ? `${date.getDate()} ${sqMonths[date.getMonth()]} ${date.getFullYear()}`
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** A date with its time, such as "25 dhjetor 2026, 18:30". */
export function dateTime(value, lang) {
  const day = shortDate(value, lang);
  return day && `${day}, ${new Date(value).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
}

const sqWeekdays = ["Hë", "Ma", "Më", "En", "Pr", "Sh", "Di"];
const enWeekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Short weekday names, starting on Monday. */
export const weekdayNames = (lang) => (lang === "sq" ? sqWeekdays : enWeekdays);

/** A month heading such as "Dhjetor 2026". */
export function monthYear(date, lang) {
  if (lang !== "sq") return date.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const name = sqMonths[date.getMonth()];
  return `${name[0].toUpperCase()}${name.slice(1)} ${date.getFullYear()}`;
}

/** The server writes its times in UTC without saying so. */
export const utcMillis = (value) => Date.parse(/[zZ]$|[+-]\d{2}:\d{2}$/.test(value) ? value : `${value}Z`);
