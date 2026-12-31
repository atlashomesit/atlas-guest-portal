/**
 * @vitest-environment jsdom
 *
 * Mobile UX round 2 (w204-g1), phones only: FAQ page switcher, gallery filter chips, tap height of legal-page phone links.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), "src/pages", file), "utf8");

describe("Mobile UX R2 w204-g1", () => {
  it("/faq lays the page switcher out two by two on phones", () => {
    expect(read("FaqPage.css")).toMatch(
      /@media \(max-width: 639px\) \{\s*\.faq-page \.legal-layout-header nav \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/,
    );
  });

  it("/gallery keeps the filter chips in one sliding row with an edge fade on phones", () => {
    const src = read("GalleryPage.tsx");
    expect(src).toContain("max-sm:flex-nowrap max-sm:w-0 max-sm:min-w-full max-sm:overflow-x-auto");
    expect(src).toContain("max-sm:[mask-image:linear-gradient(to_right,black_calc(100%-32px),transparent)]");
    expect(src).toContain("max-sm:shrink-0 max-sm:whitespace-nowrap min-h-[44px]");
  });

  it("/privacy gives the contact phone links and the purposes jump link a 44px phone tap height", () => {
    const src = read("PrivacyPage.tsx");
    expect(src.match(/underline max-sm:flex max-sm:min-h-11 max-sm:items-center/g)).toHaveLength(2);
    expect(src).toContain('underline max-sm:inline-flex max-sm:min-h-11 max-sm:items-center" href="#purposes-of-processing"');
  });

  it("/policies stacks the phone links at a 44px tap height on phones", () => {
    const src = read("Policies.tsx");
    expect(src).toContain("max-sm:flex-col max-sm:items-start max-sm:gap-y-0");
    expect(src.match(/max-sm:inline-flex max-sm:min-h-11 max-sm:items-center/g)).toHaveLength(2);
  });
});
