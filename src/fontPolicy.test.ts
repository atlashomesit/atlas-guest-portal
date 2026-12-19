import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// PERF-150: web fonts load once, from index.html, and never hide text while loading.
const css = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? css(path) : name.endsWith(".css") ? [path] : [];
  });

describe("web font policy", () => {
  const html = readFileSync("index.html", "utf8");
  it("asks no outside server for a font", () => {
    expect(html).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
  });
  it("every font face keeps display=optional and points at a shipped file", () => {
    const faces = html.match(/@font-face\s*\{[^}]*\}/g) ?? [];
    expect(faces.length).toBeGreaterThan(0);
    for (const face of faces) {
      expect(face).toContain("font-display: optional");
      expect(existsSync(`public${/url\("([^"]+)"\)/.exec(face)![1]}`)).toBe(true);
    }
  });
  it("preloads the upright latin files and Cormorant Garamond italic for zero hero oblique fallback", () => {
    const preloads = [...html.matchAll(/rel="preload" href="(\/fonts\/[^"]+)" as="font"/g)].map((m) => m[1]);
    expect(preloads).toEqual([
      "/fonts/dm-sans-latin-wght-normal.woff2",
      "/fonts/cormorant-garamond-latin-wght-normal.woff2",
      "/fonts/cormorant-garamond-latin-wght-italic.woff2",
    ]);
  });
  it("no stylesheet imports a web font, which would block the first paint", () => {
    for (const file of css("src")) expect(readFileSync(file, "utf8")).not.toMatch(/@import[^;]*fonts\.googleapis/);
  });
});
