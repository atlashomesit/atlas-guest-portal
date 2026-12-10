import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, test, vi } from "vitest";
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

const summaryBody = {
  bookingId: 101,
  bookingRef: "ATL-101",
  listingId: 777,
  guestId: 3001,
  guestName: "Test Guest",
  propertyName: "Atlas Hostel",
  listingName: "Dorm",
  checkinDate: "2026-05-12",
  checkoutDate: "2026-05-14",
  nights: 2,
  status: "Confirmed",
  propertyAddress: "12 Lake View Road",
  propertyPhone: "+919999999999",
  checkinInstructions: "Front desk",
  currency: "INR",
  totalAmount: 5000,
  wifiVisible: false,
  checkInTime: "14:00",
  checkOutTime: "11:00",
  mealPlanCode: "EP",
  cancellationPolicy: "Moderate",
};

function mockFetch(overrides: Record<string, unknown>) {
  vi.mocked(global.fetch).mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/api/guest/bookings/101/summary")) return jsonResponse({ ...summaryBody, ...overrides });
    if (url.includes("/api/public/bookings/101/modification-requests")) return jsonResponse([]);
    if (url.includes("/listings/777/add-ons")) return jsonResponse([]);
    if (url.includes("/bookings/101/payment-status")) return jsonResponse({ status: "Paid" });
    return jsonResponse({});
  });
}

function renderPage() {
  render(
    <MemoryRouter initialEntries={["/booking/101?t=tok-abc"]}>
      <Routes>
        <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("GUEST-138 room readiness badge on the stay page", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  test.each([
    ["ready", "Your room is ready."],
    ["preparing", "We are getting your room ready."],
  ])("shows the %s badge", async (status, text) => {
    window.sessionStorage.setItem("booking_101_payment_status", "success");
    mockFetch({ roomReadinessStatus: status });
    renderPage();
    await settle();
    const badge = screen.getByTestId("room-readiness-badge");
    expect(badge.textContent).toBe(text);
    expect(badge.getAttribute("data-status")).toBe(status);
  });

  test("shows nothing when not applicable (not check-in day) or when the server omits it", async () => {
    window.sessionStorage.setItem("booking_101_payment_status", "success");
    mockFetch({ roomReadinessStatus: "not_applicable" });
    renderPage();
    await settle();
    expect(screen.queryByTestId("room-readiness-badge")).toBeNull();
  });
});
