import React from "react";
import {afterEach, beforeEach, expect, test, vi} from "vitest";
import {cleanup, fireEvent, render, screen, waitFor} from "@testing-library/react";
import {MemoryRouter} from "react-router-dom";
import axios from "axios";
import WeeklyAdmin from "./WeeklyAdmin";
import {addWeek, earliestMonday} from "./weeklyCalendar";

vi.mock("./context/LanguageContext", () => ({useLanguage: () => ({lang:"sq"})}));
vi.mock("axios", () => ({default:{get:vi.fn(), post:vi.fn(), delete:vi.fn()}}));
afterEach(cleanup);
beforeEach(() => vi.resetAllMocks());

function setup(rows) {
  axios.get.mockImplementation(async (url) => {
    if (url.endsWith("/queue")) return {data: [...rows].reverse()};
    if (url.endsWith("/detail")) return {data:{id:1, problem:{description:"Find $x^2$."}, official_solution:"Use $$x^2=4.$$"}};
    if (url.endsWith("/submissions")) return {data:[]};
    throw new Error("Unexpected endpoint: " + url);
  });
  return render(<MemoryRouter><WeeklyAdmin/></MemoryRouter>);
}
const makeRows = (n) => Array.from({length:n}, (_, i) => ({id:i+1, week_date:addWeek(earliestMonday(),i),
  status:"scheduled", problem_title:"Problem " + String(i+1).padStart(3,"0"), subject:"Mathematics", level:"Mesatare"}));

test("all 100 problems are ordered and the selected problem renders actual KaTeX",async () => {
  const view = setup(makeRows(100));
  await screen.findByText("Problem 100");
  const dates = [...view.container.querySelectorAll(".weekly-admin-row time")].map((el)=>el.dateTime);
  expect(dates).toEqual(makeRows(100).map((row)=>row.week_date));
  fireEvent.click(screen.getByRole("button",{name:/Problem 001/}));
  await screen.findByText("Zgjidhja zyrtare");
  expect(view.container.querySelectorAll(".weekly-admin-problem-body .katex").length).toBe(2);
  expect(axios.get).toHaveBeenCalledWith(expect.stringContaining("/admin/1/detail"), expect.any(Object));
});

test("adding to an occupied date submits the expected number of shifted weeks",async () => {
  const rows = makeRows(3);
  const view = setup(rows);
  await screen.findByText("Problem 001");
  fireEvent.click(screen.getByRole("button",{name:"Shto problemë"}));
  fireEvent.change(screen.getByLabelText("Data e publikimit (e hënë)"), {target:{value:rows[0].week_date}});
  fireEvent.change(screen.getByLabelText("Titulli"),{target:{value:"A new problem"}});
  fireEvent.change(screen.getByLabelText("Teksti i problemës"),{target:{value:"Find $x$."}});
  fireEvent.change(screen.getByLabelText(/Zgjidhja zyrtare \(private/),{target:{value:"$x=1$"}});
  expect(screen.getByText("Data është e zënë")).toBeTruthy();
  axios.post.mockImplementation(async () => {
    rows.forEach((row) => {row.week_date = addWeek(row.week_date);});
    rows.unshift({id:4, week_date:addWeek(rows[0].week_date,-1), status:"scheduled", problem_title:"A new problem"});
    return {data:{id:4,shifted:rows.slice(1)}};
  });
  const insertedDate = rows[0].week_date;
  fireEvent.submit(view.container.querySelector(".weekly-admin-planner form"));
  await waitFor(() => expect(axios.post).toHaveBeenCalledWith(expect.stringContaining("/admin/insert"),
    expect.objectContaining({week:insertedDate, title:"A new problem", expected_shift_count:3}),expect.any(Object)));
  await screen.findByText("Problema u programua; 3 javë u zhvendosën pa ndryshuar rendin.");
});
