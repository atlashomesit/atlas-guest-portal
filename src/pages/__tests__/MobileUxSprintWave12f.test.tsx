/**
 * @vitest-environment jsdom
 *
 * Mobile UX 30-Day Sprint Wave 12F regression guards (atlas-guest-portal):
 * 1. GroupHoldBookingPage (/group & /group/:token): Atlastays surface card framing, real <h1> on loading state, >=44px WhatsApp & Back-to-home recovery CTAs on ended/all-booked/not-found states, >=44px & 16px (text-base) mobile guest claim inputs (name/phone/email) to prevent iOS Safari auto-zoom, semantic CTA contrast tokens.
 * 2. GroupPickupPage (/group-pickup/:code): Atlastays surface card framing, >=44px Back-to-home recovery CTA on expired/missing links, >=44px & 16px (text-base) mobile pickup inputs with explicit Beds label and semantic brand primary CTA.
 * 3. GuestGuidebookPage (/guide/:tenantSlug/:listingId): >=44px Google Maps link, Copy Wi-Fi password button (>=44x44px), tel: host contact link, full-width mobile PDF button, break-all Wi-Fi password wrapping, and >=44px Back-to-home recovery link on not-found QR state.
 * 4. MarketplaceHostProfilePage (/host/:slug): removes nested <main> landmarks, renders real <h1> on missing/loading states, frames content in Atlastays surface cards, enforces >=44px Back-to-stays, All-stays, and listing title links.
 * 5. HouseRulesAcceptPage (/house-rules/:bookingRef): removes blank min-h-screen void, renders real <h1> landmark on loading/error states, provides >=44px Back-to-home recovery link on missing/terminal links, enforces >=44px PDF link & semantic CTA contrast tokens.
 * 6. CommunicationPreferences (/communication-preferences no-token fallback): raises all 4 inline fallback links (My bookings, Saved homes, WhatsApp phone, support email) to >=44px tap targets (inline-flex items-center min-h-[44px]).
 */
import "@testing-library/jest-dom/vitest";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();

describe("Mobile UX Sprint Wave 12F regression guards (guest portal)", () => {
  it("GroupHoldBookingPage frames lookup/empty states in Atlastays cards, provides >=44px recovery CTAs, and enforces 16px >=44px claim inputs", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/GroupHoldBookingPage.tsx"), "utf8");
    expect(src).toContain("rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1");
    expect(src).toContain("min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-3 py-2 text-base sm:text-sm");
    expect(src).toContain("inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-[#15803d]");
    expect(src).toContain("t('favorites.backToHome')");
    expect(src).toMatch(/data-testid="group-claim-name"[\s\S]{0,420}text-base sm:text-sm/);
    expect(src).toMatch(/data-testid="group-claim-phone"[\s\S]{0,420}text-base sm:text-sm/);
    expect(src).toMatch(/data-testid="group-claim-email"[\s\S]{0,420}text-base sm:text-sm/);
  });

  it("GroupPickupPage frames pickup in Atlastays card, adds >=44px recovery CTA, labels Beds, and enforces 16px >=44px inputs with brand CTA", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/GroupPickupPage.tsx"), "utf8");
    expect(src).toContain("rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1");
    expect(src).toContain("min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-3 py-2 text-base sm:text-sm");
    expect(src).toContain("bg-[color:var(--cta-primary)] px-4 py-3 text-sm font-semibold text-[var(--text-on-cta)]");
    expect(src).toContain("t('marketplace.beds')");
    expect(src).toContain("t('favorites.backToHome')");
  });

  it("GuestGuidebookPage enforces >=44px maps, copy-wifi, and tel links plus Back-to-home recovery on not-found QR state", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/GuestGuidebookPage.tsx"), "utf8");
    expect(src).not.toContain("min-h-[40px]");
    expect(src).toContain("inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-brand-primary");
    expect(src).toContain("inline-flex min-h-[44px] items-center text-sm font-medium text-brand-primary underline underline-offset-2");
    expect(src).toContain("mt-1 inline-flex min-h-[44px] items-center text-sm font-semibold text-brand-primary underline underline-offset-2");
    expect(src).toContain("t('favorites.backToHome')");
  });

  it("MarketplaceHostProfilePage removes nested <main>, renders <h1> in all states, and enforces >=44px links", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/MarketplaceHostProfilePage.tsx"), "utf8");
    expect(src).not.toContain("<main");
    expect(src).toContain("<h1 className=\"text-xl font-semibold text-text-primary\">{t('sweep.hostProfileNotFound')}</h1>");
    expect(src).toContain("<h1 className=\"text-xl font-semibold text-text-primary\">{t('sweep.loadingHostProfile')}</h1>");
    expect(src).toContain("inline-flex min-h-[44px] items-center text-sm font-medium text-brand-primary underline underline-offset-2");
    expect(src).toContain("inline-flex min-h-[44px] w-full items-center font-semibold text-text-primary hover:underline");
  });

  it("HouseRulesAcceptPage removes min-h-screen void, adds standalone <h1>, >=44px recovery & PDF links, and semantic CTA text tokens", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/HouseRulesAcceptPage.tsx"), "utf8");
    expect(src).not.toContain("min-h-screen");
    expect(src).toContain("const showStandaloneHeading = loading || !data;");
    expect(src).toContain("inline-flex min-h-[44px] items-center text-sm font-medium text-brand-primary underline underline-offset-2 mb-4");
    expect(src).toContain("text-[var(--text-on-cta)]");
    expect(src).toContain("t('favorites.backToHome')");
  });

  it("CommunicationPreferences no-token fallback raises all 4 inline links to >=44px (inline-flex items-center min-h-[44px])", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/CommunicationPreferences.tsx"), "utf8");
    const fallbackStart = src.indexOf("t('sweep.openTheSecureLinkFromYour')");
    expect(fallbackStart).toBeGreaterThan(-1);
    const fallbackSection = src.slice(fallbackStart);
    const matches = fallbackSection.match(/inline-flex items-center min-h-\[44px\]/g) ?? [];
    expect(matches.length).toBeGreaterThanOrEqual(4);
  });
});
