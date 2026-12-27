import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import BookReader from "./BookReader";

vi.mock("axios", () => ({ default: { get: vi.fn() } }));
vi.mock("./catalogue", () => ({ API: "", authHeaders: () => ({ Authorization: "Bearer synthetic" }) }));

const doc = { id: 14, title: "Synthetic book", page_count: 12, kind: "book" };
const response = page => ({ data: new Blob([String(page)], { type: "image/jpeg" }) });
const number = url => Number(url.split("/").at(-1));
const previous = () => screen.getAllByRole("button", { name: "Previous page" })[0];
const next = () => screen.getAllByRole("button", { name: "Next page" })[0];
const image = page => screen.findByRole("img", { name: `Page ${page}, Synthetic book` });
const jump = page => {
  fireEvent.change(screen.getByRole("textbox", { name: "Page" }), { target: { value: String(page) } });
  fireEvent.click(screen.getByRole("button", { name: "Go" }));
};

beforeEach(() => {
  axios.get.mockReset();
  axios.get.mockImplementation(url => Promise.resolve(response(number(url))));
  vi.stubGlobal("URL", Object.assign(class extends URL {}, {
    createObjectURL: vi.fn(() => "blob:reader-test"),
    revokeObjectURL: vi.fn(),
  }));
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("turns to a prefetched page and back without a second request", async () => {
  render(<BookReader doc={doc} sq={false} />);
  await image(1);
  expect(previous()).toBeDisabled();
  await waitFor(() => expect(axios.get.mock.calls.some(([url]) => number(url) === 2)).toBe(true));
  fireEvent.click(next());
  await image(2);
  fireEvent.click(previous());
  await image(1);
  expect(axios.get.mock.calls.filter(([url]) => number(url) === 1)).toHaveLength(1);
  expect(axios.get.mock.calls.filter(([url]) => number(url) === 2)).toHaveLength(1);
});

test("keeps the current page during a jump and ignores a cancelled response", async () => {
  let resolveSlow;
  axios.get.mockImplementation(url => number(url) === 5
    ? new Promise(resolve => { resolveSlow = resolve; })
    : Promise.resolve(response(number(url))));
  render(<BookReader doc={doc} sq={false} />);
  await image(1);
  jump(5);
  await waitFor(() => expect(resolveSlow).toBeTypeOf("function"));
  expect(screen.getByRole("img", { name: "Page 1, Synthetic book" })).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("Opening page 5");
  jump(12);
  await image(12);
  expect(next()).toBeDisabled();
  await act(async () => resolveSlow(response(5)));
  expect(screen.getByRole("img", { name: "Page 12, Synthetic book" })).toBeInTheDocument();
});

test("keyboard navigation and denied access respect the existing protected endpoint", async () => {
  axios.get.mockImplementation(url => number(url) === 3
    ? Promise.reject({ response: { status: 403 } })
    : Promise.resolve(response(number(url))));
  render(<BookReader doc={doc} sq={false} />);
  await image(1);
  fireEvent.keyDown(document.body, { key: "ArrowRight" });
  await image(2);
  fireEvent.keyDown(document.body, { key: "ArrowRight" });
  expect(await screen.findByRole("alert")).toHaveTextContent("Access denied");
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  expect(next()).toBeDisabled();
  expect(axios.get.mock.calls.every(([url, config]) =>
    url.startsWith("/core/library/14/pages/") && config.headers.Authorization === "Bearer synthetic"
  )).toBe(true);
});
