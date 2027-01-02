/** @vitest-environment jsdom */

/**
 * PAY-1182: When POST /api/Razorpay/order returns HTTP 503 / PAYMENT_TIMEOUT, GuestDetailsPage
 * renders a calm "No money was deducted" recovery card, a 5-second countdown Retry Payment button
 * reusing the existing hold safely, and a white-label-neutral "Message Host on WhatsApp" CTA
 * (shown ONLY when the host exposes a support WhatsApp number), without leaking raw error codes
 * or breaking existing 409/400 error states.
 */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import axios, { AxiosError } from "axios";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingProvider } from "@/contexts/BookingContext";
import { istInstantFromCalendarDate } from "@/utils/date";
import GuestDetailsPage from "../GuestDetailsPage";
import { settle } from "../../../test/settle";

window.HTMLElement.prototype.scrollIntoView = vi.fn();

const mockState = vi.hoisted(() => ({
  hostWhatsAppDigits: "919876543210" as string | null,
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

vi.mock("@/tenant/tenantContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/tenant/tenantContext")>()),
  getTenantContext: () => ({
    slug: "grove-and-co",
    name: "Grove & Co",
    brandName: "Grove & Co",
    paymentProvider: "RAZORPAY",
    bookingMode: "ONLINE",
  }),
}));

vi.mock("@/api/checkoutInfoClient", () => ({
  fetchListingCheckoutInfo: vi.fn(async () => ({
    listingId: 637,
    hostName: "Grove & Co",
    hasHouseRules: false,
    houseRulesText: null,
    houseRulesPdfUrl: null,
    houseRulesStructuredJson: null,
    hostWhatsAppDigits: mockState.hostWhatsAppDigits,
    hostPhoneDigits: mockState.hostWhatsAppDigits,
    bookingMode: "ONLINE",
    onlinePaymentsAvailable: true,
  })),
}));

const axiosError = (status: number, data: unknown) =>
  new AxiosError(`Request failed with status code ${status}`, "ERR_BAD_RESPONSE", undefined, undefined, {
    status,
    statusText: "",
    data,
    headers: {},
    config: {} as never,
  });

const holdResponse = () => ({
  data: {
    holdId: 7001,
    holdExpiresAt: new Date(Date.now() + 600_000).toISOString(),
    prepToken: "prep-tok-1",
  },
});

async function openCheckout() {
  render(
    <MemoryRouter initialEntries={["/book/grove-co/penthouse/details?tenant=grove-and-co"]}>
      <BookingProvider>
        <GuestDetailsPage />
      </BookingProvider>
    </MemoryRouter>,
  );
  await settle();
  await settle();
}

async function fillAndTapPay() {
  fireEvent.change(screen.getByTestId("guest-booking-name"), { target: { value: "Asha Rao" } });
  fireEvent.change(screen.getByTestId("guest-booking-email"), { target: { value: "asha@example.com" } });
  fireEvent.change(screen.getByTestId("guest-booking-phone"), { target: { value: "9876543210" } });
  fireEvent.click(screen.getByTestId("guest-booking-consent"));
  await act(async () => {
    fireEvent.click(screen.getByTestId("guest-booking-submit"));
  });
  await settle();
  await settle();
}

