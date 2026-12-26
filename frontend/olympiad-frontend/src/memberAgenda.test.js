import { expect, test } from "vitest";
import { comingLessons, nextCompetition, openWeekly, openWork, soon, soonInline, waypoints, workPath } from "./memberAgenda";

const now = new Date(2026, 11, 26, 22, 0).getTime();
const utc = (hours) => new Date(now + hours * 3600000).toISOString().slice(0, 19);

test("near dates read as people say them", () => {
  expect(soon(new Date(2026, 11, 26, 23, 0), "sq", now)).toBe("Sot, 23:00");
  expect(soon(new Date(2026, 11, 27, 8, 0), "sq", now)).toBe("Nesër, 08:00");
  expect(soonInline(new Date(2026, 11, 31, 20, 0), "sq", now)).toBe("e enjte, 20:00");
  expect(soonInline(new Date(2026, 11, 31, 20, 0), "en", now)).toBe("Thursday, 20:00");
  expect(soon(new Date(2027, 0, 2, 9, 0), "sq", now)).toBe("2 janar 2027, 09:00");
});

test("open work leaves out materials, handed-in work, passed deadlines and tests whose time ran out", () => {
  const items = [
    { id: 1, kind: "material" },
    { id: 2, kind: "homework", due_at: utc(-1) },
    { id: 3, kind: "homework", due_at: utc(50), my_attempt: { started_at: utc(-3), submitted_at: utc(-2) } },
    { id: 4, kind: "test", duration_minutes: 30, due_at: utc(50), my_attempt: { started_at: utc(-1) } },
    { id: 5, kind: "homework" },
    { id: 6, kind: "homework", due_at: utc(40) },
    { id: 7, kind: "test", duration_minutes: 90, due_at: utc(50), my_attempt: { started_at: utc(-1) } },
  ];
  expect(openWork(items, now).map((item) => item.id)).toEqual([7, 6, 5]);
});

test("the way ahead mixes lessons, deadlines and the weekly challenge in order", () => {
  const room = { id: 9, lessons: [
    { id: 1, title: "Kaluar", published: true, starts_at: utc(-3) + "Z", ends_at: utc(-2) + "Z" },
    { id: 2, title: "Draft", published: false, starts_at: utc(3) + "Z", ends_at: utc(4) + "Z" },
    { id: 3, title: "Kongruencat", published: true, starts_at: utc(30) + "Z", ends_at: utc(31) + "Z" },
  ] };
  const lessons = comingLessons({ classrooms: [room] }, now);
  const work = openWork([{ id: 5, kind: "homework" }, { id: 6, kind: "homework", title: "Mbetjet", due_at: utc(40), classroom_id: 9 }], now);
  const weekly = openWeekly({ id: 4, status: "open", closes_at: utc(20), problem: { title: "Java" } }, { weekly: [] });
  expect(waypoints({ lessons, work, weekly }).map((point) => point.title)).toEqual(["Java", "Kongruencat", "Mbetjet"]);
  expect(workPath(work[0])).toBe("/learning?tab=materials&kind=homework&room=9");
});

test("a sent weekly solution is no longer open", () => {
  expect(openWeekly({ id: 4, status: "open", closes_at: utc(20), problem: { title: "Java" } }, { weekly: [{ id: 4 }] })).toBeNull();
});

test("the summit is the next competition that was not cancelled", () => {
  const events = [["Kaluar", "2026-12-05", "confirmed"], ["Anuluar", "2027-01-05", "cancelled"], ["OKM", "2027-02-20", "confirmed"], ["IMO", "2027-07-16", "confirmed"]]
    .map(([title, start_date, status]) => ({ title, start_date, status }));
  expect(nextCompetition({ events }, now).title).toBe("OKM");
  expect(nextCompetition(undefined, now)).toBeNull();
});
