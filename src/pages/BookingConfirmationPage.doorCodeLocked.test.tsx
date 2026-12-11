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

describe("HSL-102 door code held back by the hostel check-in gate", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  test("shows the reason instead of the code card when the gate holds the code", async () => {
    window.sessionStorage.setItem("booking_101_payment_status", "success");
    mockFetch({ doorCode: null, doorCodeLockedReason: "Complete pre-arrival check-in to unlock your bunk assignment and door code." });
    renderPage();
    await settle();

    expect(screen.getByTestId("door-code-locked").textContent).toContain("Complete pre-arrival check-in");
    expect(screen.queryByTestId("access-door-code-card")).toBeNull();
  });

  test("shows the code and no locked line when released", async () => {
    window.sessionStorage.setItem("booking_101_payment_status", "success");
    mockFetch({ doorCode: "4321", doorCodeLockedReason: null });
    renderPage();
    await settle();

    expect(screen.getByTestId("door-code-value").textContent).toBe("4321");
    expect(screen.queryByTestId("door-code-locked")).toBeNull();
  });
});
