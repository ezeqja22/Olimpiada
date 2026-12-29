import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axios from "axios";
import ForumDetail from "./ForumDetail";
import { applyChatEvent } from "./hooks/useForumLive";

vi.mock("axios", () => ({ default: Object.assign(vi.fn(), { get: vi.fn() }) }));
vi.mock("./components/Header", () => ({ default: () => null }));
vi.mock("./components/SiteFooter", () => ({ default: () => null }));
vi.mock("./components/ToastProvider", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("./components/ConfirmProvider", () => ({ useConfirm: () => ({ confirm: vi.fn(() => Promise.resolve(true)) }) }));
vi.mock("./context/LanguageContext", () => ({ useLanguage: () => ({ lang: "en" }) }));
const me = { id: 1, role: "student" };
vi.mock("./context/AuthContext", () => ({ useAuth: () => ({ currentUser: me }) }));

const message = (id, author_id, content) => ({ id, author_id, content, message_type: "text", author: { username: author_id === 1 ? "arta" : "ben" }, created_at: `2026-01-01T10:${id}:00`, is_pinned: false, reply_count: 0 });
let sockets, answers, asked;
class FakeSocket {
  constructor(url) { this.url = url; this.readyState = 1; this.sent = []; sockets.push(this); }
  send(text) { this.sent.push(JSON.parse(text)); }
  close() { this.readyState = 3; }
  tell(data) { act(() => this.onmessage({ data: JSON.stringify(data) })); }
  end(code) { this.readyState = 3; act(() => this.onclose({ code })); }
}
const count = (path) => asked.filter((entry) => entry === path).length;
const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  sockets = [];
  asked = [];
  window.WebSocket = FakeSocket;
  localStorage.setItem("token", "secret");
  answers = {
    "/my-forums": [{ id: 2, title: "Algebra", unread_count: 0 }, { id: 3, title: "Geometry", unread_count: 1 }],
    "/2": { id: 2, title: "Algebra", member_count: 3, max_members: 50, is_member: true, user_role: "member", creator_id: 9 },
    "/2/members": [], "/2/online-count": { online_count: 0, members: [] }, "/2/problems?limit=200": [], "/2/typing": { typing_users: [] },
    "/2/messages": [message(11, 2, "First")],
  };
  axios.mockImplementation(async ({ method, url, data }) => {
    const path = url.split("/auth/forums")[1];
    asked.push(`${method} ${path}`);
    if (method === "post" && path === "/2/messages") return { data: message(20, 1, data.content) };
    if (method !== "get") return { data: path.endsWith("/online") ? { last_seen: "2026-01-01T10:15:00" } : {} };
    return { data: await answers[path] };
  });
});
afterEach(() => { vi.useRealTimers(); window.WebSocket = undefined; localStorage.clear(); });

const open = async () => {
  const view = render(<MemoryRouter initialEntries={["/forum/2"]}><Routes><Route path="/forum/:forumId" element={<ForumDetail />} /></Routes></MemoryRouter>);
  await screen.findByText("First");
  sockets[0].onopen();
  sockets[0].tell({ type: "ready" });
  await settle();
  return view;
};

test("the login goes in the first text, not in the address", async () => {
  await open();
  expect(sockets[0].url).toBe("ws://127.0.0.1:8000/auth/forums/2/live");
  expect(sockets[0].sent[0]).toEqual({ type: "hello", token: "secret" });
  expect(sockets[0].sent).toContainEqual({ type: "here" });
});

test("messages arrive without asking, and the regular requests stop", async () => {
  await open();
  const before = asked.length;
  sockets[0].tell({ type: "message", message: message(12, 2, "Live one") });
  expect(screen.getByText("Live one")).toBeInTheDocument();
  sockets[0].tell({ type: "deleted", id: 11 });
  expect(screen.queryByText("First")).not.toBeInTheDocument();
  await settle(20_000);
  expect(asked.length).toBe(before);
});

