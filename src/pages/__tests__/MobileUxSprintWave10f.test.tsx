/**
 * @vitest-environment jsdom
 *
 * Mobile UX 30-Day Sprint Wave 10F regression guards (atlas-guest-portal):
 * 1. CommunicationPreferences (/communication-preferences): >=44px DPDP withdraw/my-data controls, full-width mobile primary CTAs, compact mobile vertical spacing.
 * 2. ContactUs & ComplaintContact (/contact): >=44px direct-contact & quick-link targets, full-width single-line mobile CTAs (no mid-phone wrap), mobile horizontal gutter & >=44px submit/email in ComplaintContact.
 * 3. GuestDetailsPage & StayingGuestFields (/book/:propertySlug/:unitSlug/details): >=44px StayingGuestFields toggle label & 20px checkbox, >=44px Privacy Policy & Guest Terms consent links.
 * 4. BookingConfirmationPage (/booking/:bookingId): framed Atlastays surface cards for not-found/incomplete/load-failed states, >=44px homepage link & brand-token Try Again CTA.
 * 5. CollectPage (/collect/:slug): no nested <main>, real <h1> landmark on loading & error states, >=44px inputs and >=48px tier radio labels with semantic Atlastays surface tokens.
 */
import "@testing-library/jest-dom/vitest";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();

describe("Mobile UX Sprint Wave 10F regression guards (guest portal)", () => {
  it("CommunicationPreferences enforces >=44px DPDP withdraw/my-data actions and compact mobile spacing", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/CommunicationPreferences.tsx"), "utf8");
    expect(src).toContain("py-6 sm:py-12");
    expect(src).toContain("inline-flex min-h-[44px] w-full sm:w-fit items-center justify-center rounded-full bg-[color:var(--cta-primary)]");
    expect(src).toContain("inline-flex min-h-[44px] items-center px-2 -mx-2 text-xs font-semibold text-brand-primary");
    expect(src).toContain("inline-flex min-h-[44px] items-center text-brand-primary underline underline-offset-2");
  });

  it("ContactUs and ComplaintContact enforce >=44px links, no mid-number mobile wrap, and mobile card gutters", () => {
    const tsx = fs.readFileSync(path.join(root, "src/pages/contactus/ContactUs.tsx"), "utf8");
    const css = fs.readFileSync(path.join(root, "src/pages/contactus/ContactUs.css"), "utf8");
    const complaint = fs.readFileSync(path.join(root, "src/components/marketplace/ComplaintContact.tsx"), "utf8");
    expect(tsx).toContain("inline-flex min-h-[44px] items-center text-cta-primary font-semibold");
    expect(tsx).toContain("inline-flex min-h-[44px] items-center font-semibold text-lg text-cta-primary");
    expect(tsx).toContain("inline-flex min-h-[44px] items-center justify-center px-4 py-3 rounded-lg");
    expect(css).toContain("white-space: nowrap;");
    expect(css).toContain(".contact-page .contact-intro > .flex { flex-direction: column; }");
    expect(complaint).toContain("mx-4 sm:mx-auto my-6 sm:my-8");
    expect(complaint).toContain("w-full sm:w-auto min-h-[44px]");
    expect(complaint).toContain("inline-flex min-h-[44px] items-center font-semibold text-cta-primary");
  });

  it("GuestDetailsPage & StayingGuestFields enforce >=44px staying-guest toggle and >=44px consent policy links", () => {
    const staying = fs.readFileSync(path.join(root, "src/components/checkout/StayingGuestFields.tsx"), "utf8");
    const details = fs.readFileSync(path.join(root, "src/pages/booking/GuestDetailsPage.tsx"), "utf8");
    expect(staying).toContain("flex min-h-[44px] items-center justify-between gap-3 cursor-pointer");
    expect(staying).toContain("h-5 w-5 min-h-[20px] min-w-[20px] shrink-0");
    expect(details).toContain("className=\"gd-consent-links\"");
    expect(details).toMatch(/\.gd-consent-link\s*\{[^}]*display:\s*inline-flex;[^}]*min-height:\s*44px;/);
  });

  it("BookingConfirmationPage frames error/incomplete states in Atlastays surface cards with >=44px controls", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/BookingConfirmationPage.tsx"), "utf8");
    expect(src).toContain("rounded-2xl border border-border-subtle bg-bg-surface shadow-level1 p-6 sm:p-8 text-center space-y-4");
    expect(src).toContain("inline-flex min-h-[44px] items-center justify-center px-4 py-2 text-sm font-semibold text-brand-primary");
    expect(src).toContain("inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-full bg-[color:var(--cta-primary)]");
  });

  it("CollectPage removes nested <main>, provides <h1> landmarks on loading/error states, and sizes inputs/radios >=44px", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/CollectPage.tsx"), "utf8");
    expect(src).not.toContain("<main");
    expect(src).toContain("min-h-[44px] w-full rounded-lg border border-border-subtle bg-bg-surface");
    expect(src).toContain("flex min-h-[48px] cursor-pointer items-center justify-between");
    expect(src).toContain("<h1 className=\"text-xl sm:text-2xl font-bold text-text-primary\">{t('bookingSteps.payment')}</h1>");
  });
});
