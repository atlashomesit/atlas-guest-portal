/**
 * @vitest-environment jsdom
 *
 * Mobile UX 30-Day Sprint Wave 15F regression guards (atlas-guest-portal — FINAL Guest Portal Wave of Round 1):
 * 1. QrMenuPage (/qr-menu/:tenantSlug) + QrQuickServiceBar + ModifierPicker + QrTableBillAndRepeatPanel:
 *    removes nested <main>, enforces >=44px touch targets on quick-service buttons, category tabs, dietary chips,
 *    ADD+/stepper controls, modifier picker rows/CTAs, repeat chips, fulfilment toggles, and submit CTA; enforces
 *    16px font-size on all mobile cart/verification inputs to prevent iOS Safari zoom; stacks Name/Phone inputs
 *    on mobile (`grid-cols-1 sm:grid-cols-2`) to prevent 360px/390px horizontal clipping.
 * 2. QuickPayPage (/quick-pay/:packageCode): removes nested <main>, enforces 16px (`text-base`) mobile inputs
 *    on valid checkout links, renders real <h1> + >=44px Return-to-homepage recovery CTA on expired/unavailable states,
 *    and adds bottom scroll clearance.
 * 3. ReviewQrPage (/rate/:tenantSlug/:code): renders real <h1>, semantic Atlastays card framing, and >=44px
 *    Return-to-homepage recovery CTA on inactive/error states, keeps >=44px copy review button & inputs, and
 *    adds bottom scroll clearance.
 * 4. RecentlyViewedPage (/recent): raises Back to home link to >=44px, adds bottom scroll clearance above floating
 *    widgets, makes card CTA full-width on mobile, and guards skeleton shimmer with motion-reduce:animate-none.
 * 5. ReviewSubmitPage (/review/:bookingId) + CustomReviewQuestions: frames error/incomplete/not-checked-out/success
 *    states in semantic cards with >=44px recovery CTAs & bottom clearance, upgrades photo-remove and back-home
 *    targets to >=44px, and enforces >=44px / 16px (`text-base`) on custom text question inputs.
 * 6. Terms (/terms): upgrades action toolbar to bg-bg-surface pills in a balanced 2-col mobile grid, prevents
 *    Hide/Show buttons from stretching full-width across mobile cards, gives Payment Data Sharing crisp bg-bg-surface
 *    contrast, enforces >=44px mobile topic links, and adds 96px bottom clearance.
 */
import "@testing-library/jest-dom/vitest";
import fs from "node:fs";
import path from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import QuickPayPage from "../QuickPayPage";
import ReviewQrPage from "../ReviewQrPage";
import RecentlyViewedPage from "../RecentlyViewedPage";
import ReviewSubmitPage from "../ReviewSubmitPage";
import CustomReviewQuestions from "@/components/CustomReviewQuestions";
import { settle } from "@/test/settle";

vi.mock("../../components/SEO", () => ({ default: () => null }));

const root = process.cwd();

