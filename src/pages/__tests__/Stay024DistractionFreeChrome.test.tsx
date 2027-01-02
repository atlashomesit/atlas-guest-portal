/** @vitest-environment jsdom */

/**
 * STAY-024: Tokenized post-booking stay links (/booking/:id?t=..., /check-in/:ref?t=...) opened on
 * host custom domains, *.atlastays.com subdomains, or ?tenant= shared hosts must suppress storefront
 * "Where to?" navbar, marketing <Footer />, floating "Chat with us" SupportWidget, TalkToUsVoiceWidget,
 * and pre-booking voice/gift-cert config fetches while mounting slim host-branded <GuestLinkFooter />,
 * host-branded CookieConsentBanner (with /privacy?stayHost= or /privacy?stay=1), and preserving
 * Founder Policy 3A ("Powered by Atlas" on SelfCheckIn).
 */
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../../App";
import { clearStoredGuestStayMeta } from "../../contexts/GuestStayContext";
import { resetCookieConsent } from "../../utils/cookieConsent";
import {
  _resetTenantContextForTests,
  _setTenantContextForTests,
  type TenantInfo,
} from "../../tenant/tenantContext";
import { _resetTenantResolutionForTests } from "../../tenant/tenantResolver";
import { settle } from "../../test/settle";

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

const HOST_SUBDOMAIN_TENANT: TenantInfo = {
  id: 244,
  slug: "myvilla",
  name: "My Villa Goa",
  brandName: "My Villa Goa",
  whatsappBookingPhone: "919876543210",
  legalContactPack: {
    legalName: "My Villa Hospitality Pvt Ltd",
    displayName: "My Villa Goa",
    contactEmail: "hello@myvilla.in",
    contactPhone: "+919876543210",
    showAtlasFooterCredit: false,
    isCustomDomain: true,
  },
};

const BOOKING_SUMMARY = {
  bookingId: 305395,
  bookingRef: "BK-305395",
  listingId: 88,
  guestName: "Priya Menon",
  propertyName: "My Villa Goa",
  listingName: "Ocean Deck Suite",
  hostBrandName: "My Villa Goa",
  checkinDate: "2027-06-10",
  checkoutDate: "2027-06-12",
  nights: 2,
  status: "Confirmed",
  propertyAddress: "Candolim, Goa",
  propertyPhone: "+919876543210",
  checkinInstructions: "",
  currency: "INR",
  totalAmount: 90000,
  wifiVisible: false,
  preArrivalBriefingVisible: true,
  guestHasDeliverablePhone: true,
};

const CHECKIN_PAYLOAD = {
  bookingId: 305395,
  bookingRef: "305395",
  listingName: "Ocean Deck Suite",
  propertyBrandName: "My Villa Goa",
  hostFiduciaryName: "My Villa Goa",
  propertyAddress: "Candolim, Goa",
  checkinDate: "2027-06-10",
  checkoutDate: "2027-06-12",
  checkinTime: "14:00",
  checkoutTime: "11:00",
  checkinInstructions: "",
  wifiName: "",
  wifiPassword: "",
  houseRulesText: "",
  emergencyContactPhone: "",
  doorCode: "",
  idUploadRequired: false,
  guestName: "Priya Menon",
  guestHasDeliverablePhone: true,
  guestHasUsableEmail: true,
  isOtaBooking: false,
};

describe("STAY-024: distraction-free stay chrome on host custom domains & *.atlastays.com", () => {
  beforeAll(async () => {
    await Promise.all([
      import("../BookingConfirmationPage"),
      import("../SelfCheckIn"),
      import("../../components/CookieConsentBanner"),
      import("../../components/support/SupportWidget"),
    ]);
  }, 60_000);

  beforeEach(() => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.sessionStorage.setItem("booking_305395_payment_status", "success");
    clearStoredGuestStayMeta();
    resetCookieConsent();
    _resetTenantContextForTests();
    _resetTenantResolutionForTests();
  });

  afterEach(() => {
    cleanup();
    clearStoredGuestStayMeta();
    resetCookieConsent();
    _resetTenantContextForTests();
    _resetTenantResolutionForTests();
    window.history.pushState({}, "", "/");
    vi.restoreAllMocks();
  });

  it("suppresses storefront navbar, marketing footer, SupportWidget, and Voice/Gift fetches on /booking/305395?t=tok on a custom host domain", async () => {
    _setTenantContextForTests(HOST_SUBDOMAIN_TENANT);
    const urls: string[] = [];
    vi.mocked(global.fetch).mockImplementation(async (input) => {
      const url = String(input);
      urls.push(url);
      if (url.includes("/api/guest/bookings/305395/summary")) return json(BOOKING_SUMMARY);
      if (url.includes("/modification-requests") || url.includes("/add-ons")) return json([]);
      if (url.includes("/payment-status")) return json({ status: "Pending", bookingStatus: "Confirmed" });
      return json({});
    });

    window.history.pushState({}, "", "/booking/305395?t=tok-host-domain");
    render(<App />);
    await settle();
    await settle();

    expect(screen.getByTestId("booking-confirmation-page")).toBeInTheDocument();
    expect(document.getElementById("navbar_container")).toBeNull();
    expect(screen.queryByTestId("support-widget-trigger")).toBeNull();
    expect(screen.queryByTestId("talk-to-us-voice-launcher")).toBeNull();
    expect(document.querySelectorAll("footer")).toHaveLength(1);
    expect(screen.getByTestId("guest-link-footer")).toBeInTheDocument();
    expect(document.body.textContent ?? "").not.toMatch(/Where to\?/i);

    const banner = screen.getByTestId("cookie-consent-banner");
    expect(banner).toBeInTheDocument();
    expect(banner.textContent).toContain("My Villa Goa");
    const privacyLink = screen.getByRole("link", { name: "privacy notice" });
    expect(privacyLink.getAttribute("href")).toMatch(/^\/privacy\?stay(Host=|(=1))/);

    expect(urls.some((u) => u.includes("/api/public/voice/config"))).toBe(false);
    expect(urls.some((u) => u.includes("/api/public/gift-certificates/config"))).toBe(false);
  });

  it("suppresses storefront chrome on /check-in/305395?t=tok on a host domain while preserving Founder Policy 3A Powered by Atlas", async () => {
    _setTenantContextForTests(HOST_SUBDOMAIN_TENANT);
    const urls: string[] = [];
    vi.mocked(global.fetch).mockImplementation(async (input) => {
      const url = String(input);
      urls.push(url);
      if (url.includes("/api/public/checkin/305395")) return json(CHECKIN_PAYLOAD);
      return json({});
    });

    window.history.pushState({}, "", "/check-in/305395?t=tok-host-checkin");
    render(<App />);
    await settle();
    await settle();

    expect(document.getElementById("navbar_container")).toBeNull();
    expect(screen.queryByTestId("support-widget-trigger")).toBeNull();
    expect(screen.queryByTestId("talk-to-us-voice-launcher")).toBeNull();
    expect(document.querySelectorAll("footer")).toHaveLength(1);
    expect(screen.getByTestId("guest-link-footer")).toBeInTheDocument();
    expect(screen.getByTestId("cookie-consent-banner")).toBeInTheDocument();
    expect(screen.getByTestId("checkin-powered-by")).toBeInTheDocument();

    expect(urls.some((u) => u.includes("/api/public/voice/config"))).toBe(false);
    expect(urls.some((u) => u.includes("/api/public/gift-certificates/config"))).toBe(false);
  });
});
