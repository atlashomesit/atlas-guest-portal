import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../../App";
import { resetCookieConsent } from "../../utils/cookieConsent";
import { _resetTenantContextForTests, _setTenantContextForTests, type TenantInfo } from "../../tenant/tenantContext";
import { _resetTenantResolutionForTests, setDomainResolvedSlug, setMarketplaceMode } from "../../tenant/tenantResolver";
import { settle } from "../../test/settle";

describe("STAY-015-FE: /your-booking lookup route & neutral /find-booking chrome", () => {
  beforeAll(async () => {
    await Promise.all([
      import("../FindBookingPage"),
      import("../YourBookingPage"),
      import("../../components/CookieConsentBanner"),
    ]);
  }, 60_000);

  beforeEach(() => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    window.localStorage.clear();
    window.sessionStorage.clear();
    resetCookieConsent();
    _resetTenantContextForTests();
    _resetTenantResolutionForTests();
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    cleanup();
    resetCookieConsent();
    _resetTenantContextForTests();
    _resetTenantResolutionForTests();
    window.history.replaceState({}, "", "/");
    vi.restoreAllMocks();
  });

  it("renders FindBookingPage at /your-booking (before /:shortCode) without Atlastays marketplace chrome", async () => {
    setMarketplaceMode(true);
    _setTenantContextForTests({
      slug: "atlas",
      name: "Atlastays",
      brandName: "Atlastays",
      isMarketplaceRoot: true,
    } as TenantInfo);

    vi.mocked(global.fetch).mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } }),
    );

    window.history.pushState({}, "", "/your-booking");
    render(<App />);
    await settle();
    await settle();

    expect(screen.getByTestId("find-booking-page")).toBeInTheDocument();
    expect(document.getElementById("navbar_container")).toBeNull();
    expect(screen.queryByTestId("support-widget-trigger")).toBeNull();

    const footer = screen.getByTestId("guest-link-footer");
    expect(footer.innerHTML).not.toContain("7032493290");

    const banner = screen.getByTestId("cookie-consent-banner");
    expect(banner.textContent).not.toMatch(/Atlastays/i);

    // Submits lookup cleanly to POST /api/public/bookings/resend-link with phoneOrEmail contract
    fireEvent.change(screen.getByTestId("find-booking-ref-input"), { target: { value: "BK-502" } });
    fireEvent.change(screen.getByTestId("find-booking-contact-input"), { target: { value: "guest@example.com" } });
    fireEvent.click(screen.getByTestId("find-booking-submit"));
    await settle();

    expect(screen.getByTestId("find-booking-success")).toBeInTheDocument();
    const resendCall = vi.mocked(global.fetch).mock.calls.find(([url]) => String(url).includes("/resend-link"));
    expect(resendCall).toBeTruthy();
    const sentHeaders = (resendCall![1]?.headers ?? {}) as Record<string, string>;
    expect(sentHeaders["X-Tenant-Slug"]).toBeUndefined();
    const sentPayload = JSON.parse(String(resendCall![1]?.body ?? "{}")) as Record<string, unknown>;
    expect(sentPayload.bookingRef).toBe("BK-502");
    expect(sentPayload.phoneOrEmail).toBe("guest@example.com");
  });

  it("sends host X-Tenant-Slug on POST /api/public/bookings/resend-link when FindBookingPage is opened on a host custom domain", async () => {
    setMarketplaceMode(false);
    setDomainResolvedSlug("sunset-villa");
    _setTenantContextForTests({
      id: 229,
      slug: "sunset-villa",
      name: "Sunset Villa",
      brandName: "Sunset Villa",
      isMarketplaceRoot: false,
    } as TenantInfo);

    vi.mocked(global.fetch).mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } }),
    );

    window.history.pushState({}, "", "/your-booking");
    render(<App />);
    await settle();
    await settle();

    fireEvent.change(screen.getByTestId("find-booking-ref-input"), { target: { value: "BK-901" } });
    fireEvent.change(screen.getByTestId("find-booking-contact-input"), { target: { value: "guest@sunset.example" } });
    fireEvent.click(screen.getByTestId("find-booking-submit"));
    await settle();

    expect(screen.getByTestId("find-booking-success")).toBeInTheDocument();
    const resendCall = vi.mocked(global.fetch).mock.calls.find(([url]) => String(url).includes("/resend-link"));
    expect(resendCall).toBeTruthy();
    const sentHeaders = (resendCall![1]?.headers ?? {}) as Record<string, string>;
    expect(sentHeaders["X-Tenant-Slug"]).toBe("sunset-villa");
  });

  it("renders /find-booking on atlastays.com without marketplace navbar, footer, or Atlastays cookie banner", async () => {
    setMarketplaceMode(true);
    _setTenantContextForTests({
      slug: "atlas",
      name: "Atlastays",
      brandName: "Atlastays",
      isMarketplaceRoot: true,
    } as TenantInfo);

    window.history.pushState({}, "", "/find-booking");
    render(<App />);
    await settle();
    await settle();

    expect(screen.getByTestId("find-booking-page")).toBeInTheDocument();
    expect(document.getElementById("navbar_container")).toBeNull();
    expect(screen.queryByTestId("support-widget-trigger")).toBeNull();
    expect(screen.getByTestId("guest-link-footer").innerHTML).not.toContain("7032493290");
    expect(screen.getByTestId("cookie-consent-banner").textContent).not.toMatch(/Atlastays/i);
  });

  it("keeps /your-booking/:token routing to YourBookingPage", async () => {
    setMarketplaceMode(true);
    vi.mocked(global.fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          guestFirstName: "Maya",
          homeName: "Garden Suite",
          brand: "Mist Retreat",
          checkInDate: "2027-02-10",
          checkInTime: "14:00",
          checkOutDate: "2027-02-12",
          checkOutTime: "11:00",
          nights: 2,
          reference: "BK-509",
          status: "confirmed",
          isCancelled: false,
          statusMessage: null,
          directionsUrl: "https://maps.app.goo.gl/MistExactPin",
          receipt: {
            title: "Payment receipt",
            note: "",
            currency: "INR",
            total: 6000,
            amountReceived: 6000,
            balance: 0,
            paidThroughBookingSite: false,
            rows: [],
            pdfPath: "receipt.pdf",
          },
          houseRules: null,
          otherRules: null,
          cancellationPolicy: { policyName: "Moderate", headline: "Moderate", detail: "", refundFreeUntilUtc: null, timezoneId: null },
          agreementLine: "",
          supportPhone: null,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    window.history.pushState({}, "", "/your-booking/tok-stay-509");
    render(<App />);
    await settle();
    await settle();

    expect(screen.getByTestId("your-booking-stay")).toBeInTheDocument();
    expect(screen.queryByTestId("find-booking-page")).toBeNull();
  });
});
