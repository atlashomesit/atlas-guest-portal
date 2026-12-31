import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BookingConfirmationPage from "../BookingConfirmationPage";
import CookieConsentBanner from "../../components/CookieConsentBanner";
import { settle } from "../../test/settle";
import { resetCookieConsent } from "../../utils/cookieConsent";
import { _setTenantContextForTests, type TenantInfo } from "../../tenant/tenantContext";
import { _resetTenantResolutionForTests, setMarketplaceMode } from "../../tenant/tenantResolver";

vi.mock("../../lib/events", () => ({ track: vi.fn() }));
vi.mock("../../components/SEO", () => ({ default: () => null }));
vi.mock("../../components/WeatherWidget", () => ({ default: () => null }));
vi.mock("../../config/contact", () => ({
  getContactEmail: () => "",
  getContactPhone: () => "",
  hasHostContact: () => false,
}));

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function futureIsoDate(daysFromToday: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + daysFromToday);
  return date.toISOString().slice(0, 10);
}

const baseSummary = {
  bookingId: 272836,
  listingId: 88,
  guestId: 4001,
  guestName: "Rohan Sharma",
  propertyName: "Destiny Leisure Resort",
  listingName: "Garden Pool Villa",
  hostBrandName: "Destiny Leisure",
  checkinDate: futureIsoDate(10),
  checkoutDate: futureIsoDate(12),
  nights: 2,
  status: "Confirmed",
  propertyAddress: "Survey No. 364, Gachibowli, Hyderabad",
  propertyPhone: "+919876543210",
  checkinInstructions: "Show ID at the main gate.",
  currency: "INR",
  totalAmount: 12000,
  wifiVisible: false,
  preArrivalBriefingVisible: true,
};

function mockBookingApis(summaryOverrides: Record<string, unknown> = {}) {
  vi.mocked(global.fetch).mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/api/guest/bookings/272836/summary")) {
      return jsonResponse({ ...baseSummary, ...summaryOverrides });
    }
    if (url.includes("/api/public/bookings/272836/modification-requests")) return jsonResponse([]);
    if (url.includes("/listings/88/add-ons")) return jsonResponse([]);
    if (url.includes("/bookings/272836/payment-status")) return jsonResponse({ status: "Paid" });
    return jsonResponse({});
  });
}

