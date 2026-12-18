/** @vitest-environment jsdom */
/**
 * 1-Tap Smart Review Funnel tests for ReviewSubmitPage:
 * - 4★/5★ immediately reveals prominent 1-tap Google / OTA review CTAs with zero mandatory 5-row wall.
 * - OTA stays with direct otaReviewUrl show primary OTA CTA + secondary Google CTA.
 * - OTA stays without otaReviewUrl show a crisp 1-line OTA app/email cue + prominent Google CTA.
 * - Full internal Atlas review form stays collapsed behind a toggle on 4★/5★ and allows optional subratings.
 * - 1★-3★ prioritizes private host recovery form while retaining neutral REV-046 Google link.
 * - 44px+ touch targets on star buttons and 1-tap actions.
 */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import ReviewSubmitPage from "./ReviewSubmitPage";
import { settle } from "../test/settle";

vi.mock("../components/SEO", () => ({ default: () => null }));
vi.mock("../api/client", () => ({
  buildApiUrl: (path: string) => `https://api.example.test${path}`,
  getApiHeaders: () => ({}),
}));

const GOOGLE_URL = "https://g.page/r/sample-homestay/review";

interface StubOptions {
  eligibilityOverrides?: Record<string, unknown>;
  googleReviewUrl?: string | null;
}

function stubApi({ eligibilityOverrides = {}, googleReviewUrl = GOOGLE_URL }: StubOptions = {}) {
  const requests: Array<{ url: string; method: string; body?: unknown }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const parsedBody = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      requests.push({ url, method, body: parsedBody });
      const ok = (payload: unknown) =>
        new Response(JSON.stringify(payload), { status: 200, headers: { "content-type": "application/json" } });

      if (url.includes("/invite-click/")) return ok({ ok: true });
      if (url.includes("/survey-questions/evaluate")) return ok([]);
      if (url.includes("/api/reviews/check/")) {
        return ok({
          bookingId: 501,
          guestName: "Sample Guest",
          propertyName: "Cedar Family Stay",
          listingName: "Suite 201",
          listingId: 201,
          checkedOut: true,
          alreadyReviewed: false,
          checkoutDate: "2026-12-15",
          bookingSource: "Direct",
          ...eligibilityOverrides,
        });
      }
      if (url.includes("/api/public/review-funnel/")) {
        return ok({
          hasGoogleReviewLink: Boolean(googleReviewUrl),
          googleReviewUrl,
        });
      }
      if (url.endsWith("/api/reviews") && method === "POST") {
        return ok({ success: true });
      }
      throw new Error(`Unexpected fetch: ${method} ${url}`);
    }),
  );
  return requests;
}

function renderPage(path = "/review/501?t=sample-token") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/review/:bookingId" element={<ReviewSubmitPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

function tapOverallStar(value: number) {
  const stars = screen.getByTestId("overall-rating-stars");
  fireEvent.click(within(stars).getByRole("button", { name: `Overall rating: ${value} of 5 stars` }));
}

