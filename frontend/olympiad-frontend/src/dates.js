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

/** The time of day, such as "18:30". */
export const clock = (value) => new Date(value).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/** A date with its time, such as "25 dhjetor 2026, 18:30". */
export function dateTime(value, lang) {
  const day = shortDate(value, lang);
  return day && `${day}, ${clock(value)}`;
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

/** The name of a month such as "Dhjetor" or "December". */
export const monthName = (date, lang) => monthYear(date, lang).split(" ")[0];

/** How long ago something happened, such as "para 3 orësh". Older than a month it is a date. */
export function timeAgo(value, lang, now = Date.now()) {
  const minutes = Math.floor((now - utcMillis(value)) / 60000);
  if (Number.isNaN(minutes)) return "";
  if (minutes < 1) return lang === "sq" ? "tani" : "just now";
  const [amount, sq, en] = minutes < 60 ? [minutes, ["minute", "minutash"], "minute"]
    : minutes < 1440 ? [Math.floor(minutes / 60), ["ore", "orësh"], "hour"]
      : [Math.floor(minutes / 1440), ["ditë", "ditësh"], "day"];
  if (minutes >= 43200) return shortDate(utcMillis(value), lang);
  return lang === "sq" ? `para ${amount} ${sq[amount === 1 ? 0 : 1]}` : `${amount} ${en}${amount === 1 ? "" : "s"} ago`;
}
