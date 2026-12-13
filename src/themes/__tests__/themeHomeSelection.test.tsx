import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const THEME_HOMES = [
  "src/themes/coastal/Home.tsx",
  "src/themes/editorial/Home.tsx",
  "src/themes/heritage/Home.tsx",
  "src/themes/noir/Home.tsx",
  "src/themes/photoFirst/Home.tsx",
];

describe("Theme homepages allow text selection and handle hero image errors (UI-014)", () => {
  it.each(THEME_HOMES)("%s does not apply select-none on the homepage root", (relPath) => {
    const src = readFileSync(resolve(process.cwd(), relPath), "utf8");
    expect(src).not.toMatch(/className="[^"]*\bselect-none\b[^"]*"/);
  });

  it.each([
    "src/themes/editorial/Home.tsx",
    "src/themes/noir/Home.tsx",
    "src/themes/photoFirst/Home.tsx",
  ])("%s attaches an onError fallback to the hero img", (relPath) => {
    const src = readFileSync(resolve(process.cwd(), relPath), "utf8");
    expect(src).toContain("onError={() => setHeroFailed(true)}");
  });
});