test("typing shows at once, goes with the message, and never names the reader", async () => {
  await open();
  sockets[0].tell({ type: "typing", user_id: 1, username: "arta", active: true });
  expect(screen.queryByText(/is typing/)).not.toBeInTheDocument();
  sockets[0].tell({ type: "typing", user_id: 2, username: "ben", active: true });
  expect(screen.getByText("ben is typing…")).toBeInTheDocument();
  sockets[0].tell({ type: "message", message: message(12, 2, "Done") });
  expect(screen.queryByText(/is typing/)).not.toBeInTheDocument();
  sockets[0].tell({ type: "typing", user_id: 2, username: "ben", active: true });
  await settle(6_500);
  expect(screen.queryByText(/is typing/)).not.toBeInTheDocument();
});

test("the list beside the chat counts new messages of other forums only", async () => {
  await open();
  const rail = screen.getByRole("navigation", { name: "My forums" });
  const last_message = { author: "ben", message_type: "text", text: "Look here", created_at: "2026-01-01T11:00:00" };
  sockets[0].tell({ type: "activity", forum_id: 3, author_id: 2, last_message });
  expect(within(rail).getByText("ben: Look here")).toBeInTheDocument();
  expect(within(rail).getByText("2", { exact: false, selector: "em" })).toBeInTheDocument();
});

test("a sent message appears once, although it also arrives live", async () => {
  await open();
  fireEvent.change(screen.getByLabelText("Message"), { target: { value: "Mine" } });
  expect(sockets[0].sent).toContainEqual({ type: "typing", active: true });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  sockets[0].tell({ type: "message", message: message(20, 1, "Mine") });
  await waitFor(() => expect(screen.getByLabelText("Message")).toHaveValue(""));
  expect(document.querySelectorAll('[data-message-id="20"]')).toHaveLength(1);
});

test("a lost connection returns, catches up, and meanwhile the page asks regularly", async () => {
  await open();
  sockets[0].end(1006);
  answers["/2/messages"] = [message(13, 2, "Missed"), message(11, 2, "First")];
  await settle(2_000);
  expect(sockets).toHaveLength(2);
  const before = count("get /2/messages");
  await settle(4_000);
  expect(count("get /2/messages")).toBeGreaterThan(before);
  expect(screen.getByText("Missed")).toBeInTheDocument();
  sockets[1].tell({ type: "ready" });
  await settle();
  const after = count("get /2/messages");
  await settle(20_000);
  expect(count("get /2/messages")).toBe(after);
});

test("an old answer does not remove a message that arrived while it was on its way", async () => {
  await open();
  let answer;
  answers["/2/messages"] = new Promise((resolve) => { answer = resolve; });
  await settle(60_000);
  sockets[0].tell({ type: "message", message: message(12, 2, "In between") });
  await act(async () => answer([message(11, 2, "First")]));
  expect(screen.getByText("In between")).toBeInTheDocument();
});

test("a member who is removed from a private forum sees why", async () => {
  await open();
  axios.mockImplementation(() => Promise.reject(Object.assign(new Error("403"), { response: { status: 403 } })));
  sockets[0].end(4403);
  expect(await screen.findByRole("heading", { name: "This forum is private" })).toBeInTheDocument();
});

test("closing the page tells the server through the connection", async () => {
  const view = await open();
  view.unmount();
  expect(sockets[0].sent.at(-1)).toEqual({ type: "leave" });
  expect(sockets[0].readyState).toBe(3);
  expect(count("delete /2/online")).toBe(0);
});

test("events change only their own message", () => {
  const rows = [message(11, 2, "a"), { ...message(12, 2, "b"), is_pinned: true }];
  expect(applyChatEvent(rows, { type: "pinned", id: 11 }).map((row) => row.is_pinned)).toEqual([true, false]);
  expect(applyChatEvent(rows, { type: "replies", id: 12, count: 4 }).map((row) => row.reply_count)).toEqual([0, 4]);
  expect(applyChatEvent([message(13, 2, "late")], { type: "message", message: message(12, 2, "early") }).map((row) => row.id)).toEqual([12, 13]);
});
