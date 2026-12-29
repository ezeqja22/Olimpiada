import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axios from "axios";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { LanguageProvider } from "./context/LanguageContext";
import ToastProvider from "./components/ToastProvider";
import NotificationBell from "./components/NotificationBell";
import Notifications from "./Notifications";
import { joinLikes } from "./notices";
vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));

const now = new Date().toISOString().slice(0, -1);
const like = (id, actor, subject = "60°", fields) => ({ id, type: "like", title: "T", message: "M", data: null, is_read: false, created_at: now, actor, subject, answer: null, ...fields });
const invitation = { id: 50, type: "classroom_invitation", title: "Ftesë", message: "Gjeometri", data: { link: "/learning", invitation_id: 7 }, is_read: false, created_at: now, actor: "arben", subject: "Gjeometri", answer: "pending" };
const result = { id: 51, type: "new_result", title: "T", message: "Bravo", data: { link: "/progress", score: 85, out_of: 100 }, is_read: true, created_at: now, actor: null, subject: "Detyra 2", answer: null };
let rows;

beforeEach(() => {
  vi.clearAllMocks(); localStorage.setItem("language", "sq");
  axios.get.mockImplementation((url, options) => Promise.resolve({ data: url.endsWith("unread-count") ? { unread_count: 2 }
    : rows.slice(options.params.offset, options.params.offset + options.params.limit) }));
  axios.put.mockResolvedValue({ data: {} }); axios.post.mockResolvedValue({ data: {} });
});
afterEach(() => { cleanup(); localStorage.clear(); });

const show = (at) => render(<MemoryRouter initialEntries={[at]}><LanguageProvider><ToastProvider>
  <NotificationBell /><Routes><Route path="/notifications" element={<Notifications />} /><Route path="*" element={<p>other page</p>} /></Routes>
</ToastProvider></LanguageProvider></MemoryRouter>);

test("likes of one problem share a line and stay unread while one of them is", () => {
  const [first, second, ...none] = joinLikes([like(1, "ana", "A", { is_read: true }), like(2, "beni", "B"), like(3, "beni", "A"), like(4, "ana", "A", { data: { problem_id: 9 } })]);
  expect(none).toEqual([]);
  expect(first).toMatchObject({ ids: [1, 3, 4], actors: ["ana", "beni"], is_read: false, data: { problem_id: 9 } });
  expect(second.ids).toEqual([2]);
});

test("the bell shows invitations first, and See all opens the full page", async () => {
  rows = [like(1, "ana"), like(2, "beni"), like(3, "era"), invitation, result];
  show("/");
  fireEvent.click(await screen.findByRole("button", { name: "Njoftimet, 2 të palexuara" }));
  const panel = await screen.findByRole("dialog", { name: "Njoftimet" });
  const lines = await within(panel).findAllByRole("listitem");
  expect(lines.map((line) => line.querySelector(".notice__text").textContent.replace(", e palexuar", ""))).toEqual([
    "arben të fton në grupin Gjeometri", "ana, beni dhe 1 tjetër pëlqyen 60°", "Detyra 2 u vlerësua"]);
  expect(lines[2].textContent).toContain("85 nga 100");
  fireEvent.click(within(panel).getByRole("link", { name: "Shiko të gjitha" }));
  expect(await screen.findByRole("heading", { level: 1, name: "Njoftimet" })).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("answering sends the choice and replaces the buttons", async () => {
  rows = [invitation];
  show("/notifications");
  fireEvent.click(await screen.findByRole("button", { name: "Prano" }));
  expect(await screen.findByText("E pranove.")).toBeTruthy();
  expect(axios.post.mock.calls[0].slice(0, 2)).toEqual([expect.stringContaining("/learning/invitations/7"), { accept: true }]);
  expect(screen.queryByRole("button", { name: "Prano" })).toBeNull();
});

test("older notifications load on request, without repeats", async () => {
  rows = Array.from({ length: 130 }, (_, i) => ({ ...like(i, `m${i}`), type: "follow", subject: null }));
  show("/notifications");
  await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(100));
  rows = [{ ...rows[0], id: 999 }, ...rows]; // One arrived in between.
  fireEvent.click(screen.getByRole("button", { name: "Shfaq më të vjetrat" }));
  await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(130));
  expect(screen.queryByRole("button", { name: "Shfaq më të vjetrat" })).toBeNull();
});
