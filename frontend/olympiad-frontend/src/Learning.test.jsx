import React from "react";
import {beforeEach, expect, test, vi} from "vitest";
import {fireEvent, render, screen, waitFor} from "@testing-library/react";
import {MemoryRouter} from "react-router-dom";
import Learning from "./Learning";
import {api} from "./learningApi";

vi.mock("./context/LanguageContext", () => ({useLanguage: () => ({lang: "en"})}));
vi.mock("./MathRenderer", () => ({default: () => null}));
vi.mock("./learningApi", () => ({api: {post: vi.fn(), delete: vi.fn()}}));
const classroom = {
  id: 7, title: "Algebra", teacher: "creator", subject: "Mathematics", level: "9",
  description: "", manage: true, manage_teachers: true, members: [], lessons: [],
  teachers: [{id: 1, username: "creator", creator: true}, {id: 2, username: "colleague"}],
};

function show(room) {
  const reload = vi.fn().mockResolvedValue(undefined);
  render(<MemoryRouter><Learning data={{classrooms: [room], can_teach: true, is_admin: true}}
    reload={reload} onNavigate={vi.fn()}/></MemoryRouter>);
  return reload;
}

beforeEach(() => {
  vi.clearAllMocks();
  api.post.mockResolvedValue({});
  api.delete.mockResolvedValue({});
});

test("creator can add another teacher and remove an additional teacher", async () => {
  const reload = show(classroom);
  fireEvent.change(screen.getByLabelText("Teacher username"), {target: {value: " newteacher "}});
  fireEvent.click(screen.getByRole("button", {name: "Add teacher"}));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/classrooms/7/teachers", {username: "newteacher"}));
  await screen.findByText("Teacher added.");
  expect(reload).toHaveBeenCalled();
  expect(screen.queryByRole("button", {name: "Remove teacher creator"})).not.toBeInTheDocument();
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  fireEvent.click(screen.getByRole("button", {name: "Remove teacher colleague"}));
  await waitFor(() => expect(api.delete).toHaveBeenCalledWith("/classrooms/7/teachers/2"));
  await screen.findByText("Teacher removed.");
  confirm.mockRestore();
});

test("co-teachers see teaching controls but cannot change teacher assignments or archive", () => {
  show({...classroom, manage_teachers: false});
  expect(screen.getByRole("button", {name: "Add lesson"})).toBeInTheDocument();
  expect(screen.queryByRole("button", {name: "Add teacher"})).not.toBeInTheDocument();
  expect(screen.queryByRole("button", {name: "Archive"})).not.toBeInTheDocument();
});
