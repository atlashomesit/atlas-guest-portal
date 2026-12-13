import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const indexCssPath = resolve(process.cwd(), "src/index.css");

function extractThemeBlock(css: string): string {
  const match = css.match(/@theme\s*\{([\s\S]*?)\}/);
  return match ? match[1] : "";
}

describe("Tailwind v4 @theme semantic color tokens (UI-001, UI-002)", () => {
  it("defines --color-bg-page, --color-brand, and all semantic surface/text/border tokens used across pages & components", () => {
    const css = readFileSync(indexCssPath, "utf8");
    const themeBlock = extractThemeBlock(css);

    const requiredTokens = [
      "--color-bg-primary:",
      "--color-bg-page:",
      "--color-bg-surface:",
      "--color-bg-muted:",
      "--color-bg-subtle:",
      "--color-bg-hover:",
      "--color-bg-inverse:",
      "--color-text-primary:",
      "--color-text-secondary:",
      "--color-text-muted:",
      "--color-text-body:",
      "--color-text-inverse:",
      "--color-brand:",
      "--color-brand-primary:",
      "--color-border-subtle:",
      "--color-border-default:",
      "--color-border-strong:",
    ];

    for (const token of requiredTokens) {
      expect(themeBlock, `missing ${token} in @theme`).toContain(token);
    }
  });
});
