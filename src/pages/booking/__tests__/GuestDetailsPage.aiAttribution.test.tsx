import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import axios from "axios";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingProvider } from "@/contexts/BookingContext";
import { istInstantFromCalendarDate } from "@/utils/date";
import type { ListingCheckoutInfo } from "@/api/checkoutInfoClient";
import GuestDetailsPage from "../GuestDetailsPage";
import { settle } from "@/test/settle";

window.HTMLElement.prototype.scrollIntoView = vi.fn();

const ctx = vi.hoisted(() => ({
  info: null as null | Record<string, unknown>,
  tenant: {
    slug: "atlas-homes",
    name: "Atlas Homes",
    paymentProvider: "RAZORPAY",
    bookingMode: "ONLINE" as const,
    isMarketplaceRoot: true,
  },
}));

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
vi.mock("@/tenant/tenantContext", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/tenant/tenantContext")>()), getTenantContext: () => ctx.tenant }));
vi.mock("@/tenant/tenantResolver", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isMarketplaceMode: () => true,
  isMarketplaceHostname: () => true,
}));
vi.mock("@/api/checkoutInfoClient", () => ({
  fetchListingCheckoutInfo: vi.fn(async () => ctx.info),
}));

const CHECKOUT_HOLD_KEY = "atlas_guest_checkout_hold";
const FUTURE = () => new Date(Date.now() + 10 * 60_000).toISOString();

function baseInfo(): ListingCheckoutInfo {
  return {
    listingId: 637,
    hostName: "Atlas Homes",
    hasHouseRules: false,
    houseRulesText: null,
    houseRulesPdfUrl: null,
    houseRulesStructuredJson: null,
    hostWhatsAppDigits: "919123456789",
    hostPhoneDigits: "919123456780",
    bookingMode: "ONLINE",
    onlinePaymentsAvailable: true,
  };
}

function seedDraft(
  holdBookingChannel: "ai_receptionist" | "marketplace" | null,
  holdTenantSlug: string = "atlas-homes",
) {
  window.sessionStorage.setItem(
    CHECKOUT_HOLD_KEY,
    JSON.stringify({
      savedAt: Date.now(),
      holdListingId: 637,
      holdPropertySlug: holdTenantSlug,
      holdUnitSlug: "penthouse",
      holdTenantSlug,
      holdListingName: "Penthouse",
      holdBookingChannel,
      holdPriceBreakdown: {
        baseAmount: 4350,
        discountAmount: 0,
        convenienceFeeAmount: 0,
        finalAmount: 4350,
        nights: 1,
        currency: "INR",
      },
      checkIn: istInstantFromCalendarDate(new Date(2026, 11, 20)).toISOString(),
      checkOut: istInstantFromCalendarDate(new Date(2026, 11, 21)).toISOString(),
      guests: 2,
    }),
  );
}

function fillAndSubmit() {
  fireEvent.change(screen.getByTestId("guest-booking-name"), { target: { value: "Asha Rao" } });
  fireEvent.change(screen.getByTestId("guest-booking-email"), { target: { value: "asha@example.com" } });
  fireEvent.change(screen.getByTestId("guest-booking-phone"), { target: { value: "9876543210" } });
  fireEvent.click(screen.getByTestId("guest-booking-consent"));
  fireEvent.click(screen.getByTestId("guest-booking-submit"));
}

