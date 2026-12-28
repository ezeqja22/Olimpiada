export const BOOK_LEVELS = ["Beginner", "Intermediate", "Advance"];
export const LIBRARY_KINDS = {
  book: ["Libër", "Book"], magazine: ["Revistë", "Magazine"],
  booklet: ["Booklet", "Booklet"], training: ["Material trajnimi", "Training material"],
};
export const titleKey = value => String(value ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const titleCompare = (a, b, language) => String(a.title).localeCompare(String(b.title), language, {sensitivity:"base", numeric:true}) || a.id-b.id;
export function filterLibrary(rows, filters, query, order, language="sq") {
  const words = titleKey(query).trim().split(/\s+/).filter(Boolean);
  const found = rows.filter(row =>
    (!filters.kind || row.kind === filters.kind) &&
    (!filters.subject || row.subject === filters.subject) &&
    (!filters.discipline || row.discipline === filters.discipline) &&
    (!(filters.kind === "book" && filters.level) || row.level === filters.level) &&
    words.every(word => titleKey([row.title, row.author, row.subject, row.discipline].join(" ")).includes(word))
  );
  if (order === "newest") return found.sort((a,b)=>b.id-a.id);
  return found.sort((a,b)=>order==="za"?titleCompare(b,a,language):titleCompare(a,b,language));
}
export const popularBooks = rows => rows.filter(row=>row.kind==="book" && Number(row.student_click_count)>0 && row.available)
  .sort((a,b)=>Number(b.student_click_count)-Number(a.student_click_count)||titleCompare(a,b,"sq")).slice(0,10);
