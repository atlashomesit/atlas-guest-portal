/**
 * @vitest-environment jsdom
 *
 * NEW-GCP-118-FE (Row 15): BookingConfirmationPage passes ?checkIn&checkOut to /listings/{id}/add-ons,
 * PreArrivalExtrasCard caps the + stepper at remaining stock, shows "Only N left for your dates" /
 * "Sold out for your dates", and handles 409 ADD_ON_NOT_ENOUGH cleanly.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, test, vi } from "vitest";
import BookingConfirmationPage from "./BookingConfirmationPage";
import { PreArrivalExtrasCard } from "../components/booking/PreArrivalExtrasCard";
import { settle } from "../test/settle";

vi.mock("../lib/events", () => ({ track: vi.fn() }));
vi.mock("../components/SEO", () => ({ default: () => null }));
vi.mock("../components/WeatherWidget", () => ({ default: () => null }));
vi.mock("../config/contact", () => ({
  getContactEmail: () => "",
  getContactPhone: () => "+919999999999",
  hasHostContact: () => true,
}));

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

const baseSummary = {
  bookingId: 303,
  listingId: 88,
  guestId: 3001,
  guestName: "Meera Nair",
  propertyName: "Hilltop Retreat",
  listingName: "Cedar Cottage",
  checkinDate: "Mon, 10 Jun 2030",
  checkoutDate: "Wed, 12 Jun 2030",
  checkinDateIso: "2030-06-10",
  checkoutDateIso: "2030-06-12",
  nights: 2,
  guestsPlanned: 2,
  status: "Confirmed",
  propertyAddress: "Madikeri",
  propertyPhone: "+919999999999",
  checkinInstructions: "Front desk",
  currency: "INR",
  totalAmount: 9500,
  wifiVisible: false,
};

describe("NEW-GCP-118-FE post-payment extra bed / add-on date-scoped stock & stepper cap", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  test("passes ?checkIn&checkOut when fetching listing add-ons on BookingConfirmationPage and caps stepper at remaining stock", async () => {
    const requestedUrls: string[] = [];
    const postBodies: Array<Record<string, unknown>> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes("/api/guest/bookings/303/summary")) return jsonResponse(baseSummary);
      if (url.includes("/bookings/303/payment-status")) return jsonResponse({ status: "Paid" });
      if (url.includes("/modification-requests")) return jsonResponse([]);
      if (url.includes("/listings/88/add-ons")) {
        return jsonResponse([
          { addOnServiceId: 501, name: "Extra Bed", price: 800, priceType: "per_booking", maxQuantity: 2 },
          { addOnServiceId: 502, name: "Extra Mattress", price: 500, priceType: "per_booking", maxQuantity: 0 },
        ]);
      }
      if (url.includes("/api/public/bookings/303/add-ons") && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        postBodies.push(body);
        return jsonResponse({ id: 9001, unitPrice: 800, totalPrice: 1600, paymentUrl: "/pay/extra-1600" });
      }
      return jsonResponse({});
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter initialEntries={["/booking/303?t=tok-303"]}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    // Verify date-scoped query params on GET /listings/88/add-ons
    expect(
      requestedUrls.some((u) => u.includes("/listings/88/add-ons?checkIn=2030-06-10&checkOut=2030-06-12")),
    ).toBe(true);

    // Extra Bed shows "Only 2 left for your dates" and caps + stepper at 2
    expect(screen.getByTestId("extra-stock-501")).toHaveTextContent(/Only 2 left for your dates/i);
    const incBtn = screen.getByTestId("extra-qty-inc-501");
    expect(screen.getByTestId("extra-qty-val-501")).toHaveTextContent("1");
    expect(incBtn).not.toBeDisabled();

    fireEvent.click(incBtn);
    expect(screen.getByTestId("extra-qty-val-501")).toHaveTextContent("2");
    expect(incBtn).toBeDisabled();

    // Extra Mattress shows "Sold out for your dates" and disables add button
    expect(screen.getByTestId("extra-stock-502")).toHaveTextContent(/Sold out for your dates/i);
    expect(screen.getByTestId("extra-buy-502")).toBeDisabled();

    // Purchasing quantity 2 sends quantity: 2 and total 1600
    expect(screen.getByTestId("extra-buy-501").textContent).toContain("1600");
    fireEvent.click(screen.getByTestId("extra-buy-501"));
    fireEvent.click(screen.getByTestId("extra-confirm-yes-501"));
    await settle();

    expect(postBodies).toHaveLength(1);
    expect(postBodies[0].quantity).toBe(2);
    expect(postBodies[0].idempotencyKey).toBe("prearrival-303-501-q2");
  });

  test("handles 409 ADD_ON_NOT_ENOUGH cleanly without faking success", async () => {
    const onStockConflict = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        json: async () => ({
          code: "ADD_ON_NOT_ENOUGH",
          error: "ADD_ON_NOT_ENOUGH",
          message: "Only 1 Extra Bed left for your stay dates.",
        }),
      }),
    );

    render(
      <PreArrivalExtrasCard
        bookingId={303}
        token="tok-303"
        currency="INR"
        nights={2}
        addOns={[
          { addOnServiceId: 501, name: "Extra Bed", price: 800, priceType: "per_booking", availableForDates: 2 },
        ]}
        onStockConflict={onStockConflict}
      />,
    );

    fireEvent.click(screen.getByTestId("extra-qty-inc-501"));
    fireEvent.click(screen.getByTestId("extra-buy-501"));
    fireEvent.click(screen.getByTestId("extra-confirm-yes-501"));
    await settle();

    expect(screen.queryByTestId("extras-added-total")).toBeNull();
    expect(screen.getByTestId("extras-error")).toHaveTextContent(/Only 1 Extra Bed left for your stay dates/i);
    expect(onStockConflict).toHaveBeenCalledTimes(1);
  });

  test("falls back to localized ADD_ON_NOT_ENOUGH copy when 409 body carries only code", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        json: async () => ({ code: "ADD_ON_NOT_ENOUGH" }),
      }),
    );

    render(
      <PreArrivalExtrasCard
        bookingId={304}
        token="tok-304"
        currency="INR"
        addOns={[{ addOnServiceId: 505, name: "Extra Bed", price: 800, maxQuantity: 1 }]}
      />,
    );

    fireEvent.click(screen.getByTestId("extra-buy-505"));
    fireEvent.click(screen.getByTestId("extra-confirm-yes-505"));
    await settle();

    expect(screen.getByTestId("extras-error")).toHaveTextContent(/Not enough left for your stay dates/i);
  });
});
