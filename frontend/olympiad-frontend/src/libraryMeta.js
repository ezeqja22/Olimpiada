export const BOOK_LEVELS = ["Beginner", "Intermediate", "Advance"];
export const LIBRARY_KINDS = {
  book: ["Libër", "Book"], magazine: ["Revistë", "Magazine"],
  booklet: ["Booklet", "Booklet"], training: ["Material trajnimi", "Training material"],
};
export const titleKey = value => String(value ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
export const LIBRARY_SUBJECTS = [
  ["Mathematics", "Matematikë"], ["Computer Science", "Informatikë"], ["Physics", "Fizikë"],
  ["Chemistry", "Kimi"], ["Biology", "Biologji"], ["Artificial Intelligence", "Inteligjencë artificiale"],
  ["Astronomy", "Astronomi"], ["Geography", "Gjeografi"], ["History", "Histori"],
  ["Albanian Language and Literature", "Gjuhë shqipe dhe letërsi"], ["Other", "Të tjera"],
];
const subjectAliases = Object.fromEntries(LIBRARY_SUBJECTS.flatMap(([key, sq]) => [[titleKey(key),key],[titleKey(sq),key]]));
Object.assign(subjectAliases, {
  math:"Mathematics", maths:"Mathematics", mathematics:"Mathematics", matematika:"Mathematics",
  cs:"Computer Science", it:"Computer Science", ict:"Computer Science", tik:"Computer Science",
  informatics:"Computer Science", informatica:"Computer Science", informatika:"Computer Science",
  "shkenca kompjuterike":"Computer Science", fizika:"Physics", kimia:"Chemistry", biologjia:"Biology",
  ai:"Artificial Intelligence", "inteligjenca artificiale":"Artificial Intelligence",
  gjeografia:"Geography", historia:"History", letersi:"Albanian Language and Literature",
  "gjuhe shqipe":"Albanian Language and Literature", "gjuhe shqipe dhe letersi":"Albanian Language and Literature",
  "gjuhe dhe letersi":"Albanian Language and Literature", "albanian language":"Albanian Language and Literature",
  "other subjects":"Other", tjera:"Other",
});
export const librarySubject = value => {
  const name = String(value ?? "").trim().replace(/\s+/g," ");
  const key=titleKey(name);
  return Object.hasOwn(subjectAliases,key) ? subjectAliases[key] : name || "Other";
};
export const librarySubjectLabel = (value, sq) => {
  const name=librarySubject(value);
  return (sq && LIBRARY_SUBJECTS.find(([key])=>key===name)?.[1]) || name;
};
export const sameLibrarySubject = (a,b) => titleKey(librarySubject(a)) === titleKey(librarySubject(b));
export function librarySubjects(rows) {
  const known=LIBRARY_SUBJECTS.map(([key])=>key);
  const options=new Map(known.map(name=>[titleKey(name),name]));
  for (const row of rows) {
    const subject=librarySubject(row.subject);
    if (!options.has(titleKey(subject))) options.set(titleKey(subject),subject);
  }
  return [...options.values()];
}
export const libraryPath = (subject) => sameLibrarySubject(subject,"Mathematics")
  ? "/library" : "/library?subject="+encodeURIComponent(librarySubject(subject));
export const languageLabel=(code,sq)=>({sq:sq?"Shqip":"Albanian",en:sq?"Anglisht":"English",other:sq?"Gjuhë tjetër":"Other language"})[code] || "";
export const externalLibraryUrl = value => {
  if (!value) return "";
  try { const url=new URL(value); return url.protocol==="https:" && url.hostname && !url.username && !url.password ? url.href : ""; }
  catch { return ""; }
};
const titleCompare = (a, b, language) => String(a.title).localeCompare(String(b.title), language, {sensitivity:"base", numeric:true}) || a.id-b.id;
export function filterLibrary(rows, filters, query, order, language="sq") {
  const words = titleKey(query).trim().split(/\s+/).filter(Boolean);
  const found = rows.filter(row =>
    (!filters.kind || row.kind === filters.kind) &&
    (!filters.subject || sameLibrarySubject(row.subject,filters.subject)) &&
    (!filters.discipline || row.discipline === filters.discipline) &&
    (!filters.language || row.language === filters.language) &&
    (!(filters.kind === "book" && filters.level) || row.level === filters.level) &&
    words.every(word => titleKey([row.title, row.author, row.subject, librarySubjectLabel(row.subject,true), librarySubjectLabel(row.subject,false), row.discipline].join(" ")).includes(word))
  );
  if (order === "newest") return found.sort((a,b)=>b.id-a.id);
  return found.sort((a,b)=>order==="za"?titleCompare(b,a,language):titleCompare(a,b,language));
}
export const popularBooks = rows => rows.filter(row=>row.kind==="book" && Number(row.student_click_count)>0 && row.available)
  .sort((a,b)=>Number(b.student_click_count)-Number(a.student_click_count)||titleCompare(a,b,"sq")).slice(0,10);
