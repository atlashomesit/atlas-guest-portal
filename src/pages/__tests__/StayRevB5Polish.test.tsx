import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PrivacyPage from "../PrivacyPage";
import CookieConsentBanner from "../../components/CookieConsentBanner";
import GuestLinkFooter from "../../components/commonComponents/footer/GuestLinkFooter";
import BookingConfirmationPage from "../BookingConfirmationPage";
import { clearStoredGuestStayMeta, GuestStayProvider } from "../../contexts/GuestStayContext";
import { GuestLinkPageContext } from "../../utils/guestLinkPage";
import { resetCookieConsent } from "../../utils/cookieConsent";
import { _resetTenantContextForTests, _setTenantContextForTests, type TenantInfo } from "../../tenant/tenantContext";
import { _resetTenantResolutionForTests, setMarketplaceMode } from "../../tenant/tenantResolver";
import { settle } from "../../test/settle";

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

describe("R9-REV-B5 Polish Items", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearStoredGuestStayMeta();
    resetCookieConsent();
    _resetTenantContextForTests();
    _resetTenantResolutionForTests();
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearStoredGuestStayMeta();
    resetCookieConsent();
    _resetTenantContextForTests();
    _resetTenantResolutionForTests();
    vi.restoreAllMocks();
  });

  it("PrivacyPage uses 'your host via your booking confirmation' fallback instead of 'Email: <Brand>' when host email is absent", () => {
    setMarketplaceMode(true);
    const { container } = render(
      <MemoryRouter initialEntries={["/privacy?stayHost=Destiny%20Leisure"]}>
        <Routes>
          <Route path="/privacy" element={<PrivacyPage />} />
        </Routes>
      </MemoryRouter>,
    );

    // Expand Grievance Officer section to inspect detail lines
    const grievanceSection = document.getElementById("grievance-redressal");
    expect(grievanceSection).toBeTruthy();
    const toggleBtn = grievanceSection!.querySelector("button");
    expect(toggleBtn).toBeTruthy();
    fireEvent.click(toggleBtn!);

    expect(container.textContent).toContain("Email: your host via your booking confirmation");
    expect(container.textContent).not.toContain("Email: Destiny Leisure");
    expect(container.textContent).not.toContain("Phone / WhatsApp: Destiny Leisure");
  });

  it("CookieConsentBanner treats /privacy?stayHost=... and /privacy?stay=1 as stay routes and links to /privacy?stay=1 on /find-booking and /kiosk when brand is empty", () => {
    setMarketplaceMode(true);
    _setTenantContextForTests({
      slug: "atlas",
      name: "Atlastays",
      brandName: "Atlastays",
      isMarketplaceRoot: true,
    } as TenantInfo);

    // 1. /privacy?stayHost=Destiny%20Leisure uses host brand copy (never Atlastays)
    render(
      <MemoryRouter initialEntries={["/privacy?stayHost=Destiny%20Leisure"]}>
        <CookieConsentBanner />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("cookie-consent-compact-copy").textContent).toContain(
      "Destiny Leisure uses cookies",
    );
    expect(document.getElementById("cookie-consent-desc")?.textContent ?? "").not.toMatch(/Atlastays/i);
    cleanup();

    // 2. /privacy?stay=1 stays neutral (never Atlastays)
    render(
      <MemoryRouter initialEntries={["/privacy?stay=1"]}>
        <CookieConsentBanner />
      </MemoryRouter>,
    );
    expect(document.getElementById("cookie-consent-desc")?.textContent ?? "").not.toMatch(/Atlastays/i);
    cleanup();

    // 3. /find-booking and /kiosk without resolvedStayHostBrand link to /privacy?stay=1
    for (const route of ["/find-booking", "/kiosk"]) {
      render(
        <MemoryRouter initialEntries={[route]}>
          <CookieConsentBanner />
        </MemoryRouter>,
      );
      const privacyLink = screen.getByRole("link", { name: "privacy notice" });
      expect(privacyLink.getAttribute("href"), `href on ${route}`).toBe("/privacy?stay=1");
      cleanup();
    }
  });

  it("GuestLinkFooter normalizes leading-0 11-digit Indian phones (09876543210 -> 919876543210)", () => {
    setMarketplaceMode(true);
    render(
      <GuestStayProvider initialMeta={{ hostBrandName: "Destiny Leisure", hostPhone: "09876543210" }}>
        <GuestLinkPageContext.Provider value={true}>
          <MemoryRouter initialEntries={["/booking/900?t=tok"]}>
            <GuestLinkFooter />
          </MemoryRouter>
        </GuestLinkPageContext.Provider>
      </GuestStayProvider>,
    );

    expect(screen.getByTestId("guest-link-help")).toHaveAttribute("href", "https://wa.me/919876543210");
  });

  it("BookingConfirmationPage skips writing offline cache when checkoutDateIso is already in the past on online fetch", async () => {
    window.sessionStorage.setItem("booking_901_payment_status", "success");
    window.localStorage.setItem("atlas_stay_arrival_cache_901_tok-past", JSON.stringify({ stale: true }));
    vi.mocked(global.fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/guest/bookings/901/summary")) {
        return jsonResponse({
          bookingId: 901,
          bookingRef: "BK-901",
          listingId: 88,
          guestId: 89,
          guestName: "Past Guest",
          propertyName: "Old Stay Villa",
          listingName: "Old Stay Villa",
          checkinDate: "2024-01-01",
          checkoutDate: "2024-01-03",
          checkinDateIso: "2024-01-01",
          checkoutDateIso: "2024-01-03",
          nights: 2,
          status: "Confirmed",
          propertyAddress: "Goa",
          propertyPhone: "+919876543210",
          checkinInstructions: "",
          currency: "INR",
          totalAmount: 6000,
          wifiVisible: false,
        });
      }
      if (url.includes("/modification-requests")) return jsonResponse([]);
      if (url.includes("/add-ons")) return jsonResponse([]);
      if (url.includes("/payment-status")) return jsonResponse({ status: "Paid" });
      return jsonResponse({});
    });

    render(
      <MemoryRouter initialEntries={["/booking/901?t=tok-past1234"]}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(window.localStorage.getItem("atlas_stay_arrival_cache_901_tok-past")).toBeNull();
    expect(window.localStorage.getItem("atlas_stay_arrival_cache_901")).toBeNull();
  });
});
