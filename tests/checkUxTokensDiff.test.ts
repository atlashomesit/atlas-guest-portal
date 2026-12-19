/**
 * @vitest-environment node
 *
 * Unit tests for Process P1 diff-only design-token & mobile-ergonomics guard
 * (`scripts/check-ux-tokens-diff.mjs`).
 */
import { describe, expect, it } from "vitest";
// @ts-expect-error ESM script without .d.ts declaration
import { analyzeUnifiedDiff, isTargetFile } from "../scripts/check-ux-tokens-diff.mjs";

function makeDiff(filePath: string, addedLines: string[], contextLines: string[] = []): string {
  const body = [
    ...contextLines.map((l) => ` ${l}`),
    ...addedLines.map((l) => `+${l}`),
  ].join("\n");
  return [
    `diff --git a/${filePath} b/${filePath}`,
    "index 0000000..1111111 100644",
    `--- a/${filePath}`,
    `+++ b/${filePath}`,
    `@@ -1,${contextLines.length} +1,${contextLines.length + addedLines.length} @@`,
    body,
  ].join("\n");
}

describe("scripts/check-ux-tokens-diff.mjs (Process P1 diff-only guard)", () => {
  it("scopes strictly to non-test src/**/*.{ts,tsx,css} files", () => {
    expect(isTargetFile("src/components/Card.tsx")).toBe(true);
    expect(isTargetFile("src/styles/app.css")).toBe(true);
    expect(isTargetFile("src/utils/tokens.ts")).toBe(true);
    expect(isTargetFile("src/components/Card.test.tsx")).toBe(false);
    expect(isTargetFile("src/__tests__/card.spec.ts")).toBe(false);
    expect(isTargetFile("scripts/check-ux-tokens-diff.mjs")).toBe(false);
  });

  it("flags hardcoded extreme z-index values (>=9000) unless annotated with token-exception", () => {
    const bad = analyzeUnifiedDiff(
      makeDiff("src/components/Banner.tsx", [
        '<div className="fixed inset-0 z-[9999]">Bad tailwind</div>',
        '<div style={{ zIndex: 99999 }}>Bad inline</div>',
      ]),
    );
    expect(bad).toHaveLength(2);
    expect(bad.every((v: { rule: string }) => v.rule === "extreme-z-index")).toBe(true);

    const badCss = analyzeUnifiedDiff(
      makeDiff("src/components/Banner.css", [
        ".banner { z-index: 9999; }",
      ]),
    );
    expect(badCss).toHaveLength(1);
    expect(badCss[0].rule).toBe("extreme-z-index");

    const excused = analyzeUnifiedDiff(
      makeDiff("src/components/Banner.tsx", [
        "/* token-exception: fullscreen lightbox sits above native portals */",
        '<div className="fixed inset-0 z-[9999]">Allowed</div>',
        '<div className="fixed inset-0 z-[var(--z-modal-scrim,90)]">Semantic</div>',
      ]),
    );
    expect(excused).toEqual([]);
  });

  it("flags mobile <input>/<select>/<textarea> with fontSize < 16px or bare text-xs/text-sm, while allowing >=16px and exceptions", () => {
    const bad = analyzeUnifiedDiff(
      makeDiff("src/components/Form.tsx", [
        '<input type="text" style={{ fontSize: 14 }} />',
        '<select className="rounded border text-sm">',
        "</select>",
        '<textarea className="text-xs rounded" />',
      ]),
    );
    expect(bad).toHaveLength(3);
    expect(bad.every((v: { rule: string }) => v.rule === "mobile-input-font-size")).toBe(true);

    const badCss = analyzeUnifiedDiff(
      makeDiff("src/components/Form.css", [
        ".form-card input { font-size: 13px; }",
      ]),
    );
    expect(badCss).toHaveLength(1);
    expect(badCss[0].rule).toBe("mobile-input-font-size");

    const clean = analyzeUnifiedDiff(
      makeDiff("src/components/Form.tsx", [
        '<input type="text" className="text-base md:text-sm" />',
        '<input type="checkbox" className="text-xs" />',
        "/* token-exception: desktop-only hidden filter mirror */",
        '<input type="text" style={{ fontSize: 13 }} />',
        '<select style={{ fontSize: 16 }} />',
      ]),
    );
    expect(clean).toEqual([]);
  });

  it("flags raw animate-pulse without motion-reduce:animate-none and passes motion-safe or shimmer blocks", () => {
    const bad = analyzeUnifiedDiff(
      makeDiff("src/components/Loading.tsx", [
        '<div className="h-6 w-24 animate-pulse bg-bg-muted" />',
      ]),
    );
    expect(bad).toHaveLength(1);
    expect(bad[0].rule).toBe("raw-animate-pulse");

    const clean = analyzeUnifiedDiff(
      makeDiff("src/components/Loading.tsx", [
        '<div className="h-6 w-24 animate-pulse motion-reduce:animate-none bg-bg-muted" />',
        '<div className="atlas-shimmer motion-reduce:animate-none h-6 w-24 rounded" />',
        "/* token-exception: legacy pulse wrapped by global reduced-motion rule */",
        '<div className="animate-pulse" />',
      ]),
    );
    expect(clean).toEqual([]);
  });

  it("ignores deleted lines and untouched context lines", () => {
    const diff = [
      "diff --git a/src/components/Old.tsx b/src/components/Old.tsx",
      "--- a/src/components/Old.tsx",
      "+++ b/src/components/Old.tsx",
      "@@ -1,3 +1,2 @@",
      ' <div className="animate-pulse">pre-existing context</div>',
      '-<div className="z-[9999]">deleted</div>',
      '+<div className="atlas-shimmer motion-reduce:animate-none">clean</div>',
    ].join("\n");
    expect(analyzeUnifiedDiff(diff)).toEqual([]);
  });
});
