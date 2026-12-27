/**
 * @vitest-environment jsdom
 *
 * Mobile UX 30-Day Sprint Wave 11F regression guards (atlas-guest-portal):
 * 1. SecurityDepositPage (/booking/:bookingId/deposit): no nested <main>, real <h1> landmark on loading/unavailable states, >=44px recovery & back-to-booking links, compact vertical rhythm without blank min-h-screen void.
 * 2. FaqPage & FaqPage.css (/faq): >=44px <summary> rows with gap, >=44px Related Policy/Terms pill links with readable tracking, >=44px LegalLayout tab pills and topic links, full-width mobile WhatsApp CTA.
 * 3. FavoritesPage & CollaborativeTripWishlistBoard (/favorites): >=44px header links (Manage preferences, Back to home, View own wishlist), 16px (text-base) mobile inputs to prevent iOS Safari auto-zoom, full-width mobile wishlist creation form & empty-state CTA.
 * 4. GalleryPage (/gallery): compact mobile top padding & pill rhythm so property filter select stays clear of fixed bottom overlays on 360x800, >=44px interactive controls, graceful fallback on broken image URLs, humanized Vacation Rentals segment label, preserved contrast tokens.
 * 5. GiftCertificatesPage (/gift-certificates): no nested <main>, framed Atlastays surface card, >=44px Back to home recovery link on unavailable state, >=44px & 16px (text-base) mobile form inputs/textarea to prevent iOS auto-zoom, semantic brand CTA tokens.
 */
import "@testing-library/jest-dom/vitest";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();

describe("Mobile UX Sprint Wave 11F regression guards (guest portal)", () => {
  it("SecurityDepositPage removes nested <main>, renders <h1> in unavailable/loading states, and provides >=44px recovery link", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/SecurityDepositPage.tsx"), "utf8");
    expect(src).not.toContain("<main");
    expect(src).toContain("const showStandaloneHeading = !stay || phase === \"loading\";");
    expect(src).toContain("inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center");
    expect(src).toContain("inline-flex min-h-[44px] items-center px-3 text-brand underline");
  });

  it("FaqPage and FaqPage.css enforce >=44px summary toggles, related policy links, legal nav tabs, and topic links", () => {
    const tsx = fs.readFileSync(path.join(root, "src/pages/FaqPage.tsx"), "utf8");
    const css = fs.readFileSync(path.join(root, "src/pages/FaqPage.css"), "utf8");
    expect(tsx).toContain("flex min-h-[44px] items-center justify-between gap-3 py-1 cursor-pointer");
    expect(tsx).toContain("inline-flex min-h-[44px] items-center text-xs uppercase tracking-[0.08em]");
    expect(tsx).toContain("inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2");
    expect(css).toContain(".faq-page .legal-layout-header nav a { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; }");
    expect(css).toContain(".faq-page .section-nav--collapsible a { min-height: 44px; display: flex; align-items: center; }");
  });

  it("FavoritesPage and CollaborativeTripWishlistBoard enforce >=44px links and 16px mobile inputs", () => {
    const fav = fs.readFileSync(path.join(root, "src/pages/FavoritesPage.tsx"), "utf8");
    const board = fs.readFileSync(path.join(root, "src/components/marketplace/CollaborativeTripWishlistBoard.tsx"), "utf8");
    expect(fav).toContain("inline-flex min-h-[44px] items-center text-sm text-text-muted underline");
    expect(fav).toContain("inline-flex min-h-[44px] items-center text-sm text-brand-primary underline");
    expect(fav).toContain("inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-brand-primary");
    expect(board).toContain("min-h-[44px] w-full sm:w-56 min-w-0 rounded-xl border border-border px-3 py-2 text-base sm:text-sm");
    expect(board).toContain("min-h-[44px] min-w-0 flex-1 rounded-lg border border-border px-3 py-1.5 text-base sm:text-sm");
    expect(board).toContain("inline-flex min-h-[44px] items-center text-sm font-semibold text-text-primary hover:underline");
  });

  it("GalleryPage compacts mobile top padding/pills, keeps >=44px 16px filters, handles image errors, and humanizes Vacation Rentals", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/GalleryPage.tsx"), "utf8");
    expect(src).toContain("pt-6 pb-20 sm:py-12 lg:py-20");
    expect(src).toContain("min-h-[44px] text-sm sm:text-base font-semibold");
    expect(src).toContain("if (token.includes(\"vacation\")) return \"Vacation Rentals\";");
    expect(src).toContain("setBrokenUrls((prev) => (prev[item.url] ? prev : { ...prev, [item.url]: true }))");
  });

  it("GiftCertificatesPage removes nested <main>, frames content in Atlastays surface card, and enforces 16px >=44px inputs", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/GiftCertificatesPage.tsx"), "utf8");
    expect(src).not.toContain("<main");
    expect(src).toContain("rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1");
    expect(src).toContain("mt-1 block min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-3 py-2 text-base sm:text-sm");
    expect(src).toContain("bg-cta-primary px-4 py-3 text-sm font-semibold text-[var(--text-on-cta)]");
    expect(src).toContain("t('favorites.backToHome')");
  });
});
