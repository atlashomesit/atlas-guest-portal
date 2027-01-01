/**
 * @vitest-environment jsdom
 *
 * Mobile UX round 2 (w204-g1), phones only: FAQ page switcher, gallery filter chips, tap height of legal-page phone links.
 */
import fs from "node:fs";
import path from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { QrMenuLanguageSwitcher } from "../../components/pos/QrMenuLanguageSwitcher";

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), "src/pages", file), "utf8");

describe("Mobile UX R2 w204-g1", () => {
  it("the legal page switcher is one row of four on phones", () => {
    const layout = fs.readFileSync(path.join(process.cwd(), "src/components/legal/LegalLayout.tsx"), "utf8");
    expect(layout).toContain("max-sm:grid-cols-4 max-sm:gap-0.5 max-sm:p-1");
    expect(layout).toContain("max-sm:min-w-0 max-sm:px-0 max-sm:whitespace-nowrap");
    expect(read("FaqPage.css")).toMatch(
      /@media \(max-width: 639px\) \{\s*\.faq-page \.legal-layout-header nav \{ display: grid; grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); \}/,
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

  it("/privacy sticks the topics bar under the header on phones", () => {
    expect(read("PrivacyPage.css")).toContain(
      ".privacy-page .privacy-topics { position: sticky; top: var(--measured-nav-height, var(--nav-height)); z-index: calc(var(--z-sticky) - 1);",
    );
  });

  it("the QR menu language chips fade only the edge with hidden chips on phones", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    render(<QrMenuLanguageSwitcher value="en" onChange={() => {}} />);
    const row = screen.getByTestId("qr-menu-language-switcher");
    Object.defineProperties(row, { scrollWidth: { value: 500 }, clientWidth: { value: 300 } });
    fireEvent.scroll(row);
    expect(row.style.maskImage).toBe("linear-gradient(to right, black, black calc(100% - 32px), transparent)");
    row.scrollLeft = 200;
    fireEvent.scroll(row);
    expect(row.style.maskImage).toBe("linear-gradient(to right, transparent, black 32px, black)");
    vi.unstubAllGlobals();
  });

  it("/policies stacks the phone links at a 44px tap height on phones", () => {
    const src = read("Policies.tsx");
    expect(src).toContain("max-sm:flex-col max-sm:items-start max-sm:gap-y-0");
    expect(src.match(/max-sm:inline-flex max-sm:min-h-11 max-sm:items-center/g)).toHaveLength(2);
  });
});
