import { expect, test } from "vitest";
import { lastMonths } from "./MemberHeader";

test("the profile counts the last six months and leaves older work out", () => {
  const months = lastMonths(["2026-12-03T10:00:00", "2026-12-20T10:00:00", "2026-07-15T10:00:00", "2026-06-15T10:00:00", "2025-12-15T10:00:00"], new Date(2026, 11, 25));
  expect(months.map(({ count }) => count)).toEqual([1, 0, 0, 0, 0, 2]);
  expect(months[0].start.getMonth()).toBe(6);
});
