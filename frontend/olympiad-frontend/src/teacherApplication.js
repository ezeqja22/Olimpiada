/** The school levels an applicant can choose. The server stores the values. */
export const teachingLevels = [
  ["lower_secondary", "Klasat 6–9", "Grades 6–9"],
  ["upper_secondary", "Klasat 10–12", "Grades 10–12"],
  ["university", "Universitet", "University"],
];

export const levelNames = (levels, lang) => teachingLevels
  .filter(([value]) => levels?.includes(value)).map(([, sq, en]) => (lang === "sq" ? sq : en)).join(", ");

/** People often leave out the start of an address, but the server needs it. */
export function fullAddress(value) {
  const address = value.trim();
  return !address || /^https?:\/\//i.test(address) ? address : `https://${address}`;
}
