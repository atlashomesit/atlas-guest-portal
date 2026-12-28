/**
 * @vitest-environment jsdom
 *
 * Mobile UX 30-Day Sprint Wave 9F regression guards (atlas-guest-portal):
 * 1. PosCustomerDisplayGuestPage (/pos/display): Atlastays brand tokens (no off-brand #2563eb / #0f172a), no nested <main>, >=48px controls, responsive bill grid.
 * 2. AboutPage (/about): shrink-0 icons, defined lavender tokens (no undefined bg-secondary/10), warm brand SVG palette, compact mobile padding.
 * 3. LlmsTxtPage (/ai-info): real <h1> landmark, no nested <main>, Atlastays surface tokens (no slate-50/slate-200), mobile overflow-wrap guard.
 * 4. Amenities (/amenities): compact mobile top padding (no py-24 dead void), stacked >=44px single-line CTA links on mobile, wrapping section headers.
 * 5. BecomeHost (/become-a-host): >=44px "Sign in to the admin portal" & toast close button, brand CTA fallback (#c04528), responsive stepper & 1-col mobile grids.
 * 6. BlogHome (/blog): compact mobile top padding, WCAG AA text-primary-dark eyebrow, >=44px category filter chips.
 */
import "@testing-library/jest-dom/vitest";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();

describe("Mobile UX Sprint Wave 9F regression guards (guest portal)", () => {
  it("PosCustomerDisplayGuestPage uses Atlastays brand tokens, >=48px controls, and no nested <main>", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/PosCustomerDisplayGuestPage.tsx"), "utf8");
    expect(src).not.toContain("#2563eb");
    expect(src).not.toContain("#0f172a");
    expect(src).not.toContain("#1e293b");
    expect(src).not.toContain("<main");
    expect(src).toContain("var(--cta-primary, #c04528)");
    expect(src).toContain("minHeight: 48");
    expect(src).toContain("minmax(min(100%, 280px), 1fr)");
  });

  it("AboutPage prevents icon flex-shrinking, uses defined lavender tokens, and warm brand SVG palette", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/AboutPage.tsx"), "utf8");
    expect(src).toContain("CheckCircle2 className=\"w-5 h-5 shrink-0 text-primary-dark mt-1\"");
    expect(src).toContain("w-11 h-11 shrink-0 rounded-xl");
    expect(src).not.toContain("bg-secondary/10");
    expect(src).not.toContain("#6366f1");
    expect(src).not.toContain("#22d3ee");
    expect(src).toContain("var(--lavender-soft,#efe8f8)");
  });

  it("LlmsTxtPage provides an h1 landmark, no nested <main>, and Atlastays surface tokens", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/LlmsTxtPage.tsx"), "utf8");
    expect(src).not.toContain("<main");
    expect(src).not.toContain("bg-slate-50");
    expect(src).not.toContain("border-slate-200");
    expect(src).toContain("<h1");
    expect(src).toContain("bg-bg-surface");
    expect(src).toContain("[overflow-wrap:anywhere]");
  });

  it("Amenities trims mobile top void and stacks >=44px single-line CTA links", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/Amenities.tsx"), "utf8");
    expect(src).not.toContain("py-24");
    expect(src).toContain("py-8 sm:py-14 lg:py-20");
    expect(src).toContain("flex flex-col sm:flex-row gap-3 w-full sm:w-auto");
    expect(src).toContain("min-h-[44px] w-full sm:w-auto whitespace-nowrap");
    expect(src).toContain("flex flex-wrap items-center");
  });

  it("BecomeHost enforces >=44px admin sign-in link, >=44px toast close target, responsive stepper, and brand fallbacks", () => {
    const tsx = fs.readFileSync(path.join(root, "src/pages/BecomeHost.tsx"), "utf8");
    const css = fs.readFileSync(path.join(root, "src/pages/BecomeHost.css"), "utf8");
    expect(tsx).not.toContain("#2563eb");
    expect(tsx).toContain("var(--cta-primary, #c04528)");
    expect(tsx).toContain("inline-flex items-center min-h-[44px]");
    expect(tsx).toContain("grid grid-cols-1 sm:grid-cols-2");
    expect(tsx).toContain("become-host-stepper");
    expect(css).toContain(".Toastify__toast .Toastify__close-button");
    expect(css).toContain("min-width: 44px;");
    expect(css).toContain("min-height: 44px;");
  });

  it("BlogHome trims mobile top padding, uses AA text-primary-dark, and >=44px category chips", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/blog/BlogHome.tsx"), "utf8");
    expect(src).not.toContain("py-24");
    expect(src).toContain("py-8 sm:py-14 lg:py-20");
    expect(src).toContain("text-primary-dark");
    expect(src).toContain("btn-chip min-h-[44px]");
  });
});
