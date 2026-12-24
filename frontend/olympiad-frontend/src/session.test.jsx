import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { idleLimit } from "./session";
import { notificationTarget } from "./components/NotificationBell";
vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const token = (claims) => `x.${btoa(JSON.stringify(claims))}.y`;
const Status = () => <p>{useAuth().authLoading ? "loading" : useAuth().currentUser?.username || "signed out"}</p>;

beforeEach(() => { vi.clearAllMocks(); localStorage.setItem("token", token({ iat: 100, exp: 700 })); });
afterEach(() => localStorage.clear());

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
