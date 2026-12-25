import { expect, test } from "vitest";
import { dateTime, shortDate, timeAgo } from "./dates";

test("dates are written in the chosen language", () => {
  expect(shortDate("2026-12-25T10:00:00", "sq")).toBe("25 dhjetor 2026");
  expect(shortDate("2026-12-25T10:00:00", "en")).toBe("25 Dec 2026");
  expect(dateTime("2026-12-25T18:05:00", "sq")).toBe("25 dhjetor 2026, 18:05");
});

test("a missing or broken date is left out", () => {
  expect(shortDate(null, "sq")).toBe("");
  expect(dateTime("not a date", "en")).toBe("");
});

test("the time since something happened is written in full words", () => {
  const now = Date.parse("2026-12-25T12:00:00Z");
  expect(timeAgo("2026-12-25T11:59:40", "sq", now)).toBe("tani");
  expect(timeAgo("2026-12-25T11:59:00", "sq", now)).toBe("para 1 minute");
  expect(timeAgo("2026-12-25T09:00:00", "sq", now)).toBe("para 3 orësh");
  expect(timeAgo("2026-12-23T12:00:00", "en", now)).toBe("2 days ago");
  expect(timeAgo("2026-10-01T12:00:00", "en", now)).toBe("1 Oct 2026");
});
