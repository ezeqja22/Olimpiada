import React from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axios from "axios";
import ForumDetail from "./ForumDetail";

vi.mock("axios", () => ({ default: Object.assign(vi.fn(), { get: vi.fn() }) }));
vi.mock("./components/Header", () => ({ default: () => null }));
vi.mock("./components/SiteFooter", () => ({ default: () => null }));
vi.mock("./components/ToastProvider", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("./components/ConfirmProvider", () => ({ useConfirm: () => ({ confirm: vi.fn(() => Promise.resolve(true)) }) }));
vi.mock("./context/LanguageContext", () => ({ useLanguage: () => ({ lang: "en" }) }));
const me = { id: 1, role: "student" };
vi.mock("./context/AuthContext", () => ({ useAuth: () => ({ currentUser: me }) }));

const message = (id, author_id, content, minute, more = {}) => ({ id, author_id, content, message_type: "text", author: { username: author_id === 1 ? "arta" : "ben" }, created_at: `2026-01-01T10:${minute}:00`, is_pinned: false, reply_count: 0, ...more });
const forum = { id: 2, title: "Algebra", member_count: 3, max_members: 50, is_member: true, user_role: "member", creator_id: 9 };
let answers, online;
beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  answers = {
    "/my-forums": [{ id: 2, title: "Algebra", unread_count: 4 }, { id: 3, title: "Geometry", unread_count: 7, last_message: { author: "ben", message_type: "text", text: "Try $x$", created_at: "2026-01-01T09:00:00" } }],
    "/2": forum, "/2/members": [], "/2/online-count": { online_count: 1, members: [{ id: 5, username: "dion" }] },
    "/2/problems?limit=200": [{ id: 8, title: "Newest" }, { id: 7, title: "Shared one" }],
    "/2/typing": { typing_users: [] },
    "/2/messages": [message(13, 1, "Mine", "30"), message(12, 2, "Later", "20", { reply_count: 2 }), message(11, 2, "Earlier", "10"), { ...message(10, 2, "", "05"), message_type: "problem", problem_id: 7 }],
  };
  online = { last_seen: "2026-01-01T10:15:00" };
  axios.mockImplementation(({ method, url }) => {
    if (method !== "get") return Promise.resolve({ data: url.endsWith("/online") ? online : {} });
    const path = url.split("/auth/forums")[1];
    return path in answers ? Promise.resolve({ data: answers[path] }) : Promise.reject(new Error(url));
  });
  axios.get.mockResolvedValue({ data: { id: 7, title: "Shared one", description: "" } });
});
const mount = () => render(<MemoryRouter initialEntries={["/forum/2"]}><Routes><Route path="/forum/:forumId" element={<ForumDetail />} /></Routes></MemoryRouter>);

test("shows the conversation with what is new since the last visit", async () => {
  mount();
  const later = await screen.findByText("Later");
  const order = () => [...document.querySelectorAll(".room-new,[data-message-id]")].map((node) => node.dataset.messageId || "new");
  await waitFor(() => expect(order()).toEqual(["10", "11", "new", "12", "13"]));
  expect(screen.getByText("Mine").closest("article")).toHaveClass("bubble--own");
  expect(later.closest("article")).not.toHaveClass("bubble--own");
  expect(screen.getByRole("link", { name: "2 replies" })).toHaveAttribute("href", "/forum/2/thread/12");
});

test("the list of forums shows the newest message and unread counts, but none for the open forum", async () => {
  mount();
  const rail = await screen.findByRole("navigation", { name: "My forums" });
  await screen.findByText("Later");
  expect(within(rail).getByText("ben: Try x")).toBeInTheDocument();
  expect(within(rail).getByText("7", { exact: false, selector: "em" })).toBeInTheDocument();
  expect(within(rail).queryByText("4", { exact: false, selector: "em" })).not.toBeInTheDocument();
  expect(await within(rail).findByText("arta: Mine")).toBeInTheDocument();
});

test("the side shows the problem that was shared last and who is in the chat", async () => {
  mount();
  const side = await screen.findByRole("complementary", { name: "About this forum" });
  await waitFor(() => expect(within(side).getByRole("heading", { name: "Shared one" })).toBeInTheDocument());
  expect(await within(side).findByText("dion")).toBeInTheDocument();
});

test("a message that fails to send keeps its text", async () => {
  mount();
  const box = await screen.findByLabelText("Message");
  fireEvent.change(box, { target: { value: "My idea" } });
  const answer = axios.getMockImplementation();
  axios.mockImplementation((request) => (request.method === "post" && request.url.endsWith("/messages") ? Promise.reject(new Error("offline")) : answer(request)));
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).toBeEnabled());
  expect(box).toHaveValue("My idea");
  axios.mockImplementation(answer);
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(box).toHaveValue(""));
});

test("works with a server that sends no previews, counts or names yet", async () => {
  answers["/my-forums"] = [{ id: 3, title: "Geometry", subject: "Mathematics" }];
  answers["/2/online-count"] = { online_count: 1 };
  online = { message: "Marked as online" };
  mount();
  expect(await screen.findByText("Later")).toBeInTheDocument();
  expect(screen.getByText("Mathematics")).toBeInTheDocument();
  expect(document.querySelector(".room-new")).toBeNull();
});

test("a visitor who has not joined can read and is invited to join", async () => {
  answers["/2"] = { ...forum, is_member: false, user_role: null };
  mount();
  expect(await screen.findByText("Later")).toBeInTheDocument();
  expect(screen.queryByLabelText("Message")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Join" }));
  await waitFor(() => expect(axios).toHaveBeenCalledWith(expect.objectContaining({ method: "post", url: expect.stringContaining("/forums/2/join") })));
});
