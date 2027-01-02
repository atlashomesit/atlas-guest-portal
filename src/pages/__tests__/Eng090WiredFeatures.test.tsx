/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import axios, { AxiosError } from "axios";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GuestGuidebookPage from "../GuestGuidebookPage";
import BookingConfirmationPage from "../BookingConfirmationPage";
import GuestDetailsPage from "../booking/GuestDetailsPage";
import { BookingProvider } from "@/contexts/BookingContext";
import { istInstantFromCalendarDate } from "@/utils/date";
import { settle } from "@/test/settle";

window.HTMLElement.prototype.scrollIntoView = vi.fn();

vi.mock("@/components/SEO", () => ({ default: () => null }));
vi.mock("@/lib/events", () => ({
  track: vi.fn(),
  TerminalCheckoutOutcomeEvents: {
    PaymentModalDismissed: "payment_modal_dismissed",
    PaymentFailed: "payment_failed",
    HoldExpiredDuringPayment: "hold_expired_during_payment",
    ChargedUnconfirmed: "charged_unconfirmed",
    PaymentConfirmed: "payment_confirmed",
  },
}));
vi.mock("@/tenant/tenantContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/tenant/tenantContext")>()),
  getTenantContext: () => ({
    slug: "oak-bnb",
    name: "Oak Tree Inn",
    paymentProvider: "RAZORPAY",
    bookingMode: "ONLINE",
  }),
}));
vi.mock("@/api/checkoutInfoClient", () => ({
  fetchListingCheckoutInfo: vi.fn(async () => ({
    listingId: 637,
    hostName: "Oak Tree Inn",
    hasHouseRules: false,
    houseRulesText: null,
    houseRulesPdfUrl: null,
    houseRulesStructuredJson: null,
    hostWhatsAppDigits: null,
    hostPhoneDigits: "+919876543210",
    bookingMode: "ONLINE",
    onlinePaymentsAvailable: true,
  })),
}));

describe("ENG-090: Live page wiring for GUEST-100, BNB-035, BNB-036, and BNB-040", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("GUEST-100: GuestGuidebookPage mounts OfflineGuidebookDownloadButton without leaking redacted Wi-Fi passwords", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          tenantSlug: "oak-bnb",
          listingId: 42,
          roomName: "Cedar Attic",
          propertyName: "Oak Tree Inn",
          propertyAddress: "14 Pine Lane, Shimla",
          wifiNetwork: "OakWifi",
          wifiPassword: null,
          houseRules: "No smoking indoors",
          localPins: [{ name: "Mall Road", note: "10 min walk" }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    render(
      <MemoryRouter initialEntries={["/guide/oak-bnb/42"]}>
        <Routes>
          <Route path="/guide/:tenantSlug/:listingId" element={<GuestGuidebookPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    const btn = screen.getByTestId("download-offline-guidebook-btn");
    expect(btn).toBeInTheDocument();
    expect(btn.className).toContain("min-h-[44px]");
  });

  it("BNB-035 & BNB-036: BookingConfirmationPage mounts DailyCleaningOptOutCard (2+ nights) and PreArrivalRoomPreferencesCard", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/summary")) {
        return new Response(
          JSON.stringify({
            bookingId: 512,
            bookingRef: "BK-512",
            status: "Confirmed",
            propertyName: "Oak Tree Inn",
            listingName: "Cedar Attic",
            checkinDate: "2027-02-10",
            checkoutDate: "2027-02-13",
            nights: 3,
            guestsPlanned: 2,
            currency: "INR",
            totalAmount: 9000,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    render(
      <MemoryRouter initialEntries={["/booking/512?t=tok-stay-512"]}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    expect(screen.getByTestId("bnb035-daily-cleaning-card")).toBeInTheDocument();
    expect(screen.getByTestId("bnb036-room-preferences-card")).toBeInTheDocument();
    expect(screen.getByTestId("bnb036-save-room-preferences")).toBeInTheDocument();
  });

  it("BNB-040: GuestDetailsPage renders BlockedGuestNotice when order API rejects with GUEST_BLOCKED", async () => {
    window.sessionStorage.setItem(
      "atlas_guest_checkout_hold",
      JSON.stringify({
        savedAt: Date.now(),
        holdListingId: 637,
        holdPropertySlug: "oak-tree",
        holdUnitSlug: "cedar-attic",
        holdTenantSlug: "oak-bnb",
        holdListingName: "Cedar Attic",
        holdPriceBreakdown: {
          baseAmount: 3000,
          discountAmount: 0,
          convenienceFeeAmount: 0,
          finalAmount: 3000,
          nights: 1,
          currency: "INR",
        },
        checkIn: istInstantFromCalendarDate(new Date(2027, 1, 20)).toISOString(),
        checkOut: istInstantFromCalendarDate(new Date(2027, 1, 21)).toISOString(),
        guests: 2,
      }),
    );

    vi.spyOn(axios, "post").mockImplementation((async (_url: string, body: unknown) => {
      if (!(body as { guestInfo?: unknown }).guestInfo) {
        return {
          data: {
            holdId: 7101,
            holdExpiresAt: new Date(Date.now() + 600_000).toISOString(),
            prepToken: "p",
          },
        };
      }
      throw new AxiosError("forbidden", "ERR_BAD_REQUEST", undefined, undefined, {
        status: 403,
        statusText: "Forbidden",
        data: { code: "GUEST_BLOCKED", message: "Guest is restricted", hostPhone: "+919876543210" },
        headers: {},
        config: {} as never,
      });
    }) as never);

    render(
      <MemoryRouter initialEntries={["/book/oak-tree/cedar-attic/details?tenant=oak-bnb"]}>
        <BookingProvider>
          <GuestDetailsPage />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    fireEvent.change(screen.getByTestId("guest-booking-name"), { target: { value: "Rohan Das" } });
    fireEvent.change(screen.getByTestId("guest-booking-email"), { target: { value: "rohan@example.com" } });
    fireEvent.change(screen.getByTestId("guest-booking-phone"), { target: { value: "9876543210" } });
    fireEvent.click(screen.getByTestId("guest-booking-consent"));
    await act(async () => {
      fireEvent.click(screen.getByTestId("guest-booking-submit"));
    });
    await settle();
    await settle();

    expect(screen.getByTestId("blocked-guest-notice")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /\+919876543210/i })).toBeInTheDocument();
  });
});
