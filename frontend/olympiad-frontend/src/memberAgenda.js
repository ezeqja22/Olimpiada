import { clock, shortDate, utcMillis } from "./dates";

const DAY = 86400000;
const sqDays = ["E diel", "E hënë", "E martë", "E mërkurë", "E enjte", "E premte", "E shtunë"];
const midnight = (value) => new Date(value).setHours(0, 0, 0, 0);
/** Whole calendar days from now, so that tomorrow morning is 1 even late in the evening. */
export const daysUntil = (value, now) => Math.round((midnight(value) - midnight(now)) / DAY);

/** When something happens, in the words people use for the coming week: "Sot, 17:00" or "E enjte, 17:00". */
export function soon(value, lang, now) {
  const days = daysUntil(value, now), date = new Date(value);
  const day = days === 0 ? (lang === "sq" ? "Sot" : "Today")
    : days === 1 ? (lang === "sq" ? "Nesër" : "Tomorrow")
      : days > 1 && days < 7 ? (lang === "sq" ? sqDays[date.getDay()] : date.toLocaleDateString("en-GB", { weekday: "long" }))
        : shortDate(value, lang);
  return `${day}, ${clock(value)}`;
}

/** The same words inside a sentence, where Albanian weekdays and "today" are not capitalised. */
export function soonInline(value, lang, now) {
  const text = soon(value, lang, now);
  return lang === "sq" || /^To(day|morrow)/.test(text) ? text[0].toLowerCase() + text.slice(1) : text;
}

/** Published lessons that have not ended, the nearest first. */
export function comingLessons(overview, now) {
  return (overview?.classrooms || [])
    .flatMap((room) => room.lessons.map((lesson) => ({ ...lesson, room })))
    .filter((lesson) => lesson.published && Date.parse(lesson.ends_at) > now)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
}

/** When the student can no longer hand it in: the deadline, or the end of a test that is already running. */
function closesAt({ kind, due_at, duration_minutes, my_attempt }) {
  const ends = [due_at && utcMillis(due_at), kind === "test" && my_attempt && utcMillis(my_attempt.started_at) + duration_minutes * 60000];
  return Math.min(...ends.filter(Boolean));
}

/** Homework and tests that can still be handed in, the nearest deadline first. Without a deadline `closes` is Infinity. */
export function openWork(items, now) {
  return (items || [])
    .filter((item) => item.kind !== "material" && !item.my_attempt?.submitted_at)
    .map((item) => ({ ...item, closes: closesAt(item) }))
    .filter((item) => item.closes > now)
    .sort((a, b) => (a.closes === b.closes ? 0 : a.closes - b.closes));
}

/** The weekly challenge while the student can still send a solution to it. */
export function openWeekly(challenge, progress) {
  if (challenge?.status !== "open" || progress?.weekly?.some((week) => week.id === challenge.id)) return null;
  return { title: challenge.problem.title, closes: utcMillis(challenge.closes_at) };
}

export function nextCompetition(overview, now) {
  return (overview?.events || [])
    .map((event) => ({ ...event, at: Date.parse(`${event.start_date}T12:00:00`) }))
    .filter((event) => event.status !== "cancelled" && daysUntil(event.at, now) >= 0)
    .sort((a, b) => a.at - b.at)[0] || null;
}

/** The materials list that holds this item: its lesson, its classroom or the open materials. */
export const workPath = (item) => {
  const params = new URLSearchParams({ tab: "materials", kind: item.kind });
  if (item.classroom_id) params.set("room", item.classroom_id);
  if (item.classroom_id && item.lesson_id) params.set("lesson", item.lesson_id);
  return `/learning?${params}`;
};

/** The dated things ahead of the member, at most three, in the order they come. */
export function waypoints({ lessons, work, weekly }) {
  return [
    ...lessons.map((lesson) => ({ key: `lesson-${lesson.id}`, kind: "lesson", title: lesson.title, at: Date.parse(lesson.starts_at), to: `/learning?room=${lesson.room.id}` })),
    ...work.filter((item) => item.closes < Infinity).map((item) => ({ key: `work-${item.id}`, kind: item.kind, title: item.title, at: item.closes, to: workPath(item) })),
    ...(weekly ? [{ key: "weekly", kind: "weekly", title: weekly.title, at: weekly.closes, to: "/weekly" }] : []),
  ].sort((a, b) => a.at - b.at).slice(0, 3);
}
