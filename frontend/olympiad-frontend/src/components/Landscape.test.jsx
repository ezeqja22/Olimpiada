import { render } from "@testing-library/react";
import { expect, test } from "vitest";
import { LevelPeak } from "./Landscape";

const reach = (level) => render(<LevelPeak level={level} />).container.querySelector("svg").dataset.reach;

test("the hill grows from school to international", () => {
  expect(["school", "regional", "national", "balkan_european", "international"].map(reach)).toEqual(["1", "2", "3", "4", "5"]);
});

test("a problem without a competition level gets a flat hill", () => {
  expect([null, undefined, ""].map(reach)).toEqual(["0", "0", "0"]);
});
