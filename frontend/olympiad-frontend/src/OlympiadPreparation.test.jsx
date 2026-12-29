import React from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import OlympiadPreparation from "./OlympiadPreparation";

const auth = vi.hoisted(() => ({ currentUser: null, authLoading: false }));
vi.mock("./context/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("./context/LanguageContext", () => ({ useLanguage: () => ({ lang: "sq" }) }));
vi.mock("axios", () => ({ default: { get: vi.fn() } }));
const groups = Array.from({ length: 4 }, (_, i) => ({ title: "Tema " + i, items: Array.from({ length: 5 }, (_, j) => "Detyra " + (5 * i + j + 1)) }));
const guide = { slug: "bmo", preparation: { count: 20, level: "Senior", kind: "problems", groups: groups.map(g => ({ title: g.title, count: 5 })), archives: [{ title: "Arkivi", url: "https://example.org" }] } };
const component = () => <MemoryRouter><OlympiadPreparation guide={guide} /></MemoryRouter>;
beforeEach(() => { vi.clearAllMocks(); auth.currentUser = null; });

test("guest sees count, topics and archive but not private prompts", () => {
  render(component());
  expect(screen.getByText("20")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Arkivi" })).toHaveAttribute("href", "https://example.org");
  expect(screen.getByRole("link", { name: "Hyr për të parë ushtrimet" })).toHaveAttribute("href", "/login");
  expect(screen.queryByText("Detyra 1")).not.toBeInTheDocument();
  expect(axios.get).not.toHaveBeenCalled();
});

test("verified member gets all 20 prompts in four groups; logout hides them", async () => {
  auth.currentUser = { id: 1 };
  axios.get.mockResolvedValue({ data: { groups } });
  const view = render(component());
  await screen.findByText("Detyra 20");
  expect(screen.getAllByText(/^Detyra \d+$/)).toHaveLength(20);
  expect(view.container.querySelectorAll("details")).toHaveLength(4);
  expect(view.container.querySelectorAll("ol")[3]).toHaveAttribute("start", "16");
  auth.currentUser = null;
  view.rerender(component());
  expect(screen.queryByText("Detyra 1")).not.toBeInTheDocument();
});

test("member can retry a failed fetch", async () => {
  auth.currentUser = { id: 1 };
  axios.get.mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ data: { groups } });
  expect(render(component())).toBeTruthy();
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Provo përsëri" }));
  await waitFor(() => expect(screen.getByText("Detyra 20")).toBeInTheDocument());
});
