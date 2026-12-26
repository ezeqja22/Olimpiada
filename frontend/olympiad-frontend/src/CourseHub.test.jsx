import React from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import CourseHub from "./CourseHub";
vi.mock("./context/LanguageContext",()=>({useLanguage:()=>({lang:"en"})}));
vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock("./components/SectionIntro", () => ({
  default: ({ title }) => <h2>{title}</h2>,
}));
vi.mock("./MathRenderer", () => ({ default: ({ text }) => <div>{text}</div> }));
const item = {
  id: 8,
  title: "Timed reasoning",
  kind: "test",
  subject: "Mathematics",
  instructions: "Explain",
  duration_minutes: 30,
};
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  axios.get.mockResolvedValue({ data: [item] });
});
test("viewing a test does not start it; the server clock controls the countdown", async () => {
  render(
    <MemoryRouter>
      <CourseHub />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "View test" }));
  expect(axios.post).not.toHaveBeenCalled();
  expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  axios.post.mockResolvedValue({
    data: {
      server_now: "2020-01-01T12:00:00",
      deadline: "2020-01-01T12:30:00",
      body: "Question",
    },
  });
  fireEvent.click(screen.getByRole("button", { name: "Start timed test" }));
  expect(await screen.findByRole("timer")).toHaveTextContent("30:00");
  expect(
    screen.getByRole("button", { name: "Submit answer" }),
  ).not.toBeDisabled();
});
test("failed submission keeps the answer and allows retry", async () => {
  axios.get.mockResolvedValue({
    data: [{ ...item, kind: "homework", body: "Question" }],
  });
  render(
    <MemoryRouter>
      <CourseHub />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "View homework" }));
  fireEvent.change(screen.getByLabelText("Your answer"), {
    target: { value: "My reasoning" },
  });
  axios.post.mockRejectedValue(new Error("offline"));
  fireEvent.click(screen.getByRole("button", { name: "Submit answer" }));
  await screen.findByText(/Your answer is still here/);
  expect(screen.getByLabelText("Your answer")).toHaveValue("My reasoning");
});
test("reviewed work displays the learner feedback without starting a new attempt", async () => {
  axios.get.mockResolvedValue({
    data: [
      {
        ...item,
        my_attempt: {
          submitted_at: "2020-01-01",
          graded_at: "2020-01-02",
          score: 85,
          feedback: "Good explanation",
        },
      },
    ],
  });
  render(
    <MemoryRouter>
      <CourseHub />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "View test" }));
  expect(screen.getByText(/85\/100/)).toBeInTheDocument();
  expect(axios.post).not.toHaveBeenCalled();
});

test("the written answer is handed in once when the time ends", async () => {
  render(<MemoryRouter><CourseHub /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "View test" }));
  axios.post.mockResolvedValueOnce({
    data: { server_now: "2020-01-01T12:00:00", deadline: "2020-01-01T12:00:02", body: "Question" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Start timed test" }));
  fireEvent.change(await screen.findByLabelText("Your answer"), { target: { value: "x = 2" } });
  axios.post.mockResolvedValue({ data: {} });
  await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(2), { timeout: 4000 });
  expect(axios.post.mock.calls[1][0]).toContain("/items/8/submit");
  expect(axios.post.mock.calls[1][1]).toEqual({ answers: "x = 2" });
  await screen.findByText(/Answer submitted/);
  expect(axios.post).toHaveBeenCalledTimes(2);
});

test("an unsent answer is still there after the page is opened again", async () => {
  axios.get.mockResolvedValue({ data: [{ ...item, id: 9, kind: "homework", body: "Question" }] });
  const view = render(<MemoryRouter><CourseHub /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "View homework" }));
  fireEvent.change(screen.getByLabelText("Your answer"), { target: { value: "Half a proof" } });
  view.unmount();
  render(<MemoryRouter><CourseHub /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "View homework" }));
  expect(screen.getByLabelText("Your answer")).toHaveValue("Half a proof");
});

test("materials are grouped by subject and topic, apart from homework and tests", async () => {
  const row = (id, values) => ({ id, title: "Item " + id, kind: "material", subject: "Mathematics", topic: "", published_at: "2026-01-01T10:00:00", files: [], ...values });
  axios.get.mockResolvedValue({ data: [
    row(1, { topic: "Geometry" }), row(2, { topic: "Algebra" }), row(3, { topic: "algebra" }), row(4),
    row(5, { subject: "Physics", topic: "Optics" }), row(6, { kind: "homework" }), row(7, { kind: "test", duration_minutes: 20 }),
  ] });
  render(<MemoryRouter><CourseHub /></MemoryRouter>);
  const math = await screen.findByRole("region", { name: "Mathematics" });
  expect([...math.querySelectorAll("summary")].map((s) => s.textContent)).toEqual(["Algebra 2", "Geometry 1", "General 1"]);
  expect(screen.getByRole("region", { name: "Physics" })).toBeInTheDocument();
  expect(screen.queryByText("Item 6")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Homework 1" }));
  expect(screen.getByText("Item 6")).toBeInTheDocument();
  expect(screen.queryByText("Item 1")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Materials 5" }));
  fireEvent.change(screen.getByLabelText("Search"), { target: { value: "optics" } });
  expect(screen.getByText("Item 5")).toBeInTheDocument();
  expect(screen.queryByText("Item 1")).not.toBeInTheDocument();
});

test("the files of a test arrive only when it starts", async () => {
  render(<MemoryRouter><CourseHub /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "View test" }));
  axios.post.mockResolvedValue({ data: { server_now: "2020-01-01T12:00:00", deadline: "2020-01-01T12:30:00", body: "",
    files: [{ id: 3, name: "exam.pdf", type: "application/pdf", size: 2048 }] } });
  fireEvent.click(screen.getByRole("button", { name: "Start timed test" }));
  expect(await screen.findByRole("button", { name: "Open exam.pdf" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Download exam.pdf" })).toBeInTheDocument();
});
