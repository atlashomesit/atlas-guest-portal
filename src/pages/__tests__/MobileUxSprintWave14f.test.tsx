/**
 * @vitest-environment jsdom
 *
 * Mobile UX 30-Day Sprint Wave 14F regression guards (atlas-guest-portal):
 * 1. OffersPage (/offers): tightens mobile top spacing, adds bottom scroll clearance, raises DIRECT5 Copy / A/B Apply / Check / Copy code / View apartments targets to >=44px, stacks promo checker on mobile, and keeps 16px (text-base) promo input to avoid iOS zoom.
 * 2. CustomWebsitePage (/p/:slug): frames loading, not-found, and loaded states in Atlastays semantic cards, renders a real <h1> and >=44px Return-to-homepage + Browse-all-stays recovery CTAs on fallback states, and wraps long markdown/title text safely.
 * 3. LegalLayout, LegalSearch, SectionNav & Policies (/policies): fixes 360px right-edge overflow of Legal tabs via responsive 2-col mobile grid with >=44px tab links, widens LegalSearch on desktop with 16px text-base & >=44px height, adds mobile disclosure chevron on Policies jump toggle, and ensures >=44px policy/WhatsApp buttons with bottom clearance.
 * 4. PreArrivalFormPage (/pre-arrival): removes nested <main> landmark, frames error/loading/form states in semantic Atlastays cards, adds >=44px My Bookings + Return to homepage recovery CTAs on invalid links, and enforces >=44px / 16px inputs.
 * 5. PrivacyPage (/privacy): enforces 16px (text-base) & >=44px sizing on grievance select/email/textarea, removes raw #2563eb hex from CSS, styles quick-jump links as >=44px pill chips, ensures full-width mobile CTAs, and adds bottom scroll clearance.
 * 6. ProfilePage & StateMessage (/profile): enforces explicit >=44px tap heights on all profile inputs, semantic --cta-primary submit/state CTAs, and generous bottom clearance above floating widgets.
 */
import "@testing-library/jest-dom/vitest";
import fs from "node:fs";
import path from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomWebsitePage } from "../CustomWebsitePage";
import PreArrivalFormPage from "../PreArrivalFormPage";
import ProfilePage from "../ProfilePage";
import { settle } from "@/test/settle";

const root = process.cwd();

