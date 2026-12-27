/**
 * @vitest-environment jsdom
 *
 * Mobile UX 30-Day Sprint Wave 8 regression guards (atlas-guest-portal):
 * 1. ChainSearchPage (/hotels) uses semantic brand CTA tokens (no off-brand indigo-600), 2-col mobile form, and >=44px / 16px controls.
 * 2. SearchPage List/Map toggle meets >=44px mobile touch target.
 * 3. Visually-hidden mobile .pp-crumbs never intercepts pointer events over back-to-results-btn.
 */
import "@testing-library/jest-dom/vitest";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();

describe("Mobile UX Sprint Wave 8 regression guards (guest portal)", () => {
  it("ChainSearchPage uses brand CTA tokens, 2-col mobile grid, and >=44px touch targets", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/ChainSearchPage.tsx"), "utf8");
    expect(src).not.toContain("bg-indigo-600");
    expect(src).toContain("bg-cta-primary");
    expect(src).toContain("grid-cols-2 lg:grid-cols-5");
    expect(src).toContain("min-h-[44px]");
    expect(src).toContain("text-base sm:text-sm");
  });

  it("SearchPage List/Map view buttons meet >=44px mobile height", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/SearchPage.tsx"), "utf8");
    expect(src).toMatch(/min-h-\[44px\][^"]*"[\s\S]{0,160}data-testid="search-view-list"/);
    expect(src).toMatch(/min-h-\[44px\][^"]*"[\s\S]{0,160}data-testid="search-view-map"/);
  });

  it("PropertyDetails mobile visually-hidden .pp-crumbs disables pointer-events", () => {
    for (const rel of [
      "src/components/homepage_components/homepage_Propertydetails/Homepage_PropertyDetails.css",
      "src/themes/heritage/PropertyDetails.css",
    ]) {
      const css = fs.readFileSync(path.join(root, rel), "utf8");
      expect(css).toContain("pointer-events: none;");
    }
  });
});