describe("ReviewSubmitPage — 1-Tap Smart Review Funnel", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([4, 5])(
    "%i★ direct stay immediately shows 1-tap Google Maps CTA without requiring 4 subcategories or submitting",
    async (stars) => {
      const requests = stubApi();
      renderPage();
      await settle();

      // Initial screen keeps the heavy 5-row wall hidden when a public review target exists.
      expect(screen.queryByTestId("subrating-cleanliness")).not.toBeInTheDocument();
      expect(screen.getByTestId("review-tap-star-hint")).toBeInTheDocument();

      // 1-tap star buttons have 44px+ minimum touch targets.
      const overallButtons = within(screen.getByTestId("overall-rating-stars")).getAllByRole("button");
      expect(overallButtons).toHaveLength(5);
      for (const btn of overallButtons) {
        expect(btn.className).toContain("min-h-[44px]");
        expect(btn.className).toContain("min-w-[44px]");
      }

      tapOverallStar(stars);

      // Prominent instant share card appears right away with zero form submission.
      const shareCard = screen.getByTestId("review-instant-share-card");
      expect(shareCard).toBeVisible();
      const googleCta = screen.getByTestId("review-instant-google-cta");
      expect(googleCta).toHaveAttribute("href", GOOGLE_URL);
      expect(googleCta).toHaveAttribute("target", "_blank");
      expect(googleCta).toHaveAttribute("rel", "noopener noreferrer");
      expect(googleCta).toHaveTextContent("Post on Google Maps (10 sec)");
      expect(googleCta.className).toContain("min-h-[44px]");

      // Detailed Atlas form stays collapsed behind the toggle.
      const toggle = screen.getByTestId("review-detailed-notes-toggle");
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(toggle).toHaveTextContent("Want to leave detailed notes for our team too?");
      expect(toggle.className).toContain("min-h-[44px]");
      expect(screen.queryByTestId("subrating-cleanliness")).not.toBeInTheDocument();
      expect(requests.some((r) => r.url.endsWith("/api/reviews") && r.method === "POST")).toBe(false);
    },
  );

  it("5★ OTA stay with otaReviewUrl shows primary OTA CTA and secondary Google CTA immediately", async () => {
    stubApi({
      eligibilityOverrides: {
        bookingSource: "Airbnb",
        otaPlatformLabel: "Airbnb",
        otaReviewUrl: "https://www.airbnb.com/resv/HM555/review",
      },
    });
    renderPage();
    await settle();

    tapOverallStar(5);

    const otaCta = screen.getByTestId("review-instant-ota-cta");
    expect(otaCta).toHaveAttribute("href", "https://www.airbnb.com/resv/HM555/review");
    expect(otaCta).toHaveAttribute("target", "_blank");
    expect(otaCta).toHaveTextContent("Review on Airbnb (10 sec)");
    expect(otaCta.className).toContain("min-h-[44px]");

    const googleCta = screen.getByTestId("review-instant-google-cta");
    expect(googleCta).toHaveAttribute("href", GOOGLE_URL);
    expect(googleCta).toHaveTextContent("Also post on Google (10 sec)");
    expect(googleCta.className).toContain("min-h-[44px]");
    expect(screen.queryByTestId("review-instant-ota-tip")).not.toBeInTheDocument();
  });

  it("5★ OTA stay without direct otaReviewUrl shows 1-line OTA cue alongside prominent Google CTA", async () => {
    stubApi({
      eligibilityOverrides: {
        bookingSource: "Booking.com",
        otaPlatformLabel: "Booking.com",
        otaReviewUrl: null,
      },
    });
    renderPage();
    await settle();

    tapOverallStar(5);

    expect(screen.queryByTestId("review-instant-ota-cta")).not.toBeInTheDocument();
    const otaTip = screen.getByTestId("review-instant-ota-tip");
    expect(otaTip).toHaveTextContent(
      "Tip: A quick 5★ rating in your Booking.com app/email also helps our family home hugely!",
    );
    const googleCta = screen.getByTestId("review-instant-google-cta");
    expect(googleCta).toHaveAttribute("href", GOOGLE_URL);
    expect(googleCta).toHaveTextContent("Post on Google Maps (10 sec)");
  });

  it("5★ guest who expands detailed notes can submit a short note without filling 4 optional subcategories", async () => {
    const requests = stubApi();
    renderPage();
    await settle();

    tapOverallStar(5);
    const toggle = screen.getByTestId("review-detailed-notes-toggle");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    // Subcategories are visible and optional on 4★-5★.
    expect(screen.getByTestId("subrating-cleanliness")).toHaveAttribute("aria-label", "Cleanliness (optional)");

    fireEvent.change(screen.getByLabelText(/Your experience/i), {
      target: { value: "Loved the suite!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Submit Review/i }));
    await settle();

    const post = requests.find((r) => r.url.endsWith("/api/reviews") && r.method === "POST");
    expect(post).toBeDefined();
    expect(post?.body).toMatchObject({
      bookingId: 501,
      rating: 5,
      body: "Loved the suite!",
    });
    expect((post?.body as Record<string, unknown>).ratings).toBeUndefined();
    expect(screen.getByTestId("review-success-amplify-card")).toBeInTheDocument();
    expect(screen.getByTestId("review-success-google-cta")).toHaveAttribute("href", GOOGLE_URL);
  });

  it.each([1, 2, 3])(
    "%i★ routes immediately to private host feedback first while keeping neutral Google link accessible (REV-046)",
    async (stars) => {
      stubApi();
      renderPage();
      await settle();

      tapOverallStar(stars);

      expect(screen.queryByTestId("review-instant-share-card")).not.toBeInTheDocument();
      expect(screen.queryByTestId("review-instant-google-cta")).not.toBeInTheDocument();
      expect(screen.queryByTestId("review-detailed-notes-toggle")).not.toBeInTheDocument();

      const recoveryBanner = screen.getByTestId("review-private-recovery-banner");
      expect(recoveryBanner).toHaveTextContent("Tell the host privately so we can make this right");

      // Private feedback form is open immediately (no toggle required).
      expect(screen.getByTestId("subrating-cleanliness")).toBeVisible();
      expect(screen.getByRole("button", { name: /Submit Review/i })).toBeVisible();

      // REV-046 anti-gating: neutral readable Google link stays in the open.
      const lowGoogleLink = screen.getByTestId("review-low-google-link");
      expect(lowGoogleLink).toBeVisible();
      expect(lowGoogleLink).toHaveAttribute("href", GOOGLE_URL);
      expect(lowGoogleLink.className).toContain("min-h-[44px]");
    },
  );
});
