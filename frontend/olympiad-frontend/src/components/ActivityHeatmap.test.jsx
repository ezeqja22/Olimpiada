import React from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import ActivityHeatmap, { calendarCells, intensity } from "./ActivityHeatmap";

vi.mock("axios", () => ({ default: { get: vi.fn() } }));
vi.mock("../context/LanguageContext", () => ({ useLanguage: () => ({ lang: "en" }) }));

const data = { today: "2026-12-29", start: "2026-01-01", end: "2026-12-31", year: 2026, years: [2026, 2025],
  active_days: 1, current_streak: 1, longest_streak: 1, subjects: ["Mathematics"], topics: ["Algebra"],
  days: [{ date: "2026-12-29", points: 25, activities: [{ kind: "test", title: "Polynomials", subject: "Mathematics", topic: "Algebra", points: 25 }] }] };
beforeEach(() => { vi.clearAllMocks(); axios.get.mockResolvedValue({ data }); });
const mount = (props = {}) => render(<MemoryRouter><ActivityHeatmap {...props} /></MemoryRouter>);

test("uses a Monday-aligned calendar including leap days", () => {
  const dates = calendarCells("2024-01-01", "2024-12-31");
  expect(dates).toContain("2024-02-29");
  expect(dates.length % 7).toBe(0);
  expect([0, 10, 15, 30, 60].map(intensity)).toEqual([0, 1, 2, 3, 4]);
});

test("selecting a day shows exact recorded work and permits keyboard navigation", async () => {
  mount();
  const day = await screen.findByLabelText(/29 December 2026: 25 activity points/);
  expect(day).toHaveAttribute("data-level", "2");
  fireEvent.click(day);
  expect(screen.getByText(/Test · Polynomials/)).toBeInTheDocument();
  fireEvent.keyDown(day, { key: "ArrowUp" });
  expect(screen.getByText("No recorded activity.")).toBeInTheDocument();
  expect(screen.queryByLabelText(/30 December 2026/)).not.toBeInTheDocument();
});

test("year and category filters use the private endpoint, not fabricated results", async () => {
  mount({ studentId: 42 });
  await screen.findByRole("combobox", { name: "Year" });
  fireEvent.change(screen.getByRole("combobox", { name: "Year" }), { target: { value: "2025" } });
  await waitFor(() => expect(axios.get).toHaveBeenLastCalledWith(expect.stringMatching(/experience\/activity\/42$/), expect.objectContaining({params:{year:"2025"}})));
  fireEvent.change(screen.getByRole("combobox", { name: "Activity" }), { target: { value: "test" } });
  await waitFor(() => expect(axios.get).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({params:{year:"2025",kind:"test"}})));
});

test("compact widget requests only recent activity and keeps the progress link", async () => {
  mount({ compact: true });
  expect(await screen.findByRole("link", { name: "See activity history" })).toHaveAttribute("href", "/progress");
  expect(axios.get).toHaveBeenCalledWith(expect.stringMatching(/experience\/activity$/), expect.objectContaining({params:{ recent:true }}));
});