describe("AGT-1122: GuestDetailsPage submits bookingSource='ai_receptionist' on atlastays.com marketplace origin", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    ctx.info = baseInfo();
    class MockRazorpay {
      on() {}
      open() {}
    }
    (window as unknown as { Razorpay: unknown }).Razorpay = MockRazorpay;
    vi.spyOn(axios, "get").mockResolvedValue({ data: {} } as never);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({}), { status: 200, headers: { "content-type": "application/json" } })),
    );
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.sessionStorage.clear();
  });

  it("submits bookingSource='ai_receptionist' when holdBookingChannel is 'ai_receptionist' on atlastays.com", async () => {
    seedDraft("ai_receptionist");
    const postSpy = vi.spyOn(axios, "post").mockImplementation((async (_url: string, body: unknown) => {
      const b = body as { guestInfo?: unknown };
      if (!b.guestInfo) {
        return { data: { holdId: 7001, holdExpiresAt: FUTURE(), prepToken: "prep-7001", finalAmount: 4350 } };
      }
      return { data: { keyId: "rzp_test_x", orderId: "order_x", bookingId: 7001, bookingToken: "tok", amount: 4350 } };
    }) as never);

    render(
      <MemoryRouter initialEntries={["/book/atlas-homes/penthouse/details?tenant=atlas-homes"]}>
        <BookingProvider>
          <GuestDetailsPage />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    fillAndSubmit();
    await settle();
    await settle();

    const orderCall = postSpy.mock.calls.find(([, b]) => Boolean((b as { guestInfo?: unknown })?.guestInfo));
    expect(orderCall).toBeTruthy();
    const payload = orderCall![1] as {
      bookingSource?: string;
      channel?: string;
      bookingDraft?: { bookingSource?: string; channel?: string };
    };
    expect(payload.bookingSource).toBe("ai_receptionist");
    expect(payload.bookingDraft?.bookingSource).toBe("ai_receptionist");
    expect(payload.bookingDraft?.channel).toBe("ai_receptionist");
  });

  it("still submits bookingSource='marketplace' for plain atlastays.com checkout without AI attribution", async () => {
    seedDraft(null);
    const postSpy = vi.spyOn(axios, "post").mockImplementation((async (_url: string, body: unknown) => {
      const b = body as { guestInfo?: unknown };
      if (!b.guestInfo) {
        return { data: { holdId: 7002, holdExpiresAt: FUTURE(), prepToken: "prep-7002", finalAmount: 4350 } };
      }
      return { data: { keyId: "rzp_test_x", orderId: "order_y", bookingId: 7002, bookingToken: "tok", amount: 4350 } };
    }) as never);

    render(
      <MemoryRouter initialEntries={["/book/atlas-homes/penthouse/details?tenant=atlas-homes"]}>
        <BookingProvider>
          <GuestDetailsPage />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    fillAndSubmit();
    await settle();
    await settle();

    const orderCall = postSpy.mock.calls.find(([, b]) => Boolean((b as { guestInfo?: unknown })?.guestInfo));
    expect(orderCall).toBeTruthy();
    const payload = orderCall![1] as {
      bookingSource?: string;
      bookingDraft?: { bookingSource?: string; channel?: string };
    };
    expect(payload.bookingSource).toBe("marketplace");
    expect(payload.bookingDraft?.bookingSource).toBe("marketplace");
  });

  it("does NOT leak Tenant A ai_receptionist attribution in sessionStorage onto Tenant B marketplace checkout without ?tenant= in URL", async () => {
    const { captureDirectLeadAttribution } = await import("@/utils/directLeadAttribution");
    captureDirectLeadAttribution("?tenant=tenant-a&src=ai_receptionist", Date.now());
    seedDraft("marketplace", "tenant-b");

    const postSpy = vi.spyOn(axios, "post").mockImplementation((async (_url: string, body: unknown) => {
      const b = body as { guestInfo?: unknown };
      if (!b.guestInfo) {
        return { data: { holdId: 7003, holdExpiresAt: FUTURE(), prepToken: "prep-7003", finalAmount: 4350 } };
      }
      return { data: { keyId: "rzp_test_x", orderId: "order_z", bookingId: 7003, bookingToken: "tok", amount: 4350 } };
    }) as never);

    render(
      <MemoryRouter initialEntries={["/book/tenant-b/penthouse/details"]}>
        <BookingProvider>
          <GuestDetailsPage />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    fillAndSubmit();
    await settle();
    await settle();

    const orderCall = postSpy.mock.calls.find(([, b]) => Boolean((b as { guestInfo?: unknown })?.guestInfo));
    expect(orderCall).toBeTruthy();
    const payload = orderCall![1] as {
      bookingSource?: string;
      channel?: string;
      bookingDraft?: { bookingSource?: string; channel?: string };
    };
    expect(payload.bookingSource).toBe("marketplace");
    expect(payload.bookingDraft?.bookingSource).toBe("marketplace");
    expect(payload.bookingDraft?.channel).toBe("marketplace");
  });
});
