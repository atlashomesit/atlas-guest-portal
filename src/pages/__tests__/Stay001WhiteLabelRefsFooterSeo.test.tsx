import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BookingConfirmationPage from "../BookingConfirmationPage";
import RebookingAssistPage from "../RebookingAssistPage";
import KioskCheckIn from "../KioskCheckIn";
import GuestLinkFooter from "../../components/commonComponents/footer/GuestLinkFooter";
import { GuestStayProvider } from "../../contexts/GuestStayContext";
import { GuestLinkPageContext } from "../../utils/guestLinkPage";
import { _resetTenantContextForTests, _setTenantContextForTests, type TenantInfo } from "../../tenant/tenantContext";
import { _resetTenantResolutionForTests, setMarketplaceMode } from "../../tenant/tenantResolver";
import { settle } from "../../test/settle";

vi.mock("../../lib/events", () => ({ track: vi.fn() }));
vi.mock("../../components/WeatherWidget", () => ({ default: () => null }));

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("STAY-001-FE: zero ATL- fallback refs, neutral GuestLinkFooter, and host-branded SEO", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    document.title = "";
    document.head.querySelectorAll("meta[name='description'], meta[property='og:title'], meta[property='og:site_name']").forEach((el) => el.remove());
    _resetTenantContextForTests();
    _resetTenantResolutionForTests();
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    window.sessionStorage.clear();
    _resetTenantContextForTests();
    _resetTenantResolutionForTests();
    vi.restoreAllMocks();
  });

  it("BookingConfirmationPage uses BK- fallback ref (never ATL-) and sets host-branded SEO title/description/og:site_name", async () => {
    window.sessionStorage.setItem("booking_272836_payment_status", "success");
    vi.mocked(global.fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/guest/bookings/272836/summary")) {
        return jsonResponse({
          bookingId: 272836,
          bookingRef: undefined,
          listingId: 88,
          guestId: 4001,
          guestName: "Rohan Sharma",
          propertyName: "Garden Pool Villa",
          listingName: "Garden Pool Villa",
          hostBrandName: "Destiny Leisure",
          checkinDate: "2027-01-10",
          checkoutDate: "2027-01-12",
          nights: 2,
          status: "Confirmed",
          propertyAddress: "Gachibowli, Hyderabad",
          propertyPhone: "+919876543210",
          checkinInstructions: "Gate code sent on check-in day.",
          currency: "INR",
          totalAmount: 12000,
          wifiVisible: false,
          preArrivalBriefingVisible: true,
          guestHasDeliverablePhone: false,
        });
      }
      if (url.includes("/modification-requests")) return jsonResponse([]);
      if (url.includes("/add-ons")) return jsonResponse([]);
      if (url.includes("/payment-status")) return jsonResponse({ status: "Paid" });
      return jsonResponse({});
    });

    setMarketplaceMode(true);
    render(
      <GuestLinkPageContext.Provider value={true}>
        <MemoryRouter initialEntries={["/booking/272836?t=tok-destiny"]}>
          <Routes>
            <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
          </Routes>
        </MemoryRouter>
      </GuestLinkPageContext.Provider>,
    );
    await settle();

    // Check-in link must use neutral BK-272836, never ATL-272836
    const checkinLinks = screen.queryAllByRole("link").filter((a) => a.getAttribute("href")?.includes("/check-in/"));
    expect(checkinLinks.length).toBeGreaterThan(0);
    for (const link of checkinLinks) {
      expect(link.getAttribute("href")).toContain("/check-in/BK-272836");
      expect(link.getAttribute("href")).not.toContain("ATL-");
    }

    // Host-branded SEO meta using hostBrandName + propertyName, zero Atlas impersonation
    expect(document.title).toContain("Destiny Leisure");
    expect(document.title).toContain("Garden Pool Villa");
    expect(document.title).not.toMatch(/atlas/i);
    const desc = document.head.querySelector("meta[name='description']")?.getAttribute("content") ?? "";
    expect(desc).toContain("Destiny Leisure");
    expect(desc).not.toMatch(/atlas/i);
    const siteName = document.head.querySelector("meta[property='og:site_name']")?.getAttribute("content") ?? "";
    expect(siteName).toBe("Destiny Leisure");
  });

  it("RebookingAssistPage uses neutral BK- fallback ref when API omits newBookingRef", async () => {
    vi.mocked(global.fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/claim")) {
        return jsonResponse({
          newBookingId: 9555,
          newBookingStatus: "Confirmed",
          balanceDifference: 0,
        });
      }
      return jsonResponse({
        reason: "host_cancelled",
        city: "Goa",
        checkInDate: "2027-02-01",
        checkOutDate: "2027-02-03",
        guests: 2,
        capturedAmount: 8000,
        alternatives: [{ id: 301, name: "Palm Grove Villa", city: "Goa", nightlyRate: 4000 }],
      });
    });

    render(
      <MemoryRouter initialEntries={["/rebooking-assist/BK-9001?t=signed-tok"]}>
        <Routes>
          <Route path="/rebooking-assist/:bookingRef" element={<RebookingAssistPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    fireEvent.click(screen.getByTestId("rebooking-claim-rebook-301"));
    await settle();

    const success = screen.getByTestId("rebooking-claim-success");
    expect(success.textContent).toContain("BK-9555");
    expect(success.textContent).not.toContain("ATL-9555");
  });

  it("KioskCheckIn placeholder and empty-ref validation contain zero ATL- strings, and all locales have zero ATL- placeholders", () => {
    window.localStorage.setItem("atlas_kiosk_key", "ak_kiosk_test_key");
    render(
      <MemoryRouter initialEntries={["/kiosk"]}>
        <Routes>
          <Route path="/kiosk" element={<KioskCheckIn />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByTestId("kiosk-begin-btn"));
    const refInput = screen.getByTestId("kiosk-ref-input") as HTMLInputElement;
    expect(refInput.placeholder).not.toContain("ATL-");
    expect(refInput.placeholder).toContain("BK-");

    fireEvent.click(screen.getByTestId("kiosk-lookup-submit"));
    const err = screen.getByTestId("kiosk-error");
    expect(err.textContent).not.toContain("ATL-");
    expect(err.textContent).toContain("BK-");

    // Verify all locale files have zero ATL- / ATL2026 booking-ref placeholders
    const localesDir = resolve(__dirname, "../../i18n/locales");
    for (const file of readdirSync(localesDir).filter((f) => f.endsWith(".json"))) {
      const content = readFileSync(resolve(localesDir, file), "utf8");
      expect(content, `${file} contains ATL-`).not.toMatch(/ATL-\d|ATL2026/i);
    }
  });

  it("GuestLinkFooter NEVER falls back to Atlas personal WhatsApp (7032493290) on shared atlastays.com stay links", () => {
    setMarketplaceMode(true);
    _setTenantContextForTests({
      slug: "atlas",
      name: "Atlastays",
      brandName: "Atlastays",
      isMarketplaceRoot: true,
    } as TenantInfo);

    render(
      <GuestLinkPageContext.Provider value={true}>
        <MemoryRouter initialEntries={["/booking/272836?t=tok-destiny"]}>
          <GuestLinkFooter />
        </MemoryRouter>
      </GuestLinkPageContext.Provider>,
    );

    const footer = screen.getByTestId("guest-link-footer");
    const links = [...footer.querySelectorAll("a")].map((a) => a.getAttribute("href") ?? "");
    expect(links.join(" ")).not.toContain("7032493290");
    expect(screen.queryByTestId("guest-link-help")).toBeNull();
  });

  it("GuestLinkFooter renders ONLY the host's own WhatsApp when stay provides hostPhone on shared atlastays.com", () => {
    setMarketplaceMode(true);
    _setTenantContextForTests({
      slug: "atlas",
      name: "Atlastays",
      brandName: "Atlastays",
      isMarketplaceRoot: true,
    } as TenantInfo);

    render(
      <GuestStayProvider initialMeta={{ hostBrandName: "Destiny Leisure", hostPhone: "+91 98765 43210" }}>
        <GuestLinkPageContext.Provider value={true}>
          <MemoryRouter initialEntries={["/booking/272836?t=tok-destiny"]}>
            <GuestLinkFooter />
          </MemoryRouter>
        </GuestLinkPageContext.Provider>
      </GuestStayProvider>,
    );

    const help = screen.getByTestId("guest-link-help");
    expect(help).toHaveAttribute("href", "https://wa.me/919876543210");
    expect(help.getAttribute("href")).not.toContain("7032493290");
  });
});
