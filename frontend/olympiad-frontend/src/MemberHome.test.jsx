import React from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import MemberHome from "./MemberHome";
import { LanguageProvider } from "./context/LanguageContext";

vi.mock("axios", () => ({ default: { get: vi.fn() } }));
vi.mock("./components/Header", () => ({ default: () => null }));
vi.mock("./context/AuthContext", () => ({ useAuth: () => ({ currentUser: { id: 1, username: "arta" } }) }));
vi.mock("./hooks/useSiteSettings", () => ({ useSiteSettings: () => ({ siteSettings: {} }) }));

const later = (hours) => new Date(Date.now() + hours * 3600000).toISOString();
const empty = {
  "/learning/overview": { classrooms: [], invitations: [], events: [], can_teach: false },
  "/core/courses/items": [], "/experience/progress": { average: null, coursework: [], weekly: [] },
  "/experience/activity": { today: "2026-12-29", start: "2026-11-16", end: "2027-01-03", year: 2026, years: [2026], active_days: 0, current_streak: 0, longest_streak: 0, subjects: [], topics: [], days: [] },
  "/core/weekly": { challenge: null }, "/core/weekly/rankings": { rankings: [] }, "/experience/parent/links": [],
  "/auth/problems/?page=1&limit=4": { problems: [] },
};
const serve = (changes = {}) => axios.get.mockImplementation((url) => {
  const all = { ...empty, ...changes }, path = Object.keys(all).find((key) => url.endsWith(key));
  return all[path] === "down" ? Promise.reject(new Error("503")) : Promise.resolve({ data: all[path] });
});
const mount = () => render(<MemoryRouter><LanguageProvider><MemberHome /></LanguageProvider></MemoryRouter>);
const classroom = (changes) => ({ id: 3, title: "Algjebër", teacher: "besa", manage: false, members: [], lessons: [{ id: 1, title: "Polinomet", published: true, objectives: "", meeting_url: "", starts_at: later(-0.5), ends_at: later(0.5) }], ...changes });
beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); });

test("a new member learns how to join a classroom and gets a problem to start with", async () => {
  serve(); mount();
  expect(await screen.findByRole("link", { name: "Zgjidh një problem" })).toHaveAttribute("href", "/feed");
  expect(screen.getByRole("heading", { name: "Hyr në një grup mësimor" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Hap Mësimin" })).toHaveAttribute("href", "/learning");
});

test("a lesson that is running comes first, with open homework beside it", async () => {
  serve({
    "/learning/overview": { ...empty["/learning/overview"], classrooms: [classroom()], invitations: [{ id: 8, title: "Gjeometri", teacher: "besa" }] },
    "/core/courses/items": [{ id: 5, kind: "homework", title: "Ushtrimet 1-5", subject: "Mathematics", classroom_id: 3, due_at: later(80).slice(0, 19), my_attempt: null }],
  });
  mount();
  expect(await screen.findByText("Ora “Polinomet” ka filluar.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Hap grupin" })).toHaveAttribute("href", "/learning?room=3");
  expect(screen.getAllByRole("link", { name: "Ushtrimet 1-5" })[0]).toHaveAttribute("href", "/learning?tab=materials&kind=homework&room=3");
  expect(screen.getByRole("link", { name: "Përgjigju ftesës" })).toBeInTheDocument();
});

test("a teacher sees their classrooms instead of homework and progress", async () => {
  serve({ "/learning/overview": { ...empty["/learning/overview"], can_teach: true, classrooms: [classroom({ manage: true, members: [{ id: 2 }] })] } });
  mount();
  expect(await screen.findByRole("heading", { name: "Grupet e tua" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Publiko materiale" })).toHaveAttribute("href", "/learning?tab=publish");
  expect(screen.queryByText("Për t’u dorëzuar")).not.toBeInTheDocument();
  expect(screen.queryByText("Progresi yt")).not.toBeInTheDocument();
});

test("a part that fails does not claim there is nothing to do, and can be loaded again", async () => {
  serve({ "/learning/overview": "down" }); mount();
  expect(await screen.findByText(/Orët dhe detyrat nuk u ngarkuan/)).toBeInTheDocument();
  serve();
  fireEvent.click(screen.getByRole("button", { name: "Provo përsëri" }));
  expect(await screen.findByRole("heading", { name: "Hyr në një grup mësimor" })).toBeInTheDocument();
});
