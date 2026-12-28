import { cleanup, render, screen } from "@testing-library/react";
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

const summaryBody = {
  bookingId: 101,
  bookingRef: "BK-101",
  listingId: 777,
  guestId: 3001,
  guestName: "Test Guest",
  propertyName: "Hilltop Pool Villa",
  listingName: "Hilltop Pool Villa",
  checkinDate: "2099-05-12",
  checkoutDate: "2099-05-14",
  checkinDateIso: "2099-05-12",
  checkoutDateIso: "2099-05-14",
  nights: 2,
  status: "Confirmed",
  propertyAddress: "12 Lake View Road, Lonavala",
  propertyPhone: "+919999999999",
  checkinInstructions: "Collect keys at the wooden gate.",
  currency: "INR",
  totalAmount: 5000,
  wifiVisible: true,
  wifiName: "Hilltop_Villa_5G",
  wifiPassword: "secret-wifi-password",
  doorCodeVisible: true,
  doorCode: "849201",
  checkInTime: "14:00",
  checkOutTime: "11:00",
  mealPlanCode: "EP",
  cancellationPolicy: "Moderate",
  houseRulesText: "No loud music after 10 PM.",
  securityDepositAmount: 10000,
  securityDepositCollectionMethod: "AtProperty",
  securityDepositNotice: "₹10,000 refundable deposit collected at check-in.",
};