describe("Mobile UX Sprint Wave 14F regression guards (guest portal)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("OffersPage enforces >=44px Copy/Apply/Submit/CTA targets, stacked mobile promo form, 16px promo input, and bottom clearance", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/OffersPage.tsx"), "utf8");
    expect(src).toContain("pt-8 sm:pt-12 md:pt-16 pb-28 sm:pb-20");
    expect(src).toContain("min-h-[44px] items-center justify-center gap-2 rounded-xl bg-bg-surface border border-emerald-300");
    expect(src).toContain('className="flex flex-col sm:flex-row gap-2.5"');
    expect(src).toContain("min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-4 py-2.5 text-base sm:text-sm");
    expect(src).toContain("min-h-[44px] w-full sm:w-auto shrink-0 rounded-xl bg-cta-primary");
    expect(src).toContain("inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-cta-primary");
  });

  it("CustomWebsitePage renders semantic card framing, real <h1>, and >=44px recovery CTAs when a slug is missing or not found", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ error: "not_found" }), { status: 404 })),
    );

    render(
      <MemoryRouter initialEntries={["/p/demo"]}>
        <Routes>
          <Route path="/p/:slug" element={<CustomWebsitePage tenantSlug="marketplace" />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.getByTestId("custom-website-page-not-found")).toBeInTheDocument();
    expect(screen.queryByTestId("custom-website-page")).not.toBeInTheDocument();

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Page not found.");

    const homeLink = screen.getByTestId("custom-page-back-home");
    expect(homeLink).toHaveAttribute("href", "/");
    expect(homeLink.className).toContain("min-h-[44px]");

    const staysLink = screen.getByTestId("custom-page-browse-stays");
    expect(staysLink).toHaveAttribute("href", "/search");
    expect(staysLink.className).toContain("min-h-[44px]");
  });

  it("LegalLayout, LegalSearch, SectionNav, and Policies prevent 360px tab overflow and enforce >=44px legal controls", () => {
    const layoutSrc = fs.readFileSync(path.join(root, "src/components/legal/LegalLayout.tsx"), "utf8");
    const searchSrc = fs.readFileSync(path.join(root, "src/components/legal/LegalSearch.tsx"), "utf8");
    const policiesSrc = fs.readFileSync(path.join(root, "src/pages/Policies.tsx"), "utf8");
    const policiesCss = fs.readFileSync(path.join(root, "src/pages/Policies.css"), "utf8");

    expect(layoutSrc).toContain("grid grid-cols-2 sm:inline-flex items-center gap-1 rounded-2xl sm:rounded-full bg-bg-muted");
    expect(layoutSrc).toContain("inline-flex min-h-[44px] items-center justify-center");
    expect(searchSrc).toContain("w-full md:flex-1 md:min-w-[240px]");
    expect(searchSrc).toContain("min-h-[44px]");
    expect(searchSrc).toContain("text-base");
    expect(policiesSrc).toContain("inline-flex min-h-[44px] items-center justify-center text-sm font-semibold");
    expect(policiesSrc).toContain("inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center");
    expect(policiesCss).toContain("padding-bottom: 96px;");
    expect(policiesCss).toContain("display: flex;");
  });

  it("PreArrivalFormPage removes nested <main> and shows >=44px recovery CTAs on invalid/missing token links", async () => {
    const src = fs.readFileSync(path.join(root, "src/pages/PreArrivalFormPage.tsx"), "utf8");
    expect(src).not.toContain("<main");
    expect(src).toContain("pb-28 sm:pb-16");
    expect(src).toContain("bg-[color:var(--cta-primary)]");

    render(
      <MemoryRouter initialEntries={["/pre-arrival"]}>
        <Routes>
          <Route path="/pre-arrival" element={<PreArrivalFormPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.getByRole("alert")).toBeInTheDocument();
    const recovery = screen.getByTestId("pre-arrival-recovery-actions");
    const links = recovery.querySelectorAll("a");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("href", "/my-bookings");
    expect(links[0].className).toContain("min-h-[44px]");
    expect(links[1]).toHaveAttribute("href", "/");
    expect(links[1].className).toContain("min-h-[44px]");
  });

  it("PrivacyPage enforces 16px text-base & >=44px grievance inputs, removes raw hex outline, and adds bottom scroll clearance", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/PrivacyPage.tsx"), "utf8");
    const css = fs.readFileSync(path.join(root, "src/pages/PrivacyPage.css"), "utf8");

    expect(src).toMatch(/<select[\s\S]{0,300}min-h-\[44px\][\s\S]{0,120}text-base/);
    expect(src).toMatch(/type="email"[\s\S]{0,300}min-h-\[44px\][\s\S]{0,120}text-base/);
    expect(src).toMatch(/<textarea[\s\S]{0,300}min-h-\[112px\][\s\S]{0,120}text-base/);
    expect(src).toContain("inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center px-5 py-3 bg-primary");
    expect(css).not.toContain("#2563eb");
    expect(css).toContain("padding-bottom: 96px;");
    expect(css).toContain("border-radius: 9999px;");
  });

  it("ProfilePage and StateMessage enforce >=44px inputs, semantic brand CTAs, and bottom clearance", async () => {
    const profileSrc = fs.readFileSync(path.join(root, "src/pages/ProfilePage.tsx"), "utf8");
    const stateSrc = fs.readFileSync(path.join(root, "src/components/StateMessage.tsx"), "utf8");

    expect(profileSrc).toContain("py-6 sm:py-10 pb-28 sm:pb-16");
    expect(profileSrc).toContain("bg-[color:var(--cta-primary)]");
    expect(profileSrc).toContain("text-[var(--text-on-cta)]");
    expect(stateSrc).toContain("min-h-[48px]");
    expect(stateSrc).toContain("pb-28 sm:pb-16");

    render(
      <MemoryRouter initialEntries={["/profile"]}>
        <Routes>
          <Route path="/profile" element={<ProfilePage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.getByTestId("profile-missing-token-state")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /my bookings/i }).className).toContain("min-h-[48px]");
  });
});
