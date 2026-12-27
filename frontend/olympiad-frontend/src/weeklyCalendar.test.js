import {describe, expect, test} from "vitest";
import {addWeek, chronologicalWeeks, dashboardWeeks, earliestMonday, firstFreeMonday, isMonday, occupiedChain} from "./weeklyCalendar";

describe("weekly calendar", () => {
  const monday = "2027-01-04";
  const rows = Array.from({length: 100}, (_, i) => ({id: i + 1, week_date: addWeek(monday, i), status: "scheduled"}));
  test("retains all 100 weeks in chronological order", () => {
    expect(chronologicalWeeks([...rows].reverse())).toEqual(rows);
    expect(occupiedChain(rows, monday)).toEqual(rows);
    expect(firstFreeMonday(rows, new Date("2027-01-04T06:59:00Z"))).toBe(addWeek(monday, 100));
  });
  test("insertion moves consecutive weeks only up to the first free Monday", () => {
    expect(occupiedChain([rows[0], rows[1], rows[3]], monday)).toEqual(rows.slice(0, 2));
    expect(occupiedChain(rows, "2027-01-05")).toEqual([]);
    expect(isMonday("2027-02-30")).toBe(false);
  });
  test("opening time follows Tirana even during daylight saving time", () => {
    expect(earliestMonday(new Date("2027-01-04T06:59:59Z"))).toBe(monday);
    expect(earliestMonday(new Date("2027-01-04T07:00:00Z"))).toBe("2027-01-11");
    expect(earliestMonday(new Date("2027-06-07T05:59:59Z"))).toBe("2027-06-07");
    expect(earliestMonday(new Date("2027-06-07T06:00:00Z"))).toBe("2027-06-14");
    expect(earliestMonday(new Date("2027-01-03T22:00:00Z"))).toBe(monday);
  });
  test("dashboard prioritizes live work and nearest future weeks", () => {
    const historical = {...rows[0], status:"published"}, opened = {...rows[1], status: "open"};
    expect(dashboardWeeks([rows[3], historical, rows[2], opened])).toEqual([opened, rows[2], rows[3], historical]);
  });
});
