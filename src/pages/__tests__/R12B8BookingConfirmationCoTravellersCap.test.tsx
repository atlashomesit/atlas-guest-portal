import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BookingConfirmationPage from "../BookingConfirmationPage";
import { settle } from "../../test/settle";
import { _setTenantContextForTests } from "../../tenant/tenantContext";
import { _resetTenantResolutionForTests } from "../../tenant/tenantResolver";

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

const baseSummary = {
  bookingId: 980101,
  listingId: 88,
  guestId: 4001,
  guestName: "Ananya Rao",
  propertyName: "Coastal Hostel & Suites",
  listingName: "Solo Pod",
  hostBrandName: "Coastal Hostel",
  checkinDate: "2027-01-10",
  checkoutDate: "2027-01-12",
  nights: 2,
  status: "Confirmed",
  propertyAddress: "Anjuna, Goa",
  propertyPhone: "+919876543210",
  checkinInstructions: "Show ID at the desk.",
  currency: "INR",
  totalAmount: 4000,
  wifiVisible: false,
  preArrivalBriefingVisible: true,
};

function mockBookingApis(summaryOverrides: Record<string, unknown> = {}) {
  vi.mocked(global.fetch).mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/api/guest/bookings/980101/summary")) {
      return jsonResponse({ ...baseSummary, ...summaryOverrides });
    }
    if (url.includes("/api/public/bookings/980101/modification-requests")) return jsonResponse([]);
    if (url.includes("/listings/88/add-ons")) return jsonResponse([]);
    if (url.includes("/bookings/980101/payment-status")) return jsonResponse({ status: "Paid" });
    return jsonResponse({});
  });
}

function renderBookingPage() {
  return render(
    <MemoryRouter initialEntries={["/booking/980101?t=tok-r12-b8"]}>
      <Routes>
        <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("R12-B8 Row 8: BookingConfirmationPage wires API maxGuests and maxAllowedCoTravellers to CoTravellersCard", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.sessionStorage.setItem("booking_980101_payment_status", "success");
    _resetTenantResolutionForTests();
    _setTenantContextForTests(null);
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    window.sessionStorage.clear();
    _resetTenantResolutionForTests();
    _setTenantContextForTests(null);
    vi.restoreAllMocks();
  });

  it("renders 0/0 co-travellers cap on a MaxGuests=1 single room (never falling back to hardcoded 3)", async () => {
    mockBookingApis({
      listingName: "Solo Pod",
      maxGuests: 1,
      maxAllowedCoTravellers: 0,
      coTravellers: [],
    });

    renderBookingPage();
    await settle();

    const card = screen.getByTestId("co-travellers-card");
    expect(within(card).getByText("0/0")).toBeTruthy();
  });

  it("renders 0/5 co-travellers cap on a 6-bed dorm / 6-guest villa from API maxGuests & maxAllowedCoTravellers", async () => {
    mockBookingApis({
      listingName: "6-Bed Mixed Dorm",
      isDormBooking: true,
      maxGuests: 6,
      maxAllowedCoTravellers: 5,
      coTravellers: [],
    });

    renderBookingPage();
    await settle();

    const card = screen.getByTestId("co-travellers-card");
    expect(within(card).getByText("0/5")).toBeTruthy();
  });

  it("derives maxGuests - 1 cleanly when maxAllowedCoTravellers is absent from payload", async () => {
    mockBookingApis({
      listingName: "Garden Villa",
      maxGuests: 6,
      maxAllowedCoTravellers: null,
      coTravellers: [],
    });

    renderBookingPage();
    await settle();

    const card = screen.getByTestId("co-travellers-card");
    expect(within(card).getByText("0/5")).toBeTruthy();
  });
});
