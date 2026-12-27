/**
 * @vitest-environment jsdom
 *
 * Mobile UX 30-Day Sprint Wave 13F regression guards (atlas-guest-portal):
 * 1. KioskCheckIn (/kiosk): removes nested <main> landmark, raises header Set Key / Restart, key setup panel inputs (16px text-base, >=44px), OCR/upload/retake/clear-signature targets to >=44px, and improves dark footer contrast.
 * 2. LinkInBioPage (/links): frames loading, not-found, and loaded states in Atlastays surface cards, renders real <h1> on all states, provides a >=44px Back-to-home recovery CTA on missing links, and raises GuestChatFeedbackButtons to >=44x44px.
 * 3. LocationPage (/location): removes double-padding card wrapper around MultiPinMap/single-pin map, tightens mobile spacing, raises fallback tel:/mailto: links and Maps/Retry CTAs to >=44px.
 * 4. GuestLoginPage (/login): enforces >=44px mobile tap target on Step-2 OTP contact fallback link and prevents long email pill overflow via break-all.
 * 5. RebookingAssistPage (/marketplace/rebooking-assist): stacks mobile card footer with full-width semantic brand CTA (--cta-primary / --text-on-cta) so floating Chat never obscures Book alternative, adds bottom scroll clearance, and falls back gracefully when a listing cover image fails to load.
 */
import "@testing-library/jest-dom/vitest";
import fs from "node:fs";
import path from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LinkInBioPage } from "../LinkInBioPage";
import RebookingAssistPage from "../RebookingAssistPage";
import { settle } from "@/test/settle";

const root = process.cwd();

describe("Mobile UX Sprint Wave 13F regression guards (guest portal)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("KioskCheckIn removes nested <main>, enforces >=44px touch targets & 16px key input, and improves dark footer contrast", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/KioskCheckIn.tsx"), "utf8");
    expect(src).not.toContain("<main");
    expect(src).toMatch(/min-h-\[44px\] min-w-\[44px\][\s\S]{0,180}data-testid="kiosk-key-setup-btn"/);
    expect(src).toContain("sr-only sm:not-sr-only");
    expect(src).toMatch(/min-h-\[44px\][\s\S]{0,160}text-base sm:text-sm[\s\S]{0,160}data-testid="kiosk-key-input"/);
    expect(src).toMatch(/onClick=\{clearSignature\}[\s\S]{0,120}min-h-\[44px\] min-w-\[44px\]/);
    expect(src).not.toContain("text-slate-500");
  });

  it("LinkInBioPage frames not-found/loading states in Atlastays cards with real <h1>, >=44px Back-to-home CTA, and >=44x44px feedback buttons", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/LinkInBioPage.tsx"), "utf8");
    expect(src).toContain("min-h-screen bg-bg-page flex items-center justify-center");
    expect(src).toContain("inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg px-3 py-2 border");

    render(<LinkInBioPage tenantSlug="" apiBase="https://api.atlas.test" />);
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toBeInTheDocument();
    const backHome = screen.getByTestId("link-in-bio-back-home");
    expect(backHome).toHaveAttribute("href", "/");
    expect(backHome.className).toContain("min-h-[44px]");
    expect(backHome.className).toContain("bg-[color:var(--cta-primary)]");
  });

  it("LocationPage removes double-padded Card around maps and enforces >=44px fallback tel/mailto and Maps CTAs", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/LocationPage.tsx"), "utf8");
    expect(src).not.toContain('<Card className="p-0 overflow-hidden shadow-level2">');
    expect(src).toContain("rounded-2xl border border-border-subtle bg-bg-surface overflow-hidden shadow-level2");
    expect(src).toMatch(/href=\{`tel:[\s\S]{0,140}min-h-\[44px\]/);
    expect(src).toMatch(/href=\{`mailto:[\s\S]{0,140}min-h-\[44px\]/);
    expect(src).toContain("rb-button rb-button--secondary inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center");
  });

  it("GuestLoginPage enforces >=44px Step-2 OTP contact link and wraps long email chips cleanly", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/GuestLoginPage.tsx"), "utf8");
    expect(src).toContain("max-w-full break-all text-xs font-medium text-text-primary bg-bg-muted");
    expect(src).toMatch(/data-testid="otp-contact-fallback"[\s\S]{0,280}inline-flex min-h-\[44px\] items-center justify-center/);
  });

  it("RebookingAssistPage uses semantic brand CTAs, full-width mobile card actions, and graceful broken-image fallback", async () => {
    const src = fs.readFileSync(path.join(root, "src/pages/RebookingAssistPage.tsx"), "utf8");
    expect(src).not.toContain("bg-black");
    expect(src).toContain("bg-[color:var(--cta-primary)]");
    expect(src).toContain("text-[var(--text-on-cta)]");
    expect(src).toContain("flex flex-col gap-3 pt-3 border-t border-border-subtle sm:flex-row sm:items-center sm:justify-between");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          listings: [
            {
              id: 777,
              name: "Broken Photo Villa",
              city: "Hyderabad",
              nightlyRate: 3500,
              coverImageUrl: "https://example.com/missing-photo.jpg",
            },
          ],
        }),
      }),
    );

    render(
      <MemoryRouter initialEntries={["/marketplace/rebooking-assist"]}>
        <Routes>
          <Route path="/marketplace/rebooking-assist" element={<RebookingAssistPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    const img = screen.getByAltText("Broken Photo Villa");
    fireEvent.error(img);
    expect(screen.queryByAltText("Broken Photo Villa")).toBeNull();
    expect(screen.getByText(/photo coming soon/i)).toBeInTheDocument();

    const cta = screen.getByTestId("rebooking-book-777");
    expect(cta.className).toContain("min-h-[44px]");
    expect(cta.className).toContain("w-full");
  });
});