function renderBookingPage(path = "/booking/272836?t=tok-destiny") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("TASK-10300076 & TASK-10300077: Guest Booking Maps, GST Visibility & Cookie Banner", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.sessionStorage.setItem("booking_272836_payment_status", "success");
    resetCookieConsent();
    _resetTenantResolutionForTests();
    _setTenantContextForTests(null);
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    window.sessionStorage.clear();
    resetCookieConsent();
    _resetTenantResolutionForTests();
    _setTenantContextForTests(null);
    vi.restoreAllMocks();
  });

  describe("TASK-10300076 — Pin-first Open in Google Maps links", () => {
    it("uses googleMapsUrl over coordinates and Survey No. address on both confirmation and pre-arrival links", async () => {
      mockBookingApis({
        googleMapsUrl: "https://maps.app.goo.gl/DestinyExactPin",
        propertyLatitude: 17.4421,
        propertyLongitude: 78.3822,
      });

      renderBookingPage();
      await settle();

      const confirmLink = screen.getByTestId("confirmation-open-maps");
      const preArrivalLink = screen.getByTestId("pre-arrival-open-maps");
      expect(confirmLink).toHaveAttribute("href", "https://maps.app.goo.gl/DestinyExactPin");
      expect(preArrivalLink).toHaveAttribute("href", "https://maps.app.goo.gl/DestinyExactPin");
      expect(confirmLink.getAttribute("href")).not.toContain("Survey");
    });

    it("falls back to exact lat,lng pin instead of searching raw Survey No. address when googleMapsUrl is absent", async () => {
      mockBookingApis({
        googleMapsUrl: null,
        propertyLatitude: 17.4421,
        propertyLongitude: 78.3822,
      });

      renderBookingPage();
      await settle();

      const expectedPinHref = "https://www.google.com/maps/search/?api=1&query=17.4421,78.3822";
      expect(screen.getByTestId("confirmation-open-maps")).toHaveAttribute("href", expectedPinHref);
      expect(screen.getByTestId("pre-arrival-open-maps")).toHaveAttribute("href", expectedPinHref);
      expect(screen.queryByTestId("confirmation-maps-approx-hint")).not.toBeInTheDocument();
      expect(screen.queryByTestId("pre-arrival-maps-approx-hint")).not.toBeInTheDocument();
    });

    it("TASK-10300081: shows honest approximate-area hint when neither googleMapsUrl nor GPS pin exists", async () => {
      mockBookingApis({
        googleMapsUrl: null,
        propertyLatitude: null,
        propertyLongitude: null,
        propertyName: "Destiny Leisure Resort",
        propertyAddress: "Survey No. 364, Gachibowli, Hyderabad",
      });

      renderBookingPage();
      await settle();

      expect(screen.getByTestId("confirmation-open-maps")).toHaveAttribute("data-maps-precision", "approx");
      expect(screen.getByTestId("pre-arrival-open-maps")).toHaveAttribute("data-maps-precision", "approx");
      expect(screen.getByTestId("confirmation-maps-approx-hint")).toHaveTextContent(
        /Approximate area — ask host for exact pin/i,
      );
      expect(screen.getByTestId("pre-arrival-maps-approx-hint")).toHaveTextContent(
        /Approximate area — ask host for exact pin/i,
      );
    });

    it("renders Open in Google Maps even when propertyAddress is blank if googleMapsUrl or GPS pin exists", async () => {
      mockBookingApis({
        propertyAddress: "",
        googleMapsUrl: "https://maps.app.goo.gl/PinWithoutTextAddress",
      });

      renderBookingPage();
      await settle();

      expect(screen.getByTestId("confirmation-open-maps")).toHaveAttribute(
        "href",
        "https://maps.app.goo.gl/PinWithoutTextAddress",
      );
      expect(screen.getByTestId("pre-arrival-open-maps")).toHaveAttribute(
        "href",
        "https://maps.app.goo.gl/PinWithoutTextAddress",
      );
    });

    it("preserves googleMapsUrl, coordinates, canEditB2bGst, and hostBrandName in the offline arrival snapshot", async () => {
      mockBookingApis({
        googleMapsUrl: "https://maps.app.goo.gl/CachedPin",
        propertyLatitude: 17.4421,
        propertyLongitude: 78.3822,
        canEditB2bGst: true,
        hostBrandName: "Destiny Leisure",
      });

      renderBookingPage();
      await settle();

      const raw = window.localStorage.getItem("atlas_stay_arrival_cache_272836_tok-dest");
      expect(raw).toBeTruthy();
      const parsed = JSON.parse(raw!);
      expect(parsed.googleMapsUrl).toBe("https://maps.app.goo.gl/CachedPin");
      expect(parsed.propertyLatitude).toBe(17.4421);
      expect(parsed.propertyLongitude).toBe(78.3822);
      expect(parsed.canEditB2bGst).toBe(true);
      expect(parsed.hostBrandName).toBe("Destiny Leisure");
    });
  });

  describe("TASK-10300077 — B2B GST Tax Invoice card visibility", () => {
    it("hides B2B GST card when canEditB2bGst is false and no GST invoice or GSTIN exists", async () => {
      mockBookingApis({
        canEditB2bGst: false,
        hasGstInvoice: false,
        guestGstin: null,
      });

      renderBookingPage();
      await settle();

      expect(screen.getByTestId("booking-confirmation-page")).toBeInTheDocument();
      expect(screen.queryByTestId("booking-gst-details-card")).not.toBeInTheDocument();
    });

    it("hides B2B GST card when canEditB2bGst is omitted and no GST invoice or GSTIN exists", async () => {
      mockBookingApis({
        hasGstInvoice: false,
        guestGstin: null,
      });

      renderBookingPage();
      await settle();

      expect(screen.queryByTestId("booking-gst-details-card")).not.toBeInTheDocument();
    });

    it("shows B2B GST card when canEditB2bGst is true", async () => {
      mockBookingApis({
        canEditB2bGst: true,
        hasGstInvoice: false,
        guestGstin: null,
      });

      renderBookingPage();
      await settle();

      expect(screen.getByTestId("booking-gst-details-card")).toBeInTheDocument();
    });

    it("shows B2B GST card when hasGstInvoice is true or guestGstin already exists", async () => {
      mockBookingApis({
        canEditB2bGst: false,
        hasGstInvoice: true,
      });

      const first = renderBookingPage();
      await settle();
      expect(screen.getByTestId("booking-gst-details-card")).toBeInTheDocument();
      first.unmount();
      cleanup();

      mockBookingApis({
        canEditB2bGst: false,
        hasGstInvoice: false,
        guestGstin: "29ABCDE1234F1Z5",
      });

      renderBookingPage();
      await settle();
      expect(screen.getByTestId("booking-gst-details-card")).toBeInTheDocument();
    });
  });

  describe("TASK-10300077 — CookieConsentBanner brand neutrality on guest stay routes", () => {
    it('renders "This site uses cookies" (never "Atlastays uses cookies") on /booking/:id hosted on atlastays.com', () => {
      setMarketplaceMode(true);
      _setTenantContextForTests({
        slug: "atlas",
        name: "Atlastays",
        brandName: "Atlastays",
        isMarketplaceRoot: true,
      } as TenantInfo);

      render(
        <MemoryRouter initialEntries={["/booking/272836?t=abc"]}>
          <CookieConsentBanner />
        </MemoryRouter>,
      );

      const compact = screen.getByTestId("cookie-consent-compact-copy");
      const desc = document.getElementById("cookie-consent-desc")!;
      expect(compact.textContent).toContain("This site uses cookies");
      expect(desc.textContent).not.toContain("Atlastays uses cookies");
      expect(desc.textContent).not.toContain("Atlastays uses strictly");
    });

    it('renders "This site uses cookies" on /checkin/* and /check-in/* hosted on atlastays.com', () => {
      setMarketplaceMode(true);

      for (const route of ["/checkin/ATL-272836?t=abc", "/check-in/ATL-272836?t=abc"]) {
        render(
          <MemoryRouter initialEntries={[route]}>
            <CookieConsentBanner />
          </MemoryRouter>,
        );

        expect(screen.getByTestId("cookie-consent-compact-copy").textContent).toContain("This site uses cookies");
        expect(document.getElementById("cookie-consent-desc")!.textContent).not.toContain("Atlastays uses");
        cleanup();
      }
    });

    it('uses the host brand name on a direct custom-domain guest booking route', () => {
      _setTenantContextForTests({
        slug: "destiny-leisure",
        name: "Destiny Leisure",
        brandName: "Destiny Leisure",
        legalContactPack: {
          displayName: "Destiny Leisure",
          isCustomDomain: true,
          showAtlasFooterCredit: false,
        },
      } as TenantInfo);

      render(
        <MemoryRouter initialEntries={["/booking/272836?t=abc"]}>
          <CookieConsentBanner />
        </MemoryRouter>,
      );

      expect(screen.getByTestId("cookie-consent-compact-copy").textContent).toContain("Destiny Leisure uses cookies");
      expect(document.getElementById("cookie-consent-desc")!.textContent).not.toContain("Atlastays uses");
    });

    it('keeps "Atlastays uses cookies" and marketplace privacy link on non-stay marketplace routes like / and /search', () => {
      setMarketplaceMode(true);

      for (const route of ["/", "/search"]) {
        render(
          <MemoryRouter initialEntries={[route]}>
            <CookieConsentBanner />
          </MemoryRouter>,
        );

        expect(screen.getByTestId("cookie-consent-compact-copy").textContent).toContain("Atlastays uses cookies");
        expect(screen.getByRole("link", { name: "privacy notice" })).toHaveAttribute("href", "/privacy?brand=atlastays");
        cleanup();
      }
    });

    const ALL_13_GUEST_STAY_ROUTES = [
      "/booking/272836?t=abc",
      "/checkin/ATL-272836?t=abc",
      "/check-in/ATL-272836?t=abc",
      "/your-booking/tok-stay-1",
      "/pay/tok-pay-1",
      "/pre-arrival?t=tok-pre-1",
      "/stay-extension/tok-ext-1",
      "/house-rules/ATL-272836?t=abc",
      "/review/272836?t=tok-rev-1",
      "/guide/destiny-leisure/88",
      "/trip-summary/share-tok-1",
      "/kiosk/ATL-272836",
      "/lobby/tok-lobby-1",
    ] as const;

    it("TASK-10300081: covers all 13 guest stay routes on atlastays.com with zero Atlastays/Atlas Homes copy and non-marketplace /privacy link", () => {
      setMarketplaceMode(true);
      _setTenantContextForTests({
        slug: "atlas",
        name: "Atlastays",
        brandName: "Atlastays",
        isMarketplaceRoot: true,
        cookieBanner: {
          text: "Atlastays marketplace custom banner. Read our",
          privacyUrl: "/marketplace/privacy",
        },
      } as TenantInfo);

      for (const route of ALL_13_GUEST_STAY_ROUTES) {
        const sep = route.includes("?") ? "&" : "?";
        render(
          <MemoryRouter initialEntries={[`${route}${sep}brand=atlastays`]}>
            <CookieConsentBanner />
          </MemoryRouter>,
        );

        const compact = screen.getByTestId("cookie-consent-compact-copy").textContent ?? "";
        const desc = document.getElementById("cookie-consent-desc")?.textContent ?? "";
        const privacyLink = screen.getByRole("link", { name: "privacy notice" });

        expect(compact, `compact copy on ${route}`).toContain("This site uses cookies");
        expect(desc, `desc on ${route}`).not.toMatch(/Atlastays|Atlas Homes/i);
        expect(privacyLink.getAttribute("href"), `privacyUrl on ${route}`).toBe("/privacy?stay=1");
        cleanup();
      }

      // Also verify unscoped default "Atlas Homes" tenant never leaks onto stay routes on atlastays.com
      _setTenantContextForTests({
        id: 1,
        slug: "atlas",
        name: "Atlas Homes",
        brandName: "Atlas Homes",
        isMarketplaceRoot: false,
      } as TenantInfo);

      render(
        <MemoryRouter initialEntries={["/your-booking/tok-stay-1"]}>
          <CookieConsentBanner />
        </MemoryRouter>,
      );
      expect(screen.getByTestId("cookie-consent-compact-copy").textContent).toContain("This site uses cookies");
      expect(document.getElementById("cookie-consent-desc")?.textContent).not.toMatch(/Atlastays|Atlas Homes/i);
      expect(screen.getByRole("link", { name: "privacy notice" })).toHaveAttribute("href", "/privacy?stay=1");
    });

    it("TASK-10300081: uses resolved host brand and non-marketplace /privacy across all 13 guest stay routes on a custom domain", () => {
      _setTenantContextForTests({
        id: 229,
        slug: "destiny-leisure",
        name: "Destiny Leisure",
        brandName: "Destiny Leisure",
        legalContactPack: {
          displayName: "Destiny Leisure",
          isCustomDomain: true,
          showAtlasFooterCredit: false,
        },
      } as TenantInfo);

      for (const route of ALL_13_GUEST_STAY_ROUTES) {
        render(
          <MemoryRouter initialEntries={[route]}>
            <CookieConsentBanner />
          </MemoryRouter>,
        );

        const compact = screen.getByTestId("cookie-consent-compact-copy").textContent ?? "";
        const desc = document.getElementById("cookie-consent-desc")?.textContent ?? "";
        const privacyLink = screen.getByRole("link", { name: "privacy notice" });

        expect(compact, `compact copy on ${route}`).toContain("Destiny Leisure uses cookies");
        expect(desc, `desc on ${route}`).not.toMatch(/Atlastays/i);
        expect(privacyLink.getAttribute("href"), `privacyUrl on ${route}`).toBe("/privacy?stay=1");
        cleanup();
      }
    });
  });
});
