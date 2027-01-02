/** @vitest-environment jsdom */

/**
 * TASK-1040769: Public Digital Welcome Book (/guide/:tenantSlug/:listingId) must never leak
 * Tenant 1 Atlas Homes logo, storefront navbar, email, phone, copyright footer, SupportWidget,
 * TalkToUsVoiceWidget, or tenantSlug=atlas config fetches when opened on a shared host.
 */
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../../App";
import { clearStoredGuestStayMeta } from "../../contexts/GuestStayContext";
import { resetCookieConsent } from "../../utils/cookieConsent";
import { extractGuideRouteTenantSlug, isGuestLink } from "../../utils/guestLinkPage";
import {
  _resetTenantContextForTests,
  _setTenantContextForTests,
  type TenantInfo,
} from "../../tenant/tenantContext";
import { _resetTenantResolutionForTests } from "../../tenant/tenantResolver";
import { settle } from "../../test/settle";

const TENANT_1_ATLAS_CONTEXT: TenantInfo = {
  id: 1,
  slug: "atlas",
  name: "Atlas Homes",
  brandName: "Atlas Homes",
  brandNameLong: "Atlas E2E Homestay",
  tagline: "Thoughtfully curated stays in Hyderabad",
  whatsappBookingPhone: "917032493290",
  legalContactPack: {
    legalName: "Atlas E2E Homestay",
    displayName: "Atlas Homes",
    contactEmail: "atlashomeskphb@gmail.com",
    contactPhone: "+91-7032493290",
    showAtlasFooterCredit: false,
    isCustomDomain: false,
  },
};

const EXTERNAL_GUIDEBOOK = {
  tenantSlug: "external-host",
  listingId: 42,
  roomName: "Sea Breeze Suite",
  propertyName: "QA Fixture Beach Villa",
  hostBrandName: "External Villa Stays",
  propertyAddress: "12 Beach Road, Goa",
  hostContactPhone: "+919876543210",
  checkInTime: "14:00",
  checkOutTime: "11:00",
  wifiNetwork: "BeachVilla-Guest",
  wifiPassword: null,
  houseRules: "Quiet hours after 10 PM.",
};

describe("TASK-1040769: /guide/:tenantSlug/:listingId white-label isolation under Tenant 1 context", () => {
  beforeAll(async () => {
    await Promise.all([
      import("../GuestGuidebookPage"),
      import("../../components/CookieConsentBanner"),
      import("../../components/support/SupportWidget"),
    ]);
  }, 60_000);

  beforeEach(() => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearStoredGuestStayMeta();
    resetCookieConsent();
    _resetTenantContextForTests();
    _resetTenantResolutionForTests();
    document.title = "Atlas Homes — Comfort Redefined";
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

  it("recognizes /guide/:tenantSlug/:listingId as a guest link and extracts the tenant slug", () => {
    expect(isGuestLink("/guide/external-host/42", "")).toBe(true);
    expect(isGuestLink("/guide/qa-fixture-vacation/4633", "")).toBe(true);
    expect(extractGuideRouteTenantSlug("/guide/external-host/42")).toBe("external-host");
    expect(extractGuideRouteTenantSlug("/booking/42")).toBeNull();
  });

  it("suppresses Tenant 1 navbar, marketing footer, SupportWidget, Voice/Gift fetches, and all Atlas contact leaks", async () => {
    _setTenantContextForTests(TENANT_1_ATLAS_CONTEXT);

    const requestedUrls: string[] = [];
    vi.mocked(global.fetch).mockImplementation(async (input) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes("/api/public/guide/external-host/42")) {
        return new Response(JSON.stringify(EXTERNAL_GUIDEBOOK), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({}), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    window.history.pushState({}, "", "/guide/external-host/42");
    render(<App />);
    await settle();
    await settle();

    // Guidebook content renders cleanly for the external host
    expect(screen.getByTestId("guest-guidebook-page")).toBeInTheDocument();
    expect(screen.getByTestId("guidebook-room-name")).toHaveTextContent("Sea Breeze Suite");

    // Storefront navbar, marketing footer, SupportWidget, and TalkToUsVoiceWidget are NOT mounted
    expect(document.getElementById("navbar_container")).toBeNull();
    expect(screen.queryByTestId("support-widget-trigger")).toBeNull();
    expect(screen.queryByTestId("talk-to-us-voice-launcher")).toBeNull();
    expect(document.querySelectorAll("footer")).toHaveLength(1);

    // Slim host-branded GuestLinkFooter + host-branded CookieConsentBanner ARE mounted
    const footer = screen.getByTestId("guest-link-footer");
    expect(footer).toBeInTheDocument();
    const helpLink = screen.getByTestId("guest-link-help");
    expect(helpLink).toHaveAttribute("href", "https://wa.me/919876543210");
    expect(helpLink.getAttribute("href")).not.toContain("7032493290");

    const banner = screen.getByTestId("cookie-consent-banner");
    expect(banner).toBeInTheDocument();
    expect(banner.textContent).toContain("External Villa Stays");
    expect(banner.textContent).not.toMatch(/atlas/i);

    // Zero pre-booking gift-certificate or voice config fetches for Tenant 1
    expect(requestedUrls.some((u) => u.includes("/api/public/gift-certificates/config"))).toBe(false);
    expect(requestedUrls.some((u) => u.includes("/api/public/voice/config"))).toBe(false);

    // Zero Tenant 1 / Atlas Homes brand, tagline, email, phone, or copyright leaks anywhere in DOM
    const bodyText = document.body.textContent ?? "";
    const bodyHtml = document.body.innerHTML;
    expect(bodyText).not.toMatch(/atlas\s*homes/i);
    expect(bodyText).not.toMatch(/atlas\s*e2e/i);
    expect(bodyText).not.toMatch(/atlastays/i);
    expect(bodyText).not.toMatch(/Thoughtfully curated stays/i);
    expect(bodyText).not.toMatch(/Where to\?/i);
    expect(bodyText).not.toMatch(/Chat with us/i);
    expect(bodyHtml).not.toContain("atlashomeskphb@gmail.com");
    expect(bodyHtml).not.toContain("7032493290");
    expect(document.title).not.toMatch(/atlas/i);
  });
});
