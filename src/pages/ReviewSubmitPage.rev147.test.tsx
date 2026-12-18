/** @vitest-environment jsdom */
/**
 * REV-147: 1-tap auto-copy + prominent Google/OTA CTA on 4★/5★ submit;
 * < 4★ never auto-copies or shows promotional Google/OTA CTA card.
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

async function fillAndSubmit(rating: number, reviewText: string) {
  const overall = screen.getByTestId("overall-rating-stars");
  fireEvent.click(within(overall).getByRole("button", { name: `Overall rating: ${rating} of 5 stars` }));
  const detailedToggle = screen.queryByTestId("review-detailed-notes-toggle");
  if (detailedToggle) {
    fireEvent.click(detailedToggle);
  }
  for (const key of ["cleanliness", "value", "checkin", "communication"]) {
    const sub = screen.getByTestId(`subrating-${key}`);
    fireEvent.click(within(sub).getByRole("button", { name: /: 5 of 5 stars$/ }));
  }
  fireEvent.change(screen.getByLabelText(/Your experience/i), { target: { value: reviewText } });
  fireEvent.click(screen.getByRole("button", { name: /Submit Review/i }));
  await settle();
}

describe("REV-147 ReviewSubmitPage auto-copy & OTA/Google 1-tap CTA", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("auto-copies 5★ review text on submit and renders 1-tap Google Maps CTA with manual Copy button", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
        if (url.includes("/api/reviews/check/")) {
          return ok({
            bookingId: 777,
            guestName: "Rajesh",
            propertyName: "Atlas Homes",
            listingName: "Atlas 101",
            listingId: 101,
            checkedOut: true,
            alreadyReviewed: false,
            checkoutDate: "10 Dec 2026",
            bookingSource: "Direct",
          });
        }
        if (url.includes("/api/public/review-funnel/")) {
          return ok({ hasGoogleReviewLink: true, googleReviewUrl: "https://g.page/r/atlas-homes/review" });
        }
        return ok({ success: true });
      }),
    );

    render(
      <MemoryRouter initialEntries={["/review/777?t=tok"]}>
        <Routes>
          <Route path="/review/:bookingId" element={<ReviewSubmitPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    const text = "Spotless studio, super smooth check-in and warm host hospitality!";
    await fillAndSubmit(5, text);

    expect(writeText).toHaveBeenCalledWith(text);
    expect(screen.getByTestId("review-copied-badge")).toHaveTextContent(/copied/i);
    expect(screen.getByTestId("review-copy-text-btn")).toBeInTheDocument();
    expect(screen.getByTestId("review-success-google-cta")).toHaveTextContent(/Post on Google Reviews \(takes 5 sec\)/i);
  });

  it("shows primary OTA share CTA for OTA stays (Airbnb / Booking.com) alongside fallback Google CTA", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
        if (url.includes("/api/reviews/check/")) {
          return ok({
            bookingId: 888,
            guestName: "Sneha",
            propertyName: "Atlas Homes",
            listingName: "Atlas 201",
            listingId: 201,
            checkedOut: true,
            alreadyReviewed: false,
            checkoutDate: "10 Dec 2026",
            bookingSource: "Airbnb",
            otaPlatformLabel: "Airbnb",
            otaReviewUrl: "https://www.airbnb.com/resv/HM1234/review",
          });
        }
        if (url.includes("/api/public/review-funnel/")) {
          return ok({ hasGoogleReviewLink: true, googleReviewUrl: "https://g.page/r/atlas-homes/review" });
        }
        return ok({ success: true });
      }),
    );

    render(
      <MemoryRouter initialEntries={["/review/888?t=tok"]}>
        <Routes>
          <Route path="/review/:bookingId" element={<ReviewSubmitPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    await fillAndSubmit(5, "Wonderful Airbnb stay, clean rooms and great location.");

    const otaCta = screen.getByTestId("review-success-ota-cta");
    expect(otaCta).toHaveAttribute("href", "https://www.airbnb.com/resv/HM1234/review");
    expect(otaCta).toHaveTextContent(/Share on Airbnb \(takes 5 sec\)/i);
    expect(screen.getByTestId("review-success-google-cta")).toBeInTheDocument();
  });

  it("never auto-copies or renders the promotional amplify card on < 4★ reviews", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
        if (url.includes("/api/reviews/check/")) {
          return ok({
            bookingId: 999,
            guestName: "Vikram",
            propertyName: "Atlas Homes",
            listingName: "Atlas 301",
            listingId: 301,
            checkedOut: true,
            alreadyReviewed: false,
            checkoutDate: "10 Dec 2026",
            bookingSource: "Airbnb",
            otaPlatformLabel: "Airbnb",
            otaReviewUrl: "https://www.airbnb.com/resv/HM9999/review",
          });
        }
        if (url.includes("/api/public/review-funnel/")) {
          return ok({ hasGoogleReviewLink: true, googleReviewUrl: "https://g.page/r/atlas-homes/review" });
        }
        return ok({ success: true });
      }),
    );

    render(
      <MemoryRouter initialEntries={["/review/999?t=tok"]}>
        <Routes>
          <Route path="/review/:bookingId" element={<ReviewSubmitPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    await fillAndSubmit(2, "Water heater was slow and Wi-Fi dropped twice during my stay.");

    expect(writeText).not.toHaveBeenCalled();
    expect(screen.queryByTestId("review-success-amplify-card")).not.toBeInTheDocument();
    expect(screen.queryByTestId("review-success-ota-cta")).not.toBeInTheDocument();
    expect(screen.queryByTestId("review-success-google-cta")).not.toBeInTheDocument();
  });
});
