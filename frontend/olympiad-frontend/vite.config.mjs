import { defineConfig } from "vitest/config";
import { loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { PAGES, pageHead, renderHead } from "./src/seo.mjs";

/** Writes one HTML file for each public page, so its title and description arrive before the app starts. */
const publicPages = () => ({
  name: "public-pages",
  apply: "build",
  writeBundle({ dir }) {
    const html = readFileSync(join(dir, "index.html"), "utf8");
    for (const path of Object.keys(PAGES)) {
      const file = join(dir, path, "index.html");
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, renderHead(html, pageHead(path)));
    }
  },
});

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "REACT_APP_");

  return {
    plugins: [react(), publicPages()],
    define: {
      "process.env.REACT_APP_API_URL": JSON.stringify(
        env.REACT_APP_API_URL || process.env.REACT_APP_API_URL || "",
      ),
    },
    test: {
      globals: true,
      environment: "jsdom",
      setupFiles: "./src/setupTests.js",
    },
  };
});
