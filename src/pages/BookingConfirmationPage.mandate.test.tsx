import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import BookingConfirmationPage from "./BookingConfirmationPage";
import { settle } from "../test/settle";

vi.mock("../lib/events", () => ({ track: vi.fn() }));
vi.mock("../components/SEO", () => ({ default: () => null }));
vi.mock("../components/WeatherWidget", () => ({ default: () => null }));
vi.mock("../config/contact", () => ({
  getContactEmail: () => "",
  getContactPhone: () => "",
  hasHostContact: () => false,
}));

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

const baseSummary = {
  bookingId: 101,
  listingId: 777,
  guestId: 3001,
  guestName: "Test Guest",
  propertyName: "Atlas Stay",
  listingName: "Atlas Stay",
  checkinDate: "2027-05-12",
  checkoutDate: "2027-05-14",
  nights: 2,
  status: "Confirmed",
  propertyAddress: "Somewhere",
  propertyPhone: "+919999999999",
  checkinInstructions: "Front desk",
  currency: "INR",
  totalAmount: 5000,
  paymentPlan: "DepositNow",
  balanceDue: 3500,
  balanceDueAtUtc: "2027-05-05T00:00:00Z",
  wifiVisible: false,
};

describe("BookingConfirmationPage BKG-011 off-session mandate rollback", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  test("reverts mandateOptInAccepted to false when /guest-mandates/enroll returns non-ok", async () => {
    vi.mocked(global.fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/guest/bookings/101/summary")) return jsonResponse(baseSummary);
      if (url.includes("/api/public/guest-mandates/config")) return jsonResponse({ enabled: true });
      if (url.includes("/api/public/guest-mandates/enroll")) return jsonResponse({ message: "Unavailable" }, 500);
      if (url.includes("/bookings/101/payment-status")) return jsonResponse({ status: "Paid" });
      if (url.includes("/modification-requests") || url.includes("/add-ons")) return jsonResponse([]);
      return jsonResponse({});
    });

    render(
      <MemoryRouter initialEntries={["/booking/101?t=test-token"]}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    const checkbox = screen.getByRole("checkbox", { name: /mandate|authorize|rbi/i }) as HTMLInputElement;
    expect(checkbox.checked).toBe(false);

    fireEvent.click(checkbox);
    await settle();
    await settle();

    expect(checkbox.checked).toBe(false);
  });
});
