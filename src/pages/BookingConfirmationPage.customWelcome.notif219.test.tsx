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
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const baseSummary = {
  bookingId: 219,
  bookingRef: "ATL-219",
  listingId: 777,
  guestId: 3001,
  guestName: "Sample Guest",
  propertyName: "Pine Ridge Residency",
  listingName: "Unit 201",
  checkinDate: "26 Dec 2026",
  checkoutDate: "28 Dec 2026",
  nights: 2,
  status: "Confirmed",
  propertyAddress: "42 Hill View Road",
  propertyPhone: "+919876500001",
  checkinInstructions: "Front desk check-in",
  currency: "INR",
  totalAmount: 4800,
  wifiVisible: false,
  checkInTime: "14:00",
  checkOutTime: "11:00",
  mealPlanCode: "EP",
  cancellationPolicy: "Moderate",
};

function mockFetch(overrides: Record<string, unknown>) {
  vi.mocked(global.fetch).mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/api/guest/bookings/219/summary")) return jsonResponse({ ...baseSummary, ...overrides });
    if (url.includes("/api/public/bookings/219/modification-requests")) return jsonResponse([]);
    if (url.includes("/listings/777/add-ons")) return jsonResponse([]);
    if (url.includes("/bookings/219/payment-status")) return jsonResponse({ status: "Paid" });
    return jsonResponse({});
  });
}

function renderPage() {
  render(
    <MemoryRouter initialEntries={["/booking/219?t=tok-notif219"]}>
      <Routes>
        <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("NOTIF-219 Important Stay Policies & Contacts card on guest booking page", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  test("renders the card with preserved line breaks when customWelcomePolicies is present", async () => {
    window.sessionStorage.setItem("booking_219_payment_status", "success");
    mockFetch({
      customWelcomePolicies: {
        enabled: true,
        title: "Important Stay Policies & Contacts",
        body: "Welcome Sample Guest to Unit 201!\n\nHouse Rules:\n- Quiet hours after 10 PM\n- Valid photo ID at check-in",
        includesWifi: false,
      },
    });

    renderPage();
    await settle();

    const card = screen.getByTestId("custom-welcome-policies-card");
    expect(card).toBeTruthy();
    expect(card.textContent).toContain("Important Stay Policies & Contacts");
    const body = screen.getByTestId("custom-welcome-policies-body");
    expect(body.textContent).toContain("Welcome Sample Guest to Unit 201!");
    expect(body.textContent).toContain("Quiet hours after 10 PM");
    expect(body.className).toContain("whitespace-pre-wrap");
  });

  test("hides the card when customWelcomePolicies is null or absent", async () => {
    window.sessionStorage.setItem("booking_219_payment_status", "success");
    mockFetch({ customWelcomePolicies: null });

    renderPage();
    await settle();

    expect(screen.queryByTestId("custom-welcome-policies-card")).toBeNull();
  });

  test("hides the card when the booking is cancelled", async () => {
    window.sessionStorage.setItem("booking_219_payment_status", "success");
    mockFetch({
      status: "Cancelled",
      customWelcomePolicies: {
        enabled: true,
        title: "Important Stay Policies & Contacts",
        body: "Should never render on cancelled booking",
        includesWifi: false,
      },
    });

    renderPage();
    await settle();

    expect(screen.queryByTestId("custom-welcome-policies-card")).toBeNull();
  });
});
