import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// PERF-150: no web font may hide text while it loads. "optional" (no layout shift, TASK-7822) and "swap" both qualify.
const SAFE_DISPLAY = /display=(swap|optional)\b/;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === "__tests__" ? [] : files(path);
    return /\.(tsx?|css)$/.test(e.name) && !/\.test\./.test(e.name) ? [path] : [];
  });
}

describe("web font loading policy", () => {
  const sources = ["index.html", ...files("src")].map((path) => ({ path, text: readFileSync(path, "utf8") }));

  it("every Google Fonts stylesheet says how text shows while it loads", () => {
    const urls = sources.flatMap(({ text }) => text.match(/https:\/\/fonts\.googleapis\.com\/css2?\?[^"')\s]+/g) ?? []);
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.filter((url) => !SAFE_DISPLAY.test(url))).toEqual([]);
  });

  it("every @font-face declares font-display", () => {
    const blocks = sources.flatMap(({ text }) => text.match(/@font-face\s*\{[^}]*\}/g) ?? []);
    expect(blocks.filter((block) => !/font-display:\s*(swap|optional)/.test(block))).toEqual([]);
  });
});
