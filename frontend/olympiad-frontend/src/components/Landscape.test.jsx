import { render } from "@testing-library/react";
import { expect, test } from "vitest";
import { LevelPeak, ProblemPeak } from "./Landscape";
import { difficultyPeak } from "./difficultyPeak";

const reach = (level) => render(<LevelPeak level={level} />).container.querySelector("svg").dataset.reach;

test("the hill grows from school to international", () => {
  expect(["school", "regional", "national", "balkan_european", "international"].map(reach)).toEqual(["1", "2", "3", "4", "5"]);
});

test("a problem without a competition level gets a flat hill", () => {
  expect([null, undefined, ""].map(reach)).toEqual(["0", "0", "0"]);
});

test("all 101 difficulty percentages have distinct increasing mountain heights", () => {
  const peaks = Array.from({length: 101}, (_, score) => difficultyPeak(score));
  expect(new Set(peaks.map(peak => peak.scale)).size).toBe(101);
  for (let score = 1; score <= 100; score++) expect(peaks[score].scale).toBeGreaterThan(peaks[score - 1].scale);
  expect(peaks[0].snow).toBe(0);
  expect(peaks[100].snow).toBe(1);
});

test("problem mountains keep the editorial icon until an estimate is established", () => {
  const {container} = render(<ProblemPeak problem={{competition_level: "national", difficulty: {provisional: true}}} />);
  expect(container.querySelector("svg").dataset.reach).toBe("3");
  expect(container.querySelector("svg").dataset.difficulty).toBeUndefined();
});

test("each displayed point is the inverse of success and zero is valid", () => {
  const {container, rerender, getByText} = render(<ProblemPeak showRate problem={{difficulty: {score: 65, success_rate: 35, provisional: false}}} />);
  expect(container.querySelector("svg").dataset.difficulty).toBe("65");
  expect(getByText("35% sukses")).toBeTruthy();
  rerender(<ProblemPeak showRate problem={{difficulty: {score: 100, success_rate: 0, provisional: false}}} />);
  expect(container.querySelector("svg").dataset.difficulty).toBe("100");
  expect(getByText("0% sukses")).toBeTruthy();
});
