import React from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import AdminCourses from "./AdminCourses";
const confirm = vi.hoisted(() => vi.fn());
vi.mock("./context/LanguageContext", () => ({ useLanguage: () => ({ lang: "en" }) }));
vi.mock("./components/ConfirmProvider", () => ({ useConfirm: () => ({ confirm }) }));
vi.mock("./components/VisualMathEditor", () => ({ default: ({ value, onChange }) => <textarea aria-label="Text" value={value} onChange={(e) => onChange(e.target.value)} /> }));
vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));

const file = { id: 5, name: "notes.pdf", type: "application/pdf", size: 1000 };
const row = { id: 9, kind: "homework", title: "Set 1", subject: "Mathematics", topic: "Algebra", instructions: "", body: "", published_at: "2026-01-02T10:00:00",
  due_at: null, duration_minutes: null, forum_id: null, classroom_id: null, lesson_id: null, files: [file], attempts: 0, can_edit: true };
let items;
beforeEach(() => {
  vi.clearAllMocks();
  items = [row];
  axios.get.mockImplementation((url) => Promise.resolve({ data: url.endsWith("/limits")
    ? { enabled: true, file_bytes: 2000, files: 10, book_bytes: 1, extensions: [".pdf"] } : url.endsWith("/items") ? items : [] }));
  axios.delete.mockResolvedValue({ data: {} });
});
const show = () => render(<MemoryRouter><AdminCourses /></MemoryRouter>);

test("a file is uploaded and published without writing any text", async () => {
  show();
  await waitFor(() => expect(screen.getByRole("button", { name: "Upload files" })).toBeEnabled());
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Inequalities" } });
  fireEvent.click(screen.getByRole("button", { name: "Publish" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Upload a file or write the content");
  const large = new File([new Uint8Array(3000)], "large.pdf"), good = new File(["%PDF-"], "notes.pdf");
  axios.post.mockResolvedValueOnce({ data: file });
  fireEvent.change(screen.getByLabelText("Choose files"), { target: { files: [large, good] } });
  expect(await screen.findByText("notes.pdf")).toBeInTheDocument();
  expect(await screen.findByText(/large.pdf is over/)).toBeInTheDocument();
  axios.post.mockResolvedValueOnce({ data: { id: 1 } });
  fireEvent.click(screen.getByRole("button", { name: "Publish" }));
  expect(await screen.findByText("Published.")).toBeInTheDocument();
  expect(axios.post.mock.calls[1][1]).toMatchObject({ title: "Inequalities", kind: "material", file_ids: [5], body: "", due_at: null, duration_minutes: null });
});

test("a publication is edited in the same form", async () => {
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Edit Set 1" }));
  expect(screen.getByLabelText("Title")).toHaveValue("Set 1");
  expect(screen.getByLabelText("Topic")).toHaveValue("Algebra");
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Set 2" } });
  axios.put.mockResolvedValue({ data: { id: 9 } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect(await screen.findByText("Changes saved.")).toBeInTheDocument();
  expect(axios.put.mock.calls[0][0]).toContain("/items/9");
  expect(axios.put.mock.calls[0][1]).toMatchObject({ title: "Set 2", file_ids: [5], published_at: "2026-01-02T10:00:00" });
  expect(axios.delete).not.toHaveBeenCalled();
});

test("deleting asks first and says when results are kept", async () => {
  items = [{ ...row, attempts: 2 }, { ...row, id: 10, title: "Someone else's", can_edit: false }];
  show();
  confirm.mockResolvedValueOnce(false);
  fireEvent.click(await screen.findByRole("button", { name: "Delete Set 1" }));
  await waitFor(() => expect(confirm.mock.calls[0][0].message).toContain("scores are kept"));
  expect(axios.delete).not.toHaveBeenCalled();
  confirm.mockResolvedValueOnce(true);
  fireEvent.click(screen.getByRole("button", { name: "Delete Set 1" }));
  expect(await screen.findByText("Deleted.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Delete Someone else's" })).not.toBeInTheDocument();
});

test("homework can be a document without text, separate from lesson files", async () => {
  show();
  await waitFor(() => expect(screen.getByRole("button", {name:"Upload homework files"})).toBeEnabled());
  fireEvent.change(screen.getByLabelText("Title"), {target:{value:"Algebra"}});
  fireEvent.change(screen.getByLabelText("Text"), {target:{value:"Lesson content"}});
  axios.post.mockResolvedValueOnce({data:file});
  fireEvent.change(screen.getByLabelText("Choose homework files"), {target:{files:[new File(["%PDF-"],"notes.pdf")]}});
  expect(await screen.findByLabelText("Deadline (optional)")).toBeInTheDocument();
  axios.post.mockResolvedValueOnce({data:{id:1, homework_id:2}});
  fireEvent.click(screen.getByRole("button", {name:"Publish"}));
  expect(await screen.findByText("Published.")).toBeInTheDocument();
  expect(axios.post.mock.calls[1][1]).toMatchObject({file_ids:[], homework_file_ids:[5], homework:""});
});
