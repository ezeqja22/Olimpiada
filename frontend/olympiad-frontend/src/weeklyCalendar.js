/** Dates here are calendar Mondays in Europe/Tirane, not browser-local UTC timestamps. */
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export function addWeek(day, count = 1) {
  if (!datePattern.test(day || "")) return "";
  const date = new Date(day + "T00:00:00Z");
  if (Number.isNaN(date.getTime())) return "";
  date.setUTCDate(date.getUTCDate() + 7 * count);
  return date.toISOString().slice(0, 10);
}

export function isMonday(day) {
  if (!datePattern.test(day || "")) return false;
  const parsed = new Date(day + "T00:00:00Z");
  return !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === day && parsed.getUTCDay() === 1;
}

export function earliestMonday(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Tirane", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", hourCycle: "h23",
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  const date = new Date(`${p.year}-${p.month}-${p.day}T00:00:00Z`);
  const weekday = date.getUTCDay();
  const offset = weekday === 1 && Number(p.hour) < 8 ? 0 : ((8 - weekday) % 7 || 7);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function firstFreeMonday(rows, now = new Date()) {
  const taken = new Set(rows.map((row) => row.week_date));
  let day = earliestMonday(now);
  while (taken.has(day)) day = addWeek(day);
  return day;
}

export function occupiedChain(rows, day) {
  if (!isMonday(day)) return [];
  const taken = new Map(rows.map((row) => [row.week_date, row]));
  const chain = [];
  while (taken.has(day)) {
    chain.push(taken.get(day));
    day = addWeek(day);
  }
  return chain;
}

export function chronologicalWeeks(rows) {
  return [...rows].sort((a, b) => String(a.week_date).localeCompare(String(b.week_date)) || a.id - b.id);
}

/** The dashboard shows live work first, then the nearest scheduled weeks, then recent history. */
export function dashboardWeeks(rows) {
  const ordered = chronologicalWeeks(rows);
  return [
    ...ordered.filter((r) => r.status === "open"),
    ...ordered.filter((r) => r.status === "closed"),
    ...ordered.filter((r) => r.status === "scheduled"),
    ...ordered.filter((r) => !["open", "closed", "scheduled"].includes(r.status)).reverse(),
  ];
}

export function calendarDate(day) {
  return day ? day + "T12:00:00" : "";
}

export const weeklyStatuses = {
  scheduled: ["E planifikuar", "Scheduled"], open: ["E hapur", "Open"],
  closed: ["E mbyllur", "Closed"], published: ["E publikuar", "Published"],
  pending: ["Në shqyrtim", "Pending"], approved: ["Miratuar", "Approved"],
  rejected: ["Refuzuar", "Rejected"],
};
export const statusLabel = (value, sq) => weeklyStatuses[value]?.[sq ? 0 : 1] ?? value;
