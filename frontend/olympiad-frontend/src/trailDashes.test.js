import { expect, test } from "vitest";
import { dashesUpTo } from "./trailDashes";

// The trail once jumped from empty to complete because its length was rounded to whole pixels.
test("the trail grows with the distance travelled", () => {
  expect(dashesUpTo(0)).toBe("0.0 99999");
  expect(dashesUpTo(12)).toBe("12.0 99999");
  expect(dashesUpTo(28)).toBe("20.0 99999");
  expect(dashesUpTo(76)).toBe("20 13 20 13 10.0 99999");
});
