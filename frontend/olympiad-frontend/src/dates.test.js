import { expect, test } from "vitest";
import { dateTime, shortDate } from "./dates";

test("dates are written in the chosen language", () => {
  expect(shortDate("2026-12-25T10:00:00", "sq")).toBe("25 dhjetor 2026");
  expect(shortDate("2026-12-25T10:00:00", "en")).toBe("25 Dec 2026");
  expect(dateTime("2026-12-25T18:05:00", "sq")).toBe("25 dhjetor 2026, 18:05");
});

test("a missing or broken date is left out", () => {
  expect(shortDate(null, "sq")).toBe("");
  expect(dateTime("not a date", "en")).toBe("");
});
