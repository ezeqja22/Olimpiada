import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { idleLimit, SESSION_ACTIVITY_KEY, publishActivity, sharedActivity } from "./session";
import { notificationTarget } from "./components/NotificationBell";
vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const token = (claims) => `x.${btoa(JSON.stringify(claims))}.y`;
const Status = () => <p>{useAuth().authLoading ? "loading" : useAuth().currentUser?.username || "signed out"}</p>;

beforeEach(() => { vi.clearAllMocks(); localStorage.setItem("token", token({ iat: 100, exp: 700 })); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); localStorage.clear(); sessionStorage.clear(); });

test("the inactivity limit follows the token the server issued", () => {
  expect(idleLimit(token({ iat: 100, exp: 7300 }))).toBe(7200 * 1000);
  expect(idleLimit("broken")).toBe(2 * 60 * 60 * 1000);
});

test("a lost connection keeps the session and recovers when online", async () => {
  axios.get.mockRejectedValueOnce(new Error("offline"));
  render(<AuthProvider><Status /></AuthProvider>);
  await screen.findByText("signed out");
  expect(localStorage.getItem("token")).not.toBeNull();
  axios.get.mockResolvedValueOnce({ data: { username: "arta" } });
  window.dispatchEvent(new Event("online"));
  await screen.findByText("arta");
});

test("a rejected session is removed", async () => {
  axios.get.mockRejectedValueOnce({ response: { status: 401 } });
  render(<AuthProvider><Status /></AuthProvider>);
  await waitFor(() => expect(localStorage.getItem("token")).toBeNull());
});

test("notifications open the page they are about, only inside the site", () => {
  expect(notificationTarget({ type: "comment", data: { problem_id: 4 } })).toBe("/problem/4");
  expect(notificationTarget({ type: "forum_reply", data: { forum_id: 2, message_id: 9 } })).toBe("/forum/2/thread/9");
  expect(notificationTarget({ type: "follow", data: { username: "arta b" } })).toBe("/user/arta%20b");
  expect(notificationTarget({ type: "new_result", data: { link: "/courses" } })).toBe("/courses");
  expect(notificationTarget({ type: "new_result", data: { link: "//evil.example" } })).toBeNull();
  expect(notificationTarget({ type: "forum_deleted", data: { forum_id: 2 } })).toBeNull();
  expect(notificationTarget({ type: "like", data: null })).toBeNull();
});


// Fake time simulates an old tab without waiting for the real server timeout.
const START_TIME = 1_790_000_000_000;
const serverToken = (sid, issued = START_TIME, duration = 120) =>
  token({ sid, user_id: 1, iat: issued / 1000, exp: issued / 1000 + duration });

async function mountSession(sid = "old-session") {
  vi.useFakeTimers();
  vi.setSystemTime(START_TIME);
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  axios.get.mockResolvedValue({ data: { username: "arta" } });
  axios.post.mockResolvedValue({ data: {} });
  localStorage.setItem("token", serverToken(sid));
  render(<AuthProvider><Status /></AuthProvider>);
  await act(async () => {});
  expect(screen.getByText("arta")).toBeInTheDocument();
  return visibility;
}

test("a stale tab cannot sign out a fresh login even if the storage event is delayed", async () => {
  await mountSession();
  vi.setSystemTime(START_TIME + 300_000);
  const fresh = serverToken("new-session", Date.now());
  localStorage.setItem("token", fresh);
  // The timer sees the new token before a delayed cross-tab storage event.
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  expect(localStorage.getItem("token")).toBe(fresh);
  expect(axios.post).not.toHaveBeenCalledWith(expect.stringContaining("/access/session/logout"), expect.anything(), expect.anything());
});

test("activity in another tab prevents a visible but idle tab from signing out", async () => {
  await mountSession("shared");
  vi.setSystemTime(START_TIME + 121_000);
  publishActivity(localStorage.getItem("token"), Date.now(), true);
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  expect(localStorage.getItem("token")).toBe(serverToken("shared"));
  expect(axios.post).not.toHaveBeenCalled();
});

test("a background tab cannot revoke a session on its own", async () => {
  const visibility = await mountSession();
  visibility.mockReturnValue("hidden");
  vi.setSystemTime(START_TIME + 300_000);
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  expect(localStorage.getItem("token")).toBe(serverToken("old-session"));
  expect(axios.post).not.toHaveBeenCalled();
});

test("a genuinely inactive visible session is still signed out", async () => {
  await mountSession();
  vi.setSystemTime(START_TIME + 121_000);
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  expect(localStorage.getItem("token")).toBeNull();
  expect(axios.post).toHaveBeenCalledWith(expect.stringContaining("/access/session/logout"), {}, expect.anything());
  expect(screen.getByText("signed out")).toBeInTheDocument();
});

test("activity is tied to session ID and does not carry over from another login", () => {
  const old = serverToken("old");
  const fresh = serverToken("fresh");
  localStorage.setItem("token", fresh);
  publishActivity(fresh, START_TIME, true);
  expect(sharedActivity(fresh, START_TIME)).toBe(START_TIME);
  expect(sharedActivity(old, START_TIME)).toBeNull();
  publishActivity(old, START_TIME + 10_000, true);
  expect(JSON.parse(localStorage.getItem(SESSION_ACTIVITY_KEY)).sid).toBe("fresh");
});

test("token rotation for the same session is not treated as a new login", async () => {
  await mountSession("same-session");
  vi.setSystemTime(START_TIME + 121_000);
  const rotated = serverToken("same-session", Date.now());
  localStorage.setItem("token", rotated);
  await act(async () => {
    window.dispatchEvent(new StorageEvent("storage", { key: "token", newValue: rotated }));
  });
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  expect(localStorage.getItem("token")).toBeNull();
  expect(axios.post).toHaveBeenCalledWith(expect.stringContaining("/access/session/logout"), {}, expect.anything());
});
