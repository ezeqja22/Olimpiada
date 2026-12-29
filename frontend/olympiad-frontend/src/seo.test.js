import { PAGES, isListed, olympiadHead, pageHead, renderHead, shorten } from "./seo.mjs";
import sitemap from "../api/sitemap.mjs";

afterEach(() => vi.unstubAllGlobals());
const guide = { slug: "imo", name: "Olimpiada Ndërkombëtare e Matematikës", acronym: "IMO", importance: 'Gara "më" <e madhe> $& në botë' };

test("every public page has its own title and a description that fits in a search result", () => {
  const heads = Object.keys(PAGES).map((path) => pageHead(path));
  expect(new Set(heads.map((head) => head.title)).size).toBe(heads.length);
  heads.forEach((head) => expect(head.description.length).toBeLessThanOrEqual(160));
  expect(pageHead("/feed/", "en").title).toContain("olympiad problems");
  expect(shorten("një dy tre katër", 11)).toBe("një dy tre…");
});

test("problems, private pages, forms and unknown pages are not listed", () => {
  ["/", "/feed", "/olympiads/imo"].forEach((path) => expect(isListed(path)).toBe(true));
  ["/problem/12", "/login", "/user/someone", "/forum/3", "/progress/4", "/admin", "/nonsense", "/constructor"].forEach((path) => expect(isListed(path)).toBe(false));
});

test("an olympiad's page carries its escaped text and its short name once", () => {
  const html = renderHead('<head><meta\n name="description"\n content="old" /><title>x</title></head>', olympiadHead(guide));
  expect(html).toContain("<title>Olimpiada Ndërkombëtare e Matematikës (IMO) · Olimpiada</title>");
  expect(html).toContain("&quot;më&quot; &lt;e madhe&gt; $&amp; në botë");
  expect(html).toContain('rel="canonical" href="https://science-pioneers.vercel.app/olympiads/imo"');
  expect(html).not.toContain("old");
  expect(olympiadHead({ ...guide, name: "Olimpiada COGITO", acronym: "COGITO" }).title).toBe("Olimpiada COGITO · Olimpiada");
});

test("the sitemap lists public pages and olympiads, and fails rather than being cut short", async () => {
  const open = async (reply) => {
    vi.stubGlobal("fetch", vi.fn(async () => reply));
    const res = { setHeader() {}, status(code) { this.code = code; return this; }, send(body) { this.body = body; return this; } };
    await sitemap({}, res);
    return res;
  };
  const found = await open({ ok: true, json: async () => [guide] });
  ["/homepage", "/subject/physics", "/olympiads/imo"].forEach((path) => expect(found.body).toContain(path + "</loc>"));
  expect(found.body).not.toContain("/problem/");
  expect((await open({ ok: false, status: 500 })).code).toBe(503);
});