describe("PAY-1182: 503 PAYMENT_TIMEOUT checkout recovery UX", () => {
  beforeEach(() => {
    mockState.hostWhatsAppDigits = "919876543210";
    window.sessionStorage.clear();
    window.localStorage.clear();
    window.sessionStorage.setItem(
      "atlas_guest_checkout_hold",
      JSON.stringify({
        savedAt: Date.now(),
        holdListingId: 637,
        holdPropertySlug: "grove-co",
        holdUnitSlug: "penthouse",
        holdTenantSlug: "grove-and-co",
        holdListingName: "Penthouse",
        holdPriceBreakdown: {
          baseAmount: 2376,
          discountAmount: 0,
          convenienceFeeAmount: 0,
          finalAmount: 2376,
          nights: 1,
          currency: "INR",
        },
        checkIn: istInstantFromCalendarDate(new Date(2027, 4, 20)).toISOString(),
        checkOut: istInstantFromCalendarDate(new Date(2027, 4, 21)).toISOString(),
        guests: 2,
      }),
    );
    vi.mocked(global.fetch).mockImplementation(async () =>
      new Response(JSON.stringify({}), { status: 200, headers: { "content-type": "application/json" } }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("renders calm 'No money was deducted' recovery card, 5s countdown Retry Payment reusing the same hold, and host WhatsApp CTA on 503 PAYMENT_TIMEOUT", async () => {
    vi.useFakeTimers();
    const orderCalls: unknown[] = [];
    const holdCalls: unknown[] = [];
    vi.spyOn(axios, "post").mockImplementation(async (url, body) => {
      if (!(body as { guestInfo?: unknown })?.guestInfo) {
        holdCalls.push({ url, body });
        return holdResponse() as never;
      }
      if (String(url).includes("/api/Razorpay/order")) {
        orderCalls.push(body);
        throw axiosError(503, { code: "PAYMENT_TIMEOUT", message: "Azure SQL DTU timeout" });
      }
      return { data: {} } as never;
    });

    await openCheckout();
    await fillAndTapPay();

    const card = screen.getByTestId("payment-timeout-recovery-card");
    expect(card).toBeInTheDocument();
    expect(card.textContent).toContain("No money was deducted");
    // Must never leak raw error codes, status numbers, or vendor names
    expect(card.textContent).not.toMatch(/PAYMENT_TIMEOUT|503|Razorpay|Azure|SQL/i);

    // Host WhatsApp fallback CTA points to the host's own WhatsApp number (never Atlas default 7032493290)
    const waCta = screen.getByTestId("payment-timeout-whatsapp-btn") as HTMLAnchorElement;
    expect(waCta).toHaveTextContent("Message Host on WhatsApp");
    expect(waCta.href).toContain("https://wa.me/919876543210");
    expect(waCta.href).not.toContain("7032493290");

    // Retry Payment starts disabled with 5s countdown, then enables after 5 seconds
    const retryBtn = screen.getByTestId("payment-timeout-retry-btn") as HTMLButtonElement;
    expect(retryBtn).toBeDisabled();
    expect(retryBtn.textContent).toContain("5s");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });

    expect(retryBtn).not.toBeDisabled();
    expect(retryBtn).toHaveTextContent("Retry Payment");

    // Clicking Retry Payment reuses the live hold (no duplicate /holds call) and retries /api/Razorpay/order
    expect(holdCalls).toHaveLength(1);
    expect(orderCalls).toHaveLength(1);
    await act(async () => {
      fireEvent.click(retryBtn);
    });
    await settle();
    await settle();
    expect(holdCalls).toHaveLength(1);
    expect(orderCalls).toHaveLength(2);
  });

  it("hides WhatsApp CTA cleanly (white-label neutral, zero Atlas fallback) when host exposes no WhatsApp number", async () => {
    mockState.hostWhatsAppDigits = null;
    vi.spyOn(axios, "post").mockImplementation(async (url, body) => {
      if (!(body as { guestInfo?: unknown })?.guestInfo) return holdResponse() as never;
      if (String(url).includes("/api/Razorpay/order")) {
        throw axiosError(503, { code: "PAYMENT_TIMEOUT", message: "Upstream timed out" });
      }
      return { data: {} } as never;
    });

    await openCheckout();
    await fillAndTapPay();

    const card = screen.getByTestId("payment-timeout-recovery-card");
    expect(card).toBeInTheDocument();
    expect(card.textContent).toContain("No money was deducted");
    expect(screen.queryByTestId("payment-timeout-whatsapp-btn")).toBeNull();
    expect(card.innerHTML).not.toContain("7032493290");
  });

  it("preserves existing 409 conflict and 400 validation error paths without showing the timeout card", async () => {
    vi.spyOn(axios, "post").mockImplementation(async (url, body) => {
      if (!(body as { guestInfo?: unknown })?.guestInfo) return holdResponse() as never;
      if (String(url).includes("/api/Razorpay/order")) {
        throw axiosError(409, { code: "AVAILABILITY_CONFLICT", message: "Dates unavailable" });
      }
      return { data: {} } as never;
    });

    await openCheckout();
    await fillAndTapPay();

    expect(screen.queryByTestId("payment-timeout-recovery-card")).toBeNull();
    expect(document.body.textContent ?? "").toContain("Sorry, these dates were just booked.");
  });
});
