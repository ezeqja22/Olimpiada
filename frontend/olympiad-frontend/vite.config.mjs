import { defineConfig } from "vitest/config";
import { loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { PAGES, SITE, olympiadHead, pageHead, renderHead } from "./src/seo.mjs";

/**
 * Writes one HTML file for each public page, so its title and description arrive before the app starts.
 * An olympiad added after the build still works: the app sets its title until the next build.
 */
const publicPages = (api) => ({
  name: "public-pages",
  apply: "build",
  async writeBundle({ dir }) {
    const html = readFileSync(join(dir, "index.html"), "utf8");
    const write = (head) => {
      const file = join(dir, head.path, "index.html");
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, renderHead(html, head));
    };
    Object.keys(PAGES).forEach((path) => write(pageHead(path)));
    writeFileSync(join(dir, "robots.txt"), `User-agent: *\nDisallow:\n\nSitemap: ${SITE}/sitemap.xml\n`);
    if (!api) return;
    try {
      const response = await fetch(`${api}/public/olympiads`, { signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error(`backend answered ${response.status}`);
      (await response.json()).filter((guide) => /^[a-z0-9-]+$/.test(guide.slug)).forEach((guide) => write(olympiadHead(guide)));
    } catch (error) {
      console.warn(`Olympiad pages keep the general title: ${error.message}`);
    }
  },
});

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "REACT_APP_");
  const api = env.REACT_APP_API_URL || process.env.REACT_APP_API_URL || "";

  return {
    plugins: [react(), publicPages(api)],
    define: {
      "process.env.REACT_APP_API_URL": JSON.stringify(api),
    },
    test: {
      globals: true,
      environment: "jsdom",
      setupFiles: "./src/setupTests.js",
    },
  };
});
