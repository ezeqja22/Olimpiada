import { expect, test } from "vitest";
import { weekday } from "./WeekClimb";

test("the day follows Albanian time", () => {
  expect(weekday(new Date("2026-12-21T10:00:00Z"))).toBe(0);
  // 23:30 UTC on Sunday is already Monday in Tirana.
  expect(weekday(new Date("2026-12-20T23:30:00Z"))).toBe(0);
  expect(weekday(new Date("2026-12-20T18:00:00Z"))).toBe(6);
});
