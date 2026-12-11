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

describe("PAY-097 payment held until the host approves", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  test("says the host has not approved yet and offers no way to pay again", async () => {
    mockFetch({ status: "PaymentPending", hostApprovalDeadlineUtc: "2026-12-14T10:00:00" });
    renderPage();
    await settle();

    expect(screen.getByTestId("awaiting-host-approval").textContent).toContain("has not been taken");
    expect(screen.getByText("Awaiting approval")).toBeTruthy();
    expect(screen.queryByTestId("payment-polling-status")).toBeNull();
  });

  test("shows nothing extra for an ordinary booking", async () => {
    mockFetch({});
    renderPage();
    await settle();

    expect(screen.queryByTestId("awaiting-host-approval")).toBeNull();
  });
});
