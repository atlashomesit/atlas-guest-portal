import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import BookingConfirmationPage from "../BookingConfirmationPage";
import { SelfCheckoutCard, isDepartureDayInPropertyTimezone } from "../../components/booking/SelfCheckoutCard";
import { WalletStayPassCard, buildWalletPassFallbackPayload } from "../../components/booking/WalletStayPassCard";
import StayExtensionCard from "../../components/booking/StayExtensionCard";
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

describe("STAY-017-FE, STAY-018-FE, STAY-019-FE: Self-Checkout TZ, White-Label Wallet Pass, and Stay Extension", () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    window.sessionStorage.clear();
    delete (window as unknown as { Razorpay?: unknown }).Razorpay;
    vi.restoreAllMocks();
  });

  it("STAY-017-FE: evaluates departure day using propertyTimezoneId (NOT hardcoded IST) and posts completedChecklistItems", async () => {
    // 2026-11-27T02:00:00Z is ALREADY 2026-11-27 07:30 IST,
    // but in America/New_York (UTC-5) it is STILL 2026-11-26 21:00!
    const utcNow = new Date("2026-11-27T02:00:00Z");
    expect(isDepartureDayInPropertyTimezone("2026-11-27", "Asia/Kolkata", utcNow)).toBe(true);
    expect(isDepartureDayInPropertyTimezone("2026-11-27", "America/New_York", utcNow)).toBe(false);
    expect(isDepartureDayInPropertyTimezone("2026-11-26", "America/New_York", utcNow)).toBe(true);

    // Card must stay hidden on 2026-11-27 checkout when property is in America/New_York at 02:00Z (local 26th)
    const { rerender } = render(
      <SelfCheckoutCard
        bookingId={1701}
        token="tok-1701"
        status="CheckedIn"
        checkoutDateIso="2026-11-27"
        propertyTimezoneId="America/New_York"
        now={utcNow}
      />,
    );
    expect(screen.queryByTestId("self-checkout-card")).toBeNull();

    // Card appears when property local date matches checkoutDateIso ("2026-11-26")
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        bookingId: 1701,
        alreadyCheckedOut: false,
        guestReportedCheckoutAtUtc: "2026-11-27T02:01:00Z",
        balanceDue: 0,
        balanceSettled: true,
        balanceDueAtCheckout: false,
        hostAlerted: true,
        cleanerNotified: true,
      }),
    );

    rerender(
      <SelfCheckoutCard
        bookingId={1701}
        token="tok-1701"
        status="CheckedIn"
        checkoutDateIso="2026-11-26"
        propertyTimezoneId="America/New_York"
        guidebookCheckoutChecklistText={"- Return patio keys\n- Turn off AC"}
        now={utcNow}
      />,
    );
    expect(screen.getByTestId("self-checkout-card")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("self-checkout-item-0"));
    fireEvent.click(screen.getByTestId("self-checkout-confirm-btn"));
    await settle();

    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.completedChecklistItems).toEqual(["Return patio keys"]);
  });

  it("STAY-018-FE: WalletStayPassCard uses neutral stay_boarding_pass (never atlas_offline_stay_pass), downloads .pkpass or renders offline pass, and opens Google saveUrl", async () => {
    const fallback = buildWalletPassFallbackPayload({
      bookingCode: "BK-1801",
      hostBrandName: "Kochi Heritage Homes",
      propertyName: "Fort Kochi Villa",
      checkInDate: "2099-08-01",
      checkOutDate: "2099-08-03",
      guestName: "Meera",
      address: "Princess Street, Fort Kochi",
      propertyLatitude: 9.9658,
      propertyLongitude: 76.2421,
    });
    expect(fallback.type).toBe("stay_boarding_pass");
    expect(JSON.stringify(fallback)).not.toContain("atlas_offline_stay_pass");

    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/wallet/google")) {
        return jsonResponse({
          walletPassAvailable: true,
          platform: "google",
          saveUrl: "https://pay.google.com/gp/v/save/eyJhbGciOiJSUzI1NiJ9.test",
        });
      }
      if (url.includes("/wallet/apple")) {
        return jsonResponse({
          walletPassAvailable: false,
          platform: "apple",
          offlineBoardingPass: {
            type: "stay_boarding_pass",
            hostBrandName: "Kochi Heritage Homes",
            propertyName: "Fort Kochi Villa",
            bookingRef: "BK-1801",
            checkinDate: "2099-08-01",
            checkoutDate: "2099-08-03",
            address: "Princess Street, Fort Kochi",
            googleMapsUrl: "https://maps.google.com/?q=9.9658,76.2421",
            propertyLatitude: 9.9658,
            propertyLongitude: 76.2421,
            hostPhone: "+919876543210",
            doorCode: null,
          },
        });
      }
      return jsonResponse({});
    });

    render(
      <WalletStayPassCard
        bookingId={1801}
        token="tok-1801"
        bookingCode="BK-1801"
        hostBrandName="Kochi Heritage Homes"
        propertyName="Fort Kochi Villa"
        checkInDate="2099-08-01"
        checkOutDate="2099-08-03"
        guestName="Meera"
        address="Princess Street, Fort Kochi"
        propertyLatitude={9.9658}
        propertyLongitude={76.2421}
      />,
    );

    fireEvent.click(screen.getByTestId("save-google-wallet-link"));
    await settle();
    expect(openSpy).toHaveBeenCalledWith(
      "https://pay.google.com/gp/v/save/eyJhbGciOiJSUzI1NiJ9.test",
      "_blank",
      "noopener,noreferrer",
    );

    fireEvent.click(screen.getByTestId("save-apple-wallet-link"));
    await settle();
    const offlineCard = screen.getByTestId("offline-boarding-pass-card");
    expect(offlineCard).toHaveTextContent("Kochi Heritage Homes");
    expect(offlineCard).toHaveTextContent("Princess Street, Fort Kochi");
    expect(screen.getByTestId("offline-boarding-pass-maps-link")).toHaveAttribute(
      "href",
      "https://maps.google.com/?q=9.9658,76.2421",
    );

    // Binary application/vnd.apple.pkpass downloads a .pkpass blob directly
    const createUrlSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:pkpass-test");
    const revokeUrlSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(new Uint8Array([80, 75, 3, 4]), {
        status: 200,
        headers: { "content-type": "application/vnd.apple.pkpass" },
      }),
    );

    fireEvent.click(screen.getByTestId("save-apple-wallet-link"));
    await settle();
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeUrlSpy).toHaveBeenCalledWith("blob:pkpass-test");
  });

  it("STAY-018-FE: BookingConfirmationPage mounts WalletStayPassCard for active primary bookings", async () => {
    window.sessionStorage.setItem("booking_1802_payment_status", "success");
    vi.mocked(global.fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/guest/bookings/1802/summary")) {
        return jsonResponse({
          bookingId: 1802,
          bookingRef: "BK-1802",
          listingId: 80,
          guestId: 81,
          guestName: "Meera",
          propertyName: "Fort Kochi Villa",
          listingName: "Fort Kochi Villa",
          hostBrandName: "Kochi Heritage Homes",
          checkinDate: "2099-08-01",
          checkoutDate: "2099-08-03",
          checkinDateIso: "2099-08-01",
          checkoutDateIso: "2099-08-03",
          nights: 2,
          status: "Confirmed",
          propertyAddress: "Princess Street, Fort Kochi",
          propertyPhone: "+919876543210",
          checkinInstructions: "",
          currency: "INR",
          totalAmount: 10000,
          wifiVisible: false,
        });
      }
      if (url.includes("/modification-requests")) return jsonResponse([]);
      if (url.includes("/add-ons")) return jsonResponse([]);
      if (url.includes("/payment-status")) return jsonResponse({ status: "Paid" });
      return jsonResponse({});
    });

    render(
      <MemoryRouter initialEntries={["/booking/1802?t=tok-1802"]}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.getByTestId("wallet-stay-pass-card")).toBeInTheDocument();
  });

  it("STAY-019-FE: StayExtensionCard completes quote -> extend-order -> Razorpay -> extend-verify with totalAmount & checkoutDate, and auto-hides on 404/501", async () => {
    const onExtended = vi.fn();
    let capturedVerifyBody: Record<string, unknown> | null = null;

    class MockRazorpay {
      private opts: Record<string, unknown>;
      constructor(opts: Record<string, unknown>) {
        this.opts = opts;
      }
      open() {
        const handler = this.opts.handler as (resp: Record<string, string>) => Promise<void>;
        void handler({
          razorpay_order_id: String(this.opts.order_id),
          razorpay_payment_id: "pay_ext_99",
          razorpay_signature: "sig_ext_99",
        });
      }
    }
    (window as unknown as { Razorpay?: unknown }).Razorpay = MockRazorpay;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes("/extend-quote")) {
        return jsonResponse({
          available: true,
          unavailableReason: null,
          extraNights: 2,
          extraTotalAmount: 5000,
          extraTotalInr: 5000,
          currentCheckoutDate: "2099-08-03",
          requestedCheckoutDate: "2099-08-05",
        });
      }
      if (url.includes("/extend-order")) {
        return jsonResponse({
          orderId: "order_ext_19",
          razorpayOrderId: "order_ext_19",
          keyId: "rzp_test_19",
          razorpayKeyId: "rzp_test_19",
          amountPaise: 500000,
          extraTotalAmount: 5000,
          currency: "INR",
          extraNights: 2,
        });
      }
      if (url.includes("/extend-verify")) {
        capturedVerifyBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        return jsonResponse({
          extended: true,
          alreadyExtended: false,
          bookingId: 1901,
          previousCheckoutDate: "2099-08-03",
          checkoutDate: "2099-08-05",
          extraNights: 2,
          extraTotalAmount: 5000,
          totalAmount: 15000,
          amountReceived: 15000,
          paymentId: "pay_ext_99",
        });
      }
      return jsonResponse({});
    });

    render(
      <StayExtensionCard
        bookingId={1901}
        token="tok-1901"
        currentCheckoutDateIso="2099-08-03"
        currentCheckoutDisplay="3 Aug 2099"
        currency="INR"
        guestName="Meera"
        propertyName="Fort Kochi Villa"
        onExtended={onExtended}
      />,
    );

    fireEvent.click(screen.getByTestId("extend-stay-trigger"));
    fireEvent.change(screen.getByTestId("extend-stay-date-input"), { target: { value: "2099-08-05" } });
    await settle();

    fireEvent.click(screen.getByTestId("extend-stay-pay-btn"));
    await settle();
    await settle();

    expect(capturedVerifyBody).toMatchObject({
      razorpayOrderId: "order_ext_19",
      razorpayPaymentId: "pay_ext_99",
      razorpaySignature: "sig_ext_99",
      newCheckoutDate: "2099-08-05",
    });
    expect(onExtended).toHaveBeenCalledWith("2099-08-05", 15000);
    expect(screen.getByTestId("extend-stay-success")).toBeInTheDocument();

    // Auto-hide when server reports extension unavailable (501 / 404)
    cleanup();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse({ error: "NOT_SUPPORTED" }, 501));
    render(
      <StayExtensionCard
        bookingId={1902}
        token="tok-1902"
        currentCheckoutDateIso="2099-08-03"
        currentCheckoutDisplay="3 Aug 2099"
        currency="INR"
        guestName="Meera"
        propertyName="Fort Kochi Villa"
      />,
    );
    fireEvent.click(screen.getByTestId("extend-stay-trigger"));
    fireEvent.change(screen.getByTestId("extend-stay-date-input"), { target: { value: "2099-08-05" } });
    await settle();
    expect(screen.queryByTestId("extend-stay-card")).not.toBeInTheDocument();

    // Auto-hide cleanly on HTTP 503 PAYMENT_PROVIDER_NOT_CONFIGURED from /extend-order
    cleanup();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/extend-quote")) {
        return jsonResponse({
          available: true,
          unavailableReason: null,
          extraNights: 2,
          extraTotalAmount: 5000,
          extraTotalInr: 5000,
          currentCheckoutDate: "2099-08-03",
          requestedCheckoutDate: "2099-08-05",
        });
      }
      if (url.includes("/extend-order")) {
        return jsonResponse({ error: "PAYMENT_PROVIDER_NOT_CONFIGURED" }, 503);
      }
      return jsonResponse({});
    });
    const onUnavailable503 = vi.fn();
    render(
      <StayExtensionCard
        bookingId={1903}
        token="tok-1903"
        currentCheckoutDateIso="2099-08-03"
        currentCheckoutDisplay="3 Aug 2099"
        currency="INR"
        guestName="Meera"
        propertyName="Fort Kochi Villa"
        onUnavailable={onUnavailable503}
      />,
    );
    fireEvent.click(screen.getByTestId("extend-stay-trigger"));
    fireEvent.change(screen.getByTestId("extend-stay-date-input"), { target: { value: "2099-08-05" } });
    await settle();
    fireEvent.click(screen.getByTestId("extend-stay-pay-btn"));
    await settle();
    expect(onUnavailable503).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("extend-stay-card")).not.toBeInTheDocument();
  });
});
