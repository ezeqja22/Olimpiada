import React from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import ReportDetailsModal from "./ReportDetailsModal";
vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
vi.mock("./context/LanguageContext", () => ({ useLanguage: () => ({ lang: "en" }) }));
vi.mock("./components/ToastProvider", () => ({ useToast: () => ({ showToast: vi.fn() }) }));

const report = {
  id: 5, report_type: "comment", target_id: 77, reason: "Spam", status: "under_review", assigned_to: "mod",
  reporter: { id: 3, username: "reporter" }, target_user: { id: 12, username: "author", is_banned: false },
  content: { text: "Rude words", link: "/problem/4" }, created_at: "2026-12-01T10:00:00",
};
const open = () => render(<ReportDetailsModal isOpen reportId={5} onClose={() => {}} currentUser={{ username: "mod", role: "moderator" }} />);
beforeEach(() => { vi.clearAllMocks(); vi.spyOn(window, "prompt").mockReturnValue("Spam"); });

test("a warning goes to the author of the reported comment, not to the comment number", async () => {
  axios.get.mockResolvedValue({ data: report });
  axios.post.mockResolvedValue({ data: {} });
  open();
  expect(await screen.findByText(/Rude words/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Warn User/ }));
  await waitFor(() => expect(axios.post).toHaveBeenCalled());
  expect(axios.post.mock.calls[0][0]).toContain("/admin/users/12/warn");
});

test("no member actions are offered when the account is gone", async () => {
  axios.get.mockResolvedValue({ data: { ...report, target_user: null, content: null } });
  open();
  await screen.findByText("The account or content no longer exists");
  expect(screen.queryByRole("button", { name: /Warn User/ })).not.toBeInTheDocument();
});
