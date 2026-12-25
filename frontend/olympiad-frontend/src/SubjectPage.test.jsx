import React from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axios from "axios";
import SubjectPage from "./SubjectPage";

vi.mock("axios", () => ({ default: { get: vi.fn() } }));
vi.mock("./context/AuthContext", () => ({ useAuth: () => ({ currentUser: null }) }));
vi.mock("./context/LanguageContext", () => ({ useLanguage: () => ({ lang: "sq" }) }));
vi.mock("./components/Layout", () => ({ default: ({ children }) => <main>{children}</main> }));
vi.mock("./components/ToastProvider", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("./hooks/useFeatureSettings", () => ({ useFeatureSettings: () => ({ checkFeatureEnabled: () => true }) }));

const mount = () => render(<MemoryRouter initialEntries={["/subject/physics"]}><Routes><Route path="/subject/:subject" element={<SubjectPage />} /></Routes></MemoryRouter>);
const problem = (page) => ({ id: page, title: `Problemi ${page}`, description: "", subject: "Physics", level: "Klasa 10", created_at: "2026-05-17T10:00:00" });

beforeEach(() => {
  localStorage.clear();
  window.scrollTo = vi.fn();
});

test("moves to the next page and back to the first", async () => {
  axios.get.mockImplementation((url) => {
    const page = Number(new URL(url, "http://localhost").searchParams.get("page"));
    return Promise.resolve({ data: { problems: [problem(page)], total_pages: 2, total_problems: 11 } });
  });
  mount();
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Fizikë");
  await screen.findByText("Problemi 1");
  fireEvent.click(screen.getByRole("button", { name: "Më tej" }));
  await screen.findByText("Problemi 2");
  await waitFor(() => expect(screen.getByRole("button", { name: "Më parë" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Më parë" }));
  await screen.findByText("Problemi 1");
});

test("a visitor without an account reads problems but gets no member names or member buttons", async () => {
  axios.get.mockResolvedValue({ data: { problems: [{ ...problem(1), author: { id: 4, username: "arta" } }], total_pages: 1, total_problems: 1 } });
  mount();
  await screen.findByText("Problemi 1");
  expect(screen.queryByText("arta")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Pëlqej" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Ruaj problemin" })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Krijo llogari" })).toHaveAttribute("href", "/signup");
});

test("a failed request is not shown as an empty subject", async () => {
  axios.get.mockRejectedValue(new Error("offline"));
  mount();
  expect(await screen.findByRole("alert")).toHaveTextContent("Problemet nuk u ngarkuan");
  expect(screen.queryByText("Ende nuk ka probleme")).not.toBeInTheDocument();
});
