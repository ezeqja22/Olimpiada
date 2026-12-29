import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import axios from "axios";

vi.mock("axios", () => ({ default: { get: vi.fn(), put: vi.fn() } }));
const ID = "G-TEST1234";
const views = () => (window.dataLayer || []).filter((entry) => entry[0] === "event").map((entry) => entry[2].page_location.replace(window.location.origin, ""));
const scripts = () => document.querySelectorAll('script[src*="googletagmanager"]');
let go;

async function open(path, id = ID) {
  vi.resetModules();
  axios.get.mockResolvedValue({ data: { ga4_measurement_id: id } });
  const { default: AnalyticsConsent } = await import("./AnalyticsConsent");
  const { default: SiteFooter } = await import("./components/SiteFooter");
  const { LanguageProvider } = await import("./context/LanguageContext");
  const { MemoryRouter, useNavigate } = await import("react-router-dom");
  function Mover() { go = useNavigate(); return null; }
  render(<LanguageProvider><MemoryRouter initialEntries={[path]}><AnalyticsConsent /><Mover /><SiteFooter /></MemoryRouter></LanguageProvider>);
}
beforeEach(() => { localStorage.clear(); localStorage.setItem("olimpiada_language", "en"); });
afterEach(() => {
  cleanup();
  scripts().forEach((script) => script.remove());
  delete window.dataLayer; delete window.gtag; delete window[`ga-disable-${ID}`];
});

test("nothing is loaded before a yes, and then every page is counted once without private parts", async () => {
  await open("/reset-password?token=secret&utm_source=flyer");
  const accept = await screen.findByRole("button", { name: "Accept" });
  expect(scripts()).toHaveLength(0);
  expect(window.dataLayer).toBeUndefined();
  fireEvent.click(accept);
  await vi.waitFor(() => expect(scripts()).toHaveLength(1));
  for (const path of ["/user/arta", "/forum/7/thread/9", "/search?q=arta", "/admin/users", "/problem/12"]) React.act(() => go(path));
  expect(views()).toEqual(["/reset-password?utm_source=flyer", "/user/-", "/forum/-", "/search", "/problem/12"]);
  expect(JSON.stringify(window.dataLayer.map((entry) => [...entry]))).not.toMatch(/secret|arta|admin/);
  expect(scripts()).toHaveLength(1);
});

test("administration pages are switched off, not only skipped", async () => {
  localStorage.setItem("olimpiada_analytics_consent", "granted");
  await open("/homepage");
  await vi.waitFor(() => expect(views()).toEqual(["/homepage"]));
  React.act(() => go("/admin"));
  expect(window[`ga-disable-${ID}`]).toBe(true);
  React.act(() => go("/feed"));
  expect(window[`ga-disable-${ID}`]).toBe(false);
});

test("a yes can be taken back from the footer", async () => {
  localStorage.setItem("olimpiada_analytics_consent", "granted");
  document.cookie = "_ga=1; path=/";
  await open("/homepage");
  fireEvent.click(await screen.findByRole("button", { name: "Statistics choice" }));
  fireEvent.click(screen.getByRole("button", { name: "Refuse" }));
  expect(localStorage.getItem("olimpiada_analytics_consent")).toBe("denied");
  expect(window[`ga-disable-${ID}`]).toBe(true);
  expect(document.cookie).not.toContain("_ga");
  React.act(() => go("/feed"));
  expect(views()).toEqual(["/homepage"]);
});

test("without an ID there is no question and no footer button", async () => {
  await open("/homepage", "");
  await vi.waitFor(() => expect(axios.get).toHaveBeenCalled());
  expect(screen.queryByRole("button", { name: /Accept|Statistics choice/ })).not.toBeInTheDocument();
});
