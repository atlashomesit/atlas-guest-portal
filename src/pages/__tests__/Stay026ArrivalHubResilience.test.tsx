/** @vitest-environment jsdom */

/**
 * STAY-026: Arrival Hub resilience & poll-storm prevention:
 * 1. Confirmed/CheckedIn/CheckedOut/Cancelled partial-paid stays stop /payment-status polling after at most 1 call.
 * 2. PaymentPending stays continue polling every 2s until Paid/Failed.
 * 3. Secondary /qr-token and /payment-status wait until /summary settles so Arrival Hub renders first.
 * 4. Concurrent/retry resolveFromDomain calls deduplicate to a single GET /tenants/from-domain, and
 *    TenantLookupRetryScreen prevents double-clicks from firing duplicate retries.
 */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BookingConfirmationPage from "../BookingConfirmationPage";
import TenantLookupRetryScreen from "../../components/TenantLookupRetryScreen";
import { _resetTenantContextForTests, resolveFromDomain } from "../../tenant/tenantContext";
import { _resetTenantResolutionForTests } from "../../tenant/tenantResolver";
import { settle } from "../../test/settle";

vi.mock("../../lib/events", () => ({ track: vi.fn() }));
vi.mock("../../components/SEO", () => ({ default: () => null }));
vi.mock("../../components/WeatherWidget", () => ({ default: () => null }));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const CONFIRMED_PARTIAL_SUMMARY = {
  bookingId: 305395,
  bookingRef: "BK-305395",
  listingId: 4633,
  guestId: 801,
  guestName: "Ananya Rao",
  propertyName: "QA Fixture Beach Villa",
  listingName: "Sea View Suite",
  hostBrandName: "QA Fixture Beach Villa",
  checkinDate: "2027-06-10",
  checkoutDate: "2027-06-12",
  nights: 2,
  status: "Confirmed",
  propertyAddress: "Goa",
  propertyPhone: "+919876543210",
  checkinInstructions: "",
  currency: "INR",
  totalAmount: 90000,
  balanceDue: 45000,
  wifiVisible: false,
};

function renderBookingPage(path = "/booking/305395?t=tok-partial") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("STAY-026: stop /payment-status poll storm & deduplicate resolveFromDomain", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    _resetTenantContextForTests();
    _resetTenantResolutionForTests();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    _resetTenantContextForTests();
    _resetTenantResolutionForTests();
  });

  it("calls /payment-status at most ONCE (zero 2s repeat polls) when bookingStatus is Confirmed even if payment status is Pending", async () => {
    vi.useFakeTimers();
    let paymentStatusCalls = 0;
    const callOrder: string[] = [];

    vi.mocked(global.fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/guest/bookings/305395/summary")) {
        callOrder.push("summary");
        return json(CONFIRMED_PARTIAL_SUMMARY);
      }
      if (url.includes("/bookings/305395/payment-status")) {
        callOrder.push("payment-status");
        paymentStatusCalls += 1;
        return json({ status: "Pending", bookingStatus: "Confirmed" });
      }
      if (url.includes("/qr-token")) {
        callOrder.push("qr-token");
        return json({ qrToken: "rot-tok" });
      }
      return json([]);
    });

    renderBookingPage();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });

    expect(screen.getByTestId("booking-confirmation-page")).toBeInTheDocument();
    expect(paymentStatusCalls).toBe(1);
    expect(callOrder[0]).toBe("summary");
    expect(screen.queryByTestId("payment-polling-status")).not.toBeInTheDocument();
  });

  it("continues polling every 2s for a genuine PaymentPending booking until Paid", async () => {
    vi.useFakeTimers();
    let paymentStatusCalls = 0;

    vi.mocked(global.fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/guest/bookings/305395/summary")) {
        return json({ ...CONFIRMED_PARTIAL_SUMMARY, status: "PaymentPending" });
      }
      if (url.includes("/bookings/305395/payment-status")) {
        paymentStatusCalls += 1;
        if (paymentStatusCalls >= 3) {
          return json({ status: "Paid", bookingStatus: "Confirmed" });
        }
        return json({ status: "Pending", bookingStatus: "PaymentPending" });
      }
      return json([]);
    });

    renderBookingPage();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6_000);
    });

    expect(paymentStatusCalls).toBe(3);
    expect(screen.queryByTestId("payment-polling-status")).not.toBeInTheDocument();
  });

  it("deduplicates concurrent resolveFromDomain calls and blocks duplicate Retry clicks on TenantLookupRetryScreen", async () => {
    let resolveFetch!: (res: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const p1 = resolveFromDomain("https://qaapi.atlaspms.in", "qa.atlashomestays.com");
    const p2 = resolveFromDomain("https://qaapi.atlaspms.in/", "QA.AtlasHomestays.com");

    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveFetch(
      json({
        tenantSlug: "atlas",
        brandName: "Atlas Homes",
        isMarketplaceRoot: false,
      }),
    );
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1?.slug).toBe("atlas");
    expect(r2?.slug).toBe("atlas");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const onRetry = vi.fn();
    render(<TenantLookupRetryScreen onRetry={onRetry} />);
    const btn = screen.getByTestId("tenant-lookup-retry-button");
    fireEvent.click(btn);
    fireEvent.click(btn);
    await settle();
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(btn).toBeDisabled();
  });
});
