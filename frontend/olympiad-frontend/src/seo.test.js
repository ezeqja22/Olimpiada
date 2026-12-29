import { PAGES, isListed, olympiadHead, pageHead, plainText, problemHead, renderHead, shorten, sitemapXml } from "./seo.mjs";
import page from "../api/page.mjs";
import sitemap from "../api/sitemap.mjs";

vi.mock("node:fs/promises", async (original) => {
  const readFile = async () => '<head><meta\n name="description"\n content="old" /><title>Olimpiada</title></head>';
  return { ...(await original()), default: { readFile }, readFile };
});

const response = () => {
  const res = { headers: {}, setHeader: (name, value) => { res.headers[name] = value; } };
  res.status = (code) => { res.code = code; return res; };
  res.send = (body) => { res.body = body; return res; };
  return res;
};
const answer = (status, data) => ({ ok: status === 200, status, json: async () => data });
const problem = { id: 5, title: "Teori numri", description: 'Gjeni $\\frac{a}{b} \\geq 2$ "<b>" $&', subject: "Mathematics", year: 2024, author: { username: "secret_member" }, updated_at: "2026-12-29T12:12:21.435092" };

afterEach(() => vi.unstubAllGlobals());

test("formulas become readable text and long text ends at a word", () => {
  expect(plainText("$f:\\mathbb{N}\\rightarrow\\mathbb{N}$, $\\frac{1}{1-x}$")).toBe("f:N→N, 1/(1-x)");
  expect(plainText("$a_{n+2}=\\frac{a_{n+1}^2}{a_{n}}$")).toBe("a_(n+2)=(a_(n+1)^2)/(a_n)");
  expect(shorten("një dy tre katër", 11)).toBe("një dy tre…");
});

test("every public page has its own title and description", () => {
  const heads = Object.keys(PAGES).map((path) => pageHead(path));
  expect(new Set(heads.map((head) => head.title)).size).toBe(heads.length);
  heads.forEach((head) => expect(head.description.length).toBeLessThanOrEqual(160));
  expect(pageHead("/feed/", "en").title).toContain("olympiad problems");
});

test("private, form and unknown pages are not listed", () => {
  ["/", "/feed", "/problem/12", "/olympiads/imo"].forEach((path) => expect(isListed(path)).toBe(true));
  ["/login", "/user/someone", "/forum/3", "/progress/4", "/admin", "/nonsense", "/constructor"].forEach((path) => expect(isListed(path)).toBe(false));
});

test("a problem's page carries its escaped text and never its author", () => {
  const html = renderHead("<title>x</title>", problemHead(problem));
  expect(html).toContain("<title>Teori numri, Matematikë 2024 · Olimpiada</title>");
  expect(html).toContain("a/b ≥ 2 &quot;&lt;b&gt;&quot; &amp;");
  expect(html).not.toContain("secret_member");
});

test("an olympiad's title shows its short name once", () => {
  expect(olympiadHead({ slug: "imo", name: "Olimpiada Ndërkombëtare e Matematikës", acronym: "IMO", importance: "" }).title).toBe("Olimpiada Ndërkombëtare e Matematikës (IMO) · Olimpiada");
  expect(olympiadHead({ slug: "cogito", name: "Olimpiada COGITO", acronym: "COGITO", importance: "" }).title).toBe("Olimpiada COGITO · Olimpiada");
});

test("the page function answers found, missing and backend trouble", async () => {
  const open = async (reply) => { vi.stubGlobal("fetch", vi.fn(reply)); const res = response(); await page({ query: { kind: "problem", id: "5" } }, res); return res; };
  const found = await open(async () => answer(200, problem));
  expect(found.code).toBe(200);
  expect(found.body).toContain('rel="canonical" href="https://science-pioneers.vercel.app/problem/5"');
  expect(found.body).not.toContain("old");
  const missing = await open(async () => answer(404));
  expect(missing.code).toBe(404);
  expect(missing.body).toContain("noindex");
  const down = await open(async () => { throw new Error("down"); });
  expect(down.code).toBe(200);
  expect(down.body).not.toContain("noindex");
  expect(down.headers["Cache-Control"]).toBe("no-store");
});

test("the sitemap reads every page of problems and is never cut short", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url) => answer(200, url.includes("olympiads") ? [{ slug: "imo" }]
    : { total_pages: 2, problems: [{ ...problem, id: url.endsWith("page=2") ? 6 : 5 }] })));
  const res = response();
  await sitemap({}, res);
  ["/homepage", "/olympiads/imo", "/problem/5", "/problem/6"].forEach((path) => expect(res.body).toContain(path + "</loc>"));
  expect(res.body).toContain("<lastmod>2026-12-29</lastmod>");
  expect(res.body).not.toContain("secret_member");
  vi.stubGlobal("fetch", vi.fn(async () => answer(500)));
  const failed = response();
  await sitemap({}, failed);
  expect(failed.code).toBe(503);
  expect(sitemapXml([{ path: "/feed" }])).not.toContain("lastmod");
});
