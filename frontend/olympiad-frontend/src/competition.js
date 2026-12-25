/** The five levels a competition can have, lowest first. The keys match the backend's competition_level. */
const levels = [
  ["school", "School", "Shkollor"],
  ["regional", "Regional", "Rajonal"],
  ["national", "National", "Kombëtar"],
  ["balkan_european", "Balkan or European", "Ballkanik ose evropian"],
  ["international", "International", "Ndërkombëtar"],
];

export const competitionLevels = levels.map(([key]) => key);
export const competitionLabel = (key, lang) => levels.find((level) => level[0] === key)?.[lang === "sq" ? 2 : 1];