describe("Mobile UX Sprint Wave 15F regression guards (guest portal)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("QrMenuPage & POS subcomponents remove nested <main>, enforce >=44px targets, 16px mobile inputs, and stacked mobile contact grid", () => {
    const qrSrc = fs.readFileSync(path.join(root, "src/pages/QrMenuPage.tsx"), "utf8");
    const serviceBarSrc = fs.readFileSync(path.join(root, "src/components/pos/QrQuickServiceBar.tsx"), "utf8");
    const pickerSrc = fs.readFileSync(path.join(root, "src/components/qrmenu/ModifierPicker.tsx"), "utf8");
    const repeatSrc = fs.readFileSync(path.join(root, "src/components/qrmenu/QrTableBillAndRepeatPanel.tsx"), "utf8");

    expect(qrSrc).not.toContain("<main");
    expect(qrSrc).toContain('className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3"');
    expect(qrSrc).toMatch(/fontSize:\s*"16px"[\s\S]{0,220}data-testid="pos-qr-guest-name"/);
    expect(qrSrc).toMatch(/fontSize:\s*"16px"[\s\S]{0,220}data-testid="pos-qr-guest-phone"/);
    expect(qrSrc).toMatch(/fontSize:\s*"16px"[\s\S]{0,220}data-testid="pos-qr-promo-code"/);
    expect(qrSrc).toMatch(/fontSize:\s*"16px"[\s\S]{0,240}data-testid="pos-qr-fulfill-at"/);
    expect(qrSrc).toMatch(/fontSize:\s*"16px"[\s\S]{0,220}data-testid="pos-qr-notes-input"/);
    expect(qrSrc).toContain('minHeight: "44px",');
    expect(qrSrc).toContain('minWidth: "44px",');
    expect(serviceBarSrc).toContain("min-h-[44px]");
    expect(pickerSrc).toContain('minHeight: "44px"');
    expect(repeatSrc).toContain("min-h-[44px]");
  });

  it("QuickPayPage removes nested <main>, uses 16px mobile inputs, and shows real <h1> + >=44px Return to homepage CTA on expired link", async () => {
    const src = fs.readFileSync(path.join(root, "src/pages/QuickPayPage.tsx"), "utf8");
    expect(src).not.toContain("<main");
    expect(src).toContain("pb-24 sm:pb-12");
    expect(src).toMatch(/data-testid="quick-pay-name"[\s\S]{0,400}text-base sm:text-sm/);
    expect(src).toMatch(/data-testid="quick-pay-phone"[\s\S]{0,400}text-base sm:text-sm/);
    expect(src).toMatch(/data-testid="quick-pay-email"[\s\S]{0,400}text-base sm:text-sm/);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "This Quick-Pay link is unavailable or has expired." }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    render(
      <MemoryRouter initialEntries={["/quick-pay/demo"]}>
        <Routes>
          <Route path="/quick-pay/:packageCode" element={<QuickPayPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.getByTestId("quick-pay-load-error")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    const backHome = screen.getByTestId("quick-pay-back-home");
    expect(backHome).toHaveAttribute("href", "/");
    expect(backHome.className).toContain("min-h-[44px]");
  });

  it("ReviewQrPage renders real <h1>, semantic card, and >=44px recovery CTA on inactive code, and >=44px copy CTA", async () => {
    const src = fs.readFileSync(path.join(root, "src/pages/ReviewQrPage.tsx"), "utf8");
    expect(src).toContain("pb-24 sm:pb-16");
    expect(src).toMatch(/data-testid="review-qr-copy-btn"[\s\S]{0,220}min-h-\[44px\]/);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(new Response("{}", { status: 404, headers: { "Content-Type": "application/json" } })),
    );

    render(
      <MemoryRouter initialEntries={["/rate/atlas-homes/demo"]}>
        <Routes>
          <Route path="/rate/:tenantSlug/:code" element={<ReviewQrPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    expect(screen.getByTestId("review-qr-inactive")).toBeInTheDocument();
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent(/not active/i);
    const homeLink = screen.getByTestId("review-qr-back-home");
    expect(homeLink).toHaveAttribute("href", "/");
    expect(homeLink.className).toContain("min-h-[44px]");
  });

  it("RecentlyViewedPage enforces >=44px Back to home target, bottom clearance, and motion-reduce pulse guard", () => {
    const src = fs.readFileSync(path.join(root, "src/pages/RecentlyViewedPage.tsx"), "utf8");
    expect(src).toContain("pt-6 sm:pt-10 pb-28 sm:pb-16");
    expect(src).toContain("animate-pulse motion-reduce:animate-none");
    expect(src).toContain("min-h-[44px] w-full sm:w-auto");

    render(
      <MemoryRouter initialEntries={["/recent"]}>
        <RecentlyViewedPage />
      </MemoryRouter>,
    );

    const backHome = screen.getByTestId("recently-viewed-back-home");
    expect(backHome).toHaveAttribute("href", "/");
    expect(backHome.className).toContain("min-h-[44px]");
  });

  it("ReviewSubmitPage and CustomReviewQuestions frame error states with >=44px CTA, bottom clearance, and 16px custom inputs", async () => {
    const src = fs.readFileSync(path.join(root, "src/pages/ReviewSubmitPage.tsx"), "utf8");
    expect(src).toContain("pb-28 sm:pb-16");
    expect(src).toContain("min-h-[44px] min-w-[44px] items-start justify-end");

    render(
      <MemoryRouter initialEntries={["/review/1"]}>
        <Routes>
          <Route path="/review/:bookingId" element={<ReviewSubmitPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/incomplete/i);
    const backHome = screen.getByTestId("review-error-back-home");
    expect(backHome).toHaveAttribute("href", "/");
    expect(backHome.className).toContain("min-h-[44px]");

    cleanup();
    const onChange = vi.fn();
    render(
      <CustomReviewQuestions
        questions={[{ id: "q1", type: "text", text: "What stood out?" }]}
        answers={{}}
        onChange={onChange}
      />,
    );
    const input = screen.getByLabelText("What stood out?");
    expect(input.className).toContain("min-h-[44px]");
    expect(input.className).toContain("text-base");
    fireEvent.change(input, { target: { value: "Warm welcome" } });
    expect(onChange).toHaveBeenCalled();
  });

  it("Terms & Terms.css provide surface toolbar buttons, crisp Hide/Show pills, >=44px mobile topic links, and 96px bottom clearance", () => {
    const tsx = fs.readFileSync(path.join(root, "src/pages/Terms.tsx"), "utf8");
    const css = fs.readFileSync(path.join(root, "src/pages/Terms.css"), "utf8");

    expect(tsx).toContain('data-testid="terms-actions-bar"');
    expect(tsx).toContain("grid grid-cols-2 sm:flex sm:flex-wrap gap-2.5");
    expect(tsx).toContain("self-start md:self-auto shrink-0 inline-flex min-h-[44px]");
    expect(tsx).toContain("bg-bg-surface border border-border-subtle rounded-2xl p-5 sm:p-6 shadow-level1 text-text-primary");
    expect(tsx).toContain("text-primary-dark");
    expect(css).toContain("padding-bottom: 96px;");
    expect(css).toContain(".terms-topics nav a { display: flex; align-items: center; min-height: 44px;");
  });
});