describe("BookingConfirmationPage GUEST-054 / STAY-012-FE offline arrival cache", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.sessionStorage.setItem("booking_101_payment_status", "success");
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  test("persists ONLY token-scoped arrival snapshot (no unscoped legacy key) and renders offline copy with banner when offline", async () => {
    vi.mocked(global.fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/guest/bookings/101/summary")) return jsonResponse(summaryBody);
      if (url.includes("/api/public/bookings/101/modification-requests")) return jsonResponse([]);
      if (url.includes("/listings/777/add-ons")) return jsonResponse([]);
      if (url.includes("/bookings/101/payment-status")) return jsonResponse({ status: "Paid" });
      return jsonResponse({});
    });

    const firstRender = render(
      <MemoryRouter initialEntries={["/booking/101?t=tok-abc12345"]}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.getAllByText(/Hilltop Pool Villa/i).length).toBeGreaterThan(0);
    expect(window.localStorage.getItem("atlas_stay_arrival_cache_101_tok-abc1")).toBeTruthy();
    // STAY-012-FE: unscoped legacyCacheKey must NEVER be written
    expect(window.localStorage.getItem("atlas_stay_arrival_cache_101")).toBeNull();

    firstRender.unmount();
    cleanup();

    // Simulate offline network rejection on second mount
    vi.mocked(global.fetch).mockImplementation(async () => {
      throw new TypeError("Failed to fetch");
    });

    render(
      <MemoryRouter initialEntries={["/booking/101?t=tok-abc12345"]}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.queryByText(/Booking not found/i)).toBeNull();
    const banner = screen.getByTestId("confirmation-offline-cache-banner");
    expect(banner).toHaveTextContent(/Offline copy — showing your last saved stay details/i);
    expect(screen.getAllByText(/12 Lake View Road, Lonavala/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Hilltop_Villa_5G/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Collect keys at the wooden gate/i).length).toBeGreaterThan(0);
    const offlineRulesCard = screen.getByTestId("booking-house-rules-card");
    expect(offlineRulesCard).toHaveTextContent("No loud music after 10 PM.");
    expect(offlineRulesCard).toHaveTextContent("₹10,000");
    expect(offlineRulesCard).toHaveTextContent("₹10,000 refundable deposit collected at check-in.");
  });

  test.each([401, 403, 404])(
    "STAY-012-FE: purges cached arrival snapshot on explicit HTTP %i so a later offline load cannot resurface secrets",
    async (httpStatus) => {
      window.localStorage.setItem(
        "atlas_stay_arrival_cache_101_tok-abc1",
        JSON.stringify({ ...summaryBody, savedAtUtc: new Date().toISOString() }),
      );
      window.localStorage.setItem(
        "atlas_stay_arrival_cache_101",
        JSON.stringify({ ...summaryBody, savedAtUtc: new Date().toISOString() }),
      );

      vi.mocked(global.fetch).mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes("/api/guest/bookings/101/summary")) {
          return jsonResponse({ code: "ERROR", message: "Access denied or missing" }, httpStatus);
        }
        return jsonResponse({});
      });

      const first = render(
        <MemoryRouter initialEntries={["/booking/101?t=tok-abc12345"]}>
          <Routes>
            <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
          </Routes>
        </MemoryRouter>,
      );
      await settle();

      expect(screen.queryByTestId("confirmation-offline-cache-banner")).toBeNull();
      expect(window.localStorage.getItem("atlas_stay_arrival_cache_101_tok-abc1")).toBeNull();
      expect(window.localStorage.getItem("atlas_stay_arrival_cache_101")).toBeNull();
      first.unmount();
      cleanup();

      // Subsequent offline load must NOT show previously cached secrets
      vi.mocked(global.fetch).mockImplementation(async () => {
        throw new TypeError("Failed to fetch");
      });

      render(
        <MemoryRouter initialEntries={["/booking/101?t=tok-abc12345"]}>
          <Routes>
            <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
          </Routes>
        </MemoryRouter>,
      );
      await settle();

      expect(screen.queryByTestId("confirmation-offline-cache-banner")).toBeNull();
      expect(document.body.textContent).not.toContain("secret-wifi-password");
      expect(document.body.textContent).not.toContain("849201");
    },
  );

  test.each(["Cancelled", "CheckedOut"])(
    "STAY-012-FE: purges localStorage cache when fetched booking status is %s",
    async (inactiveStatus) => {
      window.localStorage.setItem(
        "atlas_stay_arrival_cache_101_tok-abc1",
        JSON.stringify({ ...summaryBody, savedAtUtc: new Date().toISOString() }),
      );
      window.localStorage.setItem(
        "atlas_stay_arrival_cache_101",
        JSON.stringify({ ...summaryBody, savedAtUtc: new Date().toISOString() }),
      );

      vi.mocked(global.fetch).mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes("/api/guest/bookings/101/summary")) {
          return jsonResponse({ ...summaryBody, status: inactiveStatus, wifiVisible: false, wifiPassword: null, doorCode: null });
        }
        if (url.includes("/modification-requests")) return jsonResponse([]);
        if (url.includes("/add-ons")) return jsonResponse([]);
        if (url.includes("/payment-status")) return jsonResponse({ status: "Paid" });
        return jsonResponse({});
      });

      render(
        <MemoryRouter initialEntries={["/booking/101?t=tok-abc12345"]}>
          <Routes>
            <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
          </Routes>
        </MemoryRouter>,
      );
      await settle();

      expect(window.localStorage.getItem("atlas_stay_arrival_cache_101_tok-abc1")).toBeNull();
      expect(window.localStorage.getItem("atlas_stay_arrival_cache_101")).toBeNull();
    },
  );

  test("STAY-012-FE: scrubs wifiPassword and doorCode on offline cache read when checkoutDateIso has passed", async () => {
    window.localStorage.setItem(
      "atlas_stay_arrival_cache_101_tok-abc1",
      JSON.stringify({
        ...summaryBody,
        checkinDate: "2026-05-12",
        checkoutDate: "2026-05-14",
        checkinDateIso: "2026-05-12",
        checkoutDateIso: "2026-05-14",
        savedAtUtc: new Date().toISOString(),
      }),
    );

    vi.mocked(global.fetch).mockImplementation(async () => {
      throw new TypeError("Failed to fetch");
    });

    render(
      <MemoryRouter initialEntries={["/booking/101?t=tok-abc12345"]}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.getByTestId("confirmation-offline-cache-banner")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("secret-wifi-password");
    expect(document.body.textContent).not.toContain("849201");
  });

  test("STAY-012-FE: scrubs wifiPassword and doorCode on offline cache read when cached booking is Cancelled or CheckedOut", async () => {
    for (const status of ["Cancelled", "CheckedOut"]) {
      window.localStorage.setItem(
        "atlas_stay_arrival_cache_101_tok-abc1",
        JSON.stringify({
          ...summaryBody,
          status,
          savedAtUtc: new Date().toISOString(),
        }),
      );

      vi.mocked(global.fetch).mockImplementation(async () => {
        throw new TypeError("Failed to fetch");
      });

      render(
        <MemoryRouter initialEntries={["/booking/101?t=tok-abc12345"]}>
          <Routes>
            <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
          </Routes>
        </MemoryRouter>,
      );
      await settle();

      expect(document.body.textContent).not.toContain("secret-wifi-password");
      expect(document.body.textContent).not.toContain("849201");
      cleanup();
    }
  });
});
