import { expect, test } from "vitest";
import { competitionReach } from "./Landscape";

test.each([
  ["Klasa 12", 1],
  ["Olimpiada Kombëtare, Faza 3", 2],
  ["Klasa 12, Olimpiada Irlandeze", 2],
  ["JBMO 2024", 3],
  ["Olimpiada Ballkanike", 3],
  ["IMO", 4],
  ["Olimpiadë ndërkombëtare", 4],
  ["University", 0],
  [null, 0],
])("level %s has reach %i", (level, reach) => {
  expect(competitionReach(level)).toBe(reach);
});
