import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// PERF-150: web fonts load once, from index.html, and never hide text while loading.
const css = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? css(path) : name.endsWith(".css") ? [path] : [];
  });

describe("web font policy", () => {
  it("every Google Fonts link says display=swap or display=optional", () => {
    const links = readFileSync("index.html", "utf8").match(/https:\/\/fonts\.googleapis\.com\/css2\?[^"']+/g) ?? [];
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link).toMatch(/&display=(swap|optional)$/);
  });
  it("no stylesheet imports a web font, which would block the first paint", () => {
    for (const file of css("src")) expect(readFileSync(file, "utf8")).not.toMatch(/@import[^;]*fonts\.googleapis/);
  });
});
