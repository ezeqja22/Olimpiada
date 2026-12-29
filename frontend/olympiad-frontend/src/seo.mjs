// What Google and link previews are told about each public page.
// Shared by the site, the build (vite.config.mjs) and the Vercel functions in api/.

/** The only place to change when the site gets its own domain: sitemap, robots.txt and page addresses follow. */
export const SITE = "https://science-pioneers.vercel.app";

const problemsOf = (sq, en, more) => ({
  title: [`Probleme olimpiade në ${sq}`, `${en} olympiad problems`],
  description: `Probleme ${more} nga olimpiadat kombëtare dhe ndërkombëtare, për nxënësit shqiptarë që përgatiten për garë.`,
});

/** Pages anyone can read. Titles are [Albanian, English]; Google reads the Albanian ones. */
export const PAGES = {
  "/homepage": { title: ["Olimpiada: probleme dhe përgatitje për olimpiadat shkencore", "Olimpiada: problems and training for science olympiads"], description: "Zgjidh probleme olimpiade në matematikë e shkenca, gjej materiale mësimore dhe diskuto me nxënës të tjerë shqiptarë." },
  "/feed": { title: ["Probleme olimpiade në matematikë dhe shkenca", "Maths and science olympiad problems"], description: "Probleme nga olimpiadat kombëtare, ballkanike dhe ndërkombëtare në matematikë, fizikë, kimi, biologji dhe informatikë." },
  "/weekly": { title: ["Problema e javës", "Problem of the week"], description: "Çdo të hënë një problem i ri olimpiade. Dërgo zgjidhjen deri të dielën dhe shiko renditjen e javës." },
  "/olympiads": { title: ["Olimpiadat për nxënësit shqiptarë", "Olympiads for Albanian students"], description: "Udhëzues për olimpiadat kombëtare, ballkanike dhe ndërkombëtare: kush merr pjesë, si funksionojnë fazat dhe si të përgatitesh." },
  "/library": { title: ["Biblioteka: libra dhe teste olimpiadash", "Library: olympiad books and past papers"], description: "Libra dhe broshura me teste nga olimpiada të vendeve të ndryshme, për përgatitje në matematikë e shkenca." },
  "/learning": { title: ["Mësimi: materiale dhe klasa për olimpiada", "Learning: olympiad materials and classes"], description: "Si funksionon mësimi në Olimpiada: materiale, klasa, detyra dhe teste me mësues për nxënësit që përgatiten për olimpiada." },
  "/forums": { title: ["Forumet e olimpiadave", "Olympiad forums"], description: "Forume ku nxënësit shqiptarë diskutojnë probleme olimpiade dhe përgatitjen për gara sipas lëndës." },
  "/teacher/apply": { title: ["Bëhu mësues në Olimpiada", "Become a teacher on Olimpiada"], description: "Apliko si mësues dhe ndihmo nxënësit shqiptarë të përgatiten për olimpiadat në matematikë dhe shkenca." },
  "/faq": { title: ["Pyetje të shpeshta", "Frequently asked questions"], description: "Përgjigje për llogarinë, problemat, forumet dhe përdorimin e faqes Olimpiada." },
  "/support": { title: ["Ndihmë dhe kontakt", "Help and contact"], description: "Na shkruaj për probleme teknike, materialet ose llogarinë tënde në Olimpiada." },
  "/subject/mathematics": problemsOf("matematikë", "Maths", "matematike"),
  "/subject/physics": problemsOf("fizikë", "Physics", "fizike"),
  "/subject/chemistry": problemsOf("kimi", "Chemistry", "kimie"),
  "/subject/biology": problemsOf("biologji", "Biology", "biologjie"),
  "/subject/computer-science": problemsOf("informatikë", "Computer science", "informatike"),
};

export const withSite = title => (title.includes("Olimpiada") ? title : `${title} · Olimpiada`);
const cleanPath = pathname => pathname.replace(/\/+$/, "") || "/";

export function shorten(value, max = 155) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const end = text[max - 1] === " " ? cut.length : Math.max(cut.lastIndexOf(" "), max / 2);
  return `${cut.slice(0, end).trimEnd()}…`;
}

export function pageHead(pathname, lang = "sq") {
  const path = cleanPath(pathname), page = Object.hasOwn(PAGES, path) ? PAGES[path] : null;
  return page && { path, title: withSite(page.title[lang === "en" ? 1 : 0]), description: page.description };
}

export function olympiadHead(guide) {
  const name = guide.acronym && !guide.name.includes(guide.acronym) && !guide.acronym.startsWith("OK ") ? `${guide.name} (${guide.acronym})` : guide.name;
  return { path: `/olympiads/${guide.slug}`, title: `${name} · Olimpiada`, description: shorten(guide.importance) };
}

/** Pages Google may list. Everything else is for members (problems too), a form, or does not exist. */
export const isListed = pathname => {
  const path = cleanPath(pathname);
  return path === "/" || Object.hasOwn(PAGES, path) || /^\/olympiads\/[a-z0-9-]+$/.test(path);
};

const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

/** The built index.html with one page's own title, description and address. */
export function renderHead(html, head) {
  const title = escapeHtml(head.title), description = escapeHtml(head.description), url = escapeHtml(SITE + head.path);
  const tags = [
    `<meta name="description" content="${description}" />`,
    `<link rel="canonical" href="${url}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="Olimpiada" />',
    '<meta property="og:locale" content="sq_AL" />',
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${SITE}/share-512.png" />`,
    '<meta name="twitter:card" content="summary" />',
  ];
  if (head.path === "/homepage") {
    tags.push(`<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "WebSite", name: "Olimpiada", url: `${SITE}/` })}</script>`);
  }
  // Functions as replacements, because an olympiad's text may contain "$&".
  return html
    .replace(/<meta\s+name="description"[^>]*>\s*/, "")
    .replace(/<title>[^<]*<\/title>/, () => `<title>${title}</title>\n    ${tags.join("\n    ")}`);
}

export const sitemapXml = paths => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map(path => `  <url><loc>${escapeHtml(SITE + path)}</loc></url>`).join("\n")}
</urlset>
`;
