import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../../App";
import CookieConsentBanner from "../../components/CookieConsentBanner";
import DpdpFiduciaryNotice from "../../components/compliance/DpdpFiduciaryNotice";
import PrivacyPage from "../PrivacyPage";
import PreArrivalFormPage from "../PreArrivalFormPage";
import StayExtensionPage from "../StayExtensionPage";
import LobbyCheckinLinkPage from "../LobbyCheckinLinkPage";
import ReviewSubmitPage from "../ReviewSubmitPage";
import {
  clearStoredGuestStayMeta,
  GuestStayProvider,
  writeStoredGuestStayMeta,
} from "../../contexts/GuestStayContext";
import { isGuestLink } from "../../utils/guestLinkPage";
import { resetCookieConsent } from "../../utils/cookieConsent";
import { _resetTenantContextForTests, _setTenantContextForTests, type TenantInfo } from "../../tenant/tenantContext";
import { _resetTenantResolutionForTests, setMarketplaceMode } from "../../tenant/tenantResolver";
import { settle } from "../../test/settle";

describe("STAY-008-FE: DPDP cookie banner & host-branded privacy notice across all stay routes", () => {
  beforeAll(async () => {
    await Promise.all([
      import("../KioskCheckIn"),
      import("../../components/CookieConsentBanner"),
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
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    cleanup();
    clearStoredGuestStayMeta();
    resetCookieConsent();
    _resetTenantContextForTests();
    _resetTenantResolutionForTests();
    window.history.replaceState({}, "", "/");
    vi.restoreAllMocks();
  });

  it("includes /find-booking and /your-booking in isGuestLink and CookieConsentBanner isGuestStayRoute", () => {
    expect(isGuestLink("/find-booking", "")).toBe(true);
    expect(isGuestLink("/your-booking", "")).toBe(true);

    setMarketplaceMode(true);
    _setTenantContextForTests({
      slug: "atlas",
      name: "Atlastays",
      brandName: "Atlastays",
      isMarketplaceRoot: true,
    } as TenantInfo);

    for (const route of ["/find-booking", "/your-booking"]) {
      render(
        <MemoryRouter initialEntries={[`${route}?brand=atlastays`]}>
          <CookieConsentBanner />
        </MemoryRouter>,
      );

      const desc = document.getElementById("cookie-consent-desc")?.textContent ?? "";
      expect(desc, `desc on ${route}`).not.toMatch(/Atlastays/i);
      const privacyLink = screen.getByRole("link", { name: "privacy notice" });
      expect(privacyLink.getAttribute("href"), `href on ${route}`).not.toContain("brand=atlastays");
      cleanup();
    }
  });

  it("mounts CookieConsentBanner on /kiosk in App without Atlastays branding", async () => {
    setMarketplaceMode(true);
    window.history.pushState({}, "", "/kiosk");
    render(<App />);
    await settle();
    await settle();

    expect(screen.getByTestId("kiosk-container")).toBeInTheDocument();
    const banner = screen.getByTestId("cookie-consent-banner");
    expect(banner).toBeInTheDocument();
    expect(banner.textContent).not.toMatch(/Atlastays/i);
  });

  it("CookieConsentBanner resolves stay host brand name on shared atlastays.com stay links (never Atlastays or 'This site' when host brand is available)", () => {
    setMarketplaceMode(true);
    _setTenantContextForTests({
      slug: "atlas",
      name: "Atlastays",
      brandName: "Atlastays",
      isMarketplaceRoot: true,
    } as TenantInfo);

    render(
      <GuestStayProvider initialMeta={{ hostBrandName: "Destiny Leisure", hostPhone: "+919876543210" }}>
        <MemoryRouter initialEntries={["/booking/272836?t=tok-destiny"]}>
          <CookieConsentBanner />
        </MemoryRouter>
      </GuestStayProvider>,
    );

    const compact = screen.getByTestId("cookie-consent-compact-copy").textContent ?? "";
    const desc = document.getElementById("cookie-consent-desc")?.textContent ?? "";
    expect(compact).toContain("Destiny Leisure uses cookies");
    expect(desc).not.toContain("Atlastays");
    expect(desc).not.toContain("This site");

    const privacyLink = screen.getByRole("link", { name: "privacy notice" });
    const href = privacyLink.getAttribute("href") ?? "";
    expect(href).toContain("/privacy");
    expect(href).toContain("stayHost=Destiny");
    expect(href).not.toContain("brand=atlastays");
  });

  it("PrivacyPage shows the host as Data Fiduciary (never Atlastays or hardcoded Sreekar Atla) when reached from a stay link on atlastays.com", () => {
    setMarketplaceMode(true);
    _setTenantContextForTests({
      slug: "atlas",
      name: "Atlastays",
      brandName: "Atlastays",
      isMarketplaceRoot: true,
    } as TenantInfo);

    const { container } = render(
      <MemoryRouter initialEntries={["/privacy?stayHost=Destiny%20Leisure"]}>
        <Routes>
          <Route path="/privacy" element={<PrivacyPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(document.title).toContain("Destiny Leisure");
    expect(container.textContent).toContain("Destiny Leisure");
    expect(container.textContent).not.toContain("Atlastays");
    expect(container.textContent).not.toContain("Sreekar Atla");
    expect(container.textContent).not.toContain("privacy@atlastays.com");
    expect(container.textContent).not.toContain("70324");
  });

  it("PrivacyPage honors stored stay context from sessionStorage and falls back to 'Your host' when no brand name was passed", () => {
    setMarketplaceMode(true);
    writeStoredGuestStayMeta({ hostBrandName: null }, true);

    const { container } = render(
      <MemoryRouter initialEntries={["/privacy"]}>
        <Routes>
          <Route path="/privacy" element={<PrivacyPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(document.title).toContain("Your host");
    expect(container.textContent).toContain("Your host");
    expect(container.textContent).not.toContain("Atlastays");
    expect(container.textContent).not.toContain("Sreekar Atla");
  });

  it("PrivacyPage uses tenant legalContactPack.grievanceOfficerName on non-T1 host domains and never leaks Sreekar Atla", () => {
    _setTenantContextForTests({
      id: 229,
      slug: "destiny-leisure",
      name: "Destiny Leisure",
      brandName: "Destiny Leisure",
      guestCommsBrandingMode: "Neutral",
      legalContactPack: {
        legalName: "Destiny Leisure Hospitality Pvt Ltd",
        displayName: "Destiny Leisure",
        contactEmail: "privacy@destinyleisure.example",
        contactPhone: "+919876543210",
        grievanceOfficerName: "Meera Nair",
        isCustomDomain: true,
        showAtlasFooterCredit: false,
      },
    } as TenantInfo);

    const { container } = render(
      <MemoryRouter initialEntries={["/privacy"]}>
        <Routes>
          <Route path="/privacy" element={<PrivacyPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(container.textContent).toContain("Destiny Leisure Hospitality Pvt Ltd");
    expect(container.textContent).toContain("Meera Nair");
    expect(container.textContent).toContain("privacy@destinyleisure.example");
    expect(container.textContent).not.toContain("Sreekar Atla");
    expect(container.textContent).not.toContain("Atlastays");
  });

  it("DpdpFiduciaryNotice never appends ?brand=atlastays on guest stay routes even in marketplace mode", () => {
    setMarketplaceMode(true);
    window.history.replaceState({}, "", "/check-in/BK-101?t=tok-1&brand=atlastays");

    render(<DpdpFiduciaryNotice hostName="Coorg Mist Villas" includesIdRetention />);

    const link = screen.getByTestId("dpdp-fiduciary-notice-privacy-link");
    const href = link.getAttribute("href") ?? "";
    expect(href).not.toContain("brand=atlastays");
    expect(href).toContain("/privacy");
    expect(href).toContain("stayHost=Coorg");
  });

  it("includes /trip-summary/:shareToken and stay-scoped /privacy in isGuestLink and suppresses marketplace chrome in App", async () => {
    expect(isGuestLink("/trip-summary/share-tok-123", "")).toBe(true);
    expect(isGuestLink("/privacy", "?stayHost=Destiny%20Leisure")).toBe(true);
    expect(isGuestLink("/privacy", "?stay=1")).toBe(true);
    expect(isGuestLink("/privacy", "")).toBe(false);

    setMarketplaceMode(true);
    _setTenantContextForTests({
      slug: "atlas",
      name: "Atlastays",
      brandName: "Atlastays",
      isMarketplaceRoot: true,
    } as TenantInfo);

    window.history.pushState({}, "", "/privacy?stayHost=Destiny%20Leisure");
    render(<App />);
    await settle();
    await settle();

    expect(document.getElementById("navbar_container")).toBeNull();
    expect(screen.queryByTestId("support-widget-trigger")).toBeNull();
    expect(screen.getByTestId("guest-link-footer")).toBeInTheDocument();
  });

  it("PreArrivalFormPage, StayExtensionPage, LobbyCheckinLinkPage, and ReviewSubmitPage register host brand into GuestStayContext for CookieConsentBanner", async () => {
    setMarketplaceMode(true);
    _setTenantContextForTests({
      slug: "atlas",
      name: "Atlastays",
      brandName: "Atlastays",
      isMarketplaceRoot: true,
    } as TenantInfo);

    const cases: Array<{
      name: string;
      initialEntry: string;
      routePath: string;
      element: React.ReactElement;
      payload: Record<string, unknown>;
      expectedBrand: string;
    }> = [
      {
        name: "PreArrivalFormPage",
        initialEntry: "/pre-arrival?bookingId=91&token=tok-pa",
        routePath: "/pre-arrival",
        element: <PreArrivalFormPage />,
        payload: { bookingId: 91, propertyName: "Malabar Estates", listingName: "Spice Villa" },
        expectedBrand: "Malabar Estates",
      },
      {
        name: "StayExtensionPage",
        initialEntry: "/stay-extension/ext-tok-92",
        routePath: "/stay-extension/:token",
        element: <StayExtensionPage />,
        payload: {
          bookingId: 92,
          propertyName: "Coorg Mist Retreat",
          listingName: "Estate Cottage",
          side: "after",
          extraNightDate: "2099-09-05",
          newCheckInDate: "2099-09-03",
          newCheckOutDate: "2099-09-06",
          standardRateInr: 4000,
          discountedRateInr: 3600,
          gstAmountInr: 0,
          totalOfferInr: 3600,
          discountPercent: 10,
          savingsInr: 400,
          available: true,
        },
        expectedBrand: "Coorg Mist Retreat",
      },
      {
        name: "LobbyCheckinLinkPage",
        initialEntry: "/lobby/lobby-tok-93",
        routePath: "/lobby/:token",
        element: <LobbyCheckinLinkPage />,
        payload: { propertyName: "Zostel Heritage", available: true, frontDeskLine: "+919876543210" },
        expectedBrand: "Zostel Heritage",
      },
      {
        name: "ReviewSubmitPage",
        initialEntry: "/review/94?t=rev-tok-94",
        routePath: "/review/:bookingId",
        element: <ReviewSubmitPage />,
        payload: {
          bookingId: 94,
          guestName: "Rohan",
          propertyName: "Sahyadri Retreats",
          listingName: "Pool Suite",
          listingId: 901,
          checkedOut: true,
          alreadyReviewed: false,
          checkoutDate: "2026-12-20",
        },
        expectedBrand: "Sahyadri Retreats",
      },
    ];

    for (const c of cases) {
      resetCookieConsent();
      clearStoredGuestStayMeta();
      vi.mocked(global.fetch).mockImplementation(async () =>
        new Response(JSON.stringify(c.payload), { status: 200, headers: { "content-type": "application/json" } }),
      );
      render(
        <GuestStayProvider>
          <MemoryRouter initialEntries={[c.initialEntry]}>
            <Routes>
              <Route path={c.routePath} element={c.element} />
            </Routes>
            <CookieConsentBanner />
          </MemoryRouter>
        </GuestStayProvider>,
      );
      await settle();
      const compact = screen.getByTestId("cookie-consent-compact-copy").textContent ?? "";
      expect(compact, c.name).toContain(`${c.expectedBrand} uses cookies`);
      expect(compact, c.name).not.toMatch(/Atlastays|This site/i);
      cleanup();
    }
  });
});
