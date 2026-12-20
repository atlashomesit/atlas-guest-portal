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
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const olderCreatedAtUtc = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();

const olderSummaryBody = {
  bookingId: 101,
  bookingRef: "ATL-101",
  listingId: 777,
  guestId: 3001,
  guestName: "Riya Sharma",
  guestPhone: "+919876543210",
  createdAtUtc: olderCreatedAtUtc,
  propertyName: "Atlas Stay",
  listingName: "Garden Loft",
  checkinDate: "2026-12-20",
  checkoutDate: "2026-12-22",
  nights: 2,
  status: "CheckedIn",
  propertyAddress: "12 Lake View Road, Hyderabad",
  propertyPhone: "+919999999999",
  checkinInstructions: "Use keypad on main door",
  currency: "INR",
  totalAmount: 5000,
  wifiVisible: true,
  wifiName: "Atlas-Guest-5G",
  wifiPassword: "GuestNet2026",
  doorCodeVisible: true,
  doorCode: "7890",
  hasIdDocument: true,
  checkInTime: "14:00",
  checkOutTime: "11:00",
  mealPlanCode: "EP",
  cancellationPolicy: "Moderate",
};

describe("GUEST-172: BookingConfirmationPage DeviceTrustOtpPrompt & /device-trust/* flow", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.sessionStorage.setItem("booking_101_payment_status", "success");
    Object.defineProperty(window, "innerWidth", { value: 393, configurable: true });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  test("masks door code & Wi-Fi password on older stay link until OTP challenge + verify succeeds at 393px", async () => {
    const calledUrls: string[] = [];

    vi.mocked(global.fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes("/api/guest/bookings/101/summary")) {
        return jsonResponse(olderSummaryBody);
      }
      if (url.includes("/api/public/bookings/101/device-trust/evaluate")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as { deviceToken?: string | null };
        if (body.deviceToken === "dtok1") {
          return jsonResponse({
            requiresOtpStepUp: false,
            maskedTarget: null,
            doorCode: "7890",
            wifiPassword: "GuestNet2026",
            idVerificationSummary: "verified",
          });
        }
        return jsonResponse({
          requiresOtpStepUp: true,
          maskedTarget: "******3210",
          doorCode: null,
          wifiPassword: null,
          idVerificationSummary: null,
        });
      }
      if (url.includes("/api/public/bookings/101/device-trust/challenge")) {
        return jsonResponse({ sent: true, maskedTarget: "******3210" });
      }
      if (url.includes("/api/public/bookings/101/device-trust/verify")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as { otp?: string };
        if (body.otp === "654321") {
          return jsonResponse({ verified: true, trustedDeviceToken: "dtok1" });
        }
        return jsonResponse({ error: "Invalid OTP code." }, 401);
      }
      if (url.includes("/api/public/bookings/101/modification-requests")) return jsonResponse([]);
      if (url.includes("/listings/777/add-ons")) return jsonResponse([]);
      if (url.includes("/bookings/101/payment-status")) return jsonResponse({ status: "Paid" });
      return jsonResponse({});
    });

    render(
      <MemoryRouter initialEntries={["/booking/101?t=tok-abc"]}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await settle();

    // 1. Evaluate endpoint called and sensitive codes are masked
    expect(calledUrls.some((u) => u.includes("/api/public/bookings/101/device-trust/evaluate"))).toBe(true);
    expect(screen.getByTestId("device-trust-otp-prompt")).toBeInTheDocument();
    expect(screen.queryByTestId("door-code-value")).toBeNull();
    expect(screen.queryByText("7890")).toBeNull();
    expect(screen.queryByText("GuestNet2026")).toBeNull();
    expect(screen.getByTestId("wifi-password-masked")).toBeInTheDocument();

    // 2. Request OTP challenge
    fireEvent.click(screen.getByTestId("device-trust-send-otp-btn"));
    await settle();
    expect(calledUrls.some((u) => u.includes("/api/public/bookings/101/device-trust/challenge"))).toBe(true);
    expect(screen.getByTestId("device-trust-otp-status")).toHaveTextContent("******3210");

    // 3. Invalid OTP shows alert and keeps codes hidden
    fireEvent.change(screen.getByTestId("device-trust-otp-input"), { target: { value: "000000" } });
    fireEvent.click(screen.getByTestId("device-trust-verify-otp-btn"));
    await settle();
    expect(screen.getByTestId("device-trust-otp-error")).toHaveTextContent(/Invalid OTP code/i);
    expect(screen.queryByText("7890")).toBeNull();
    expect(screen.queryByText("GuestNet2026")).toBeNull();

    // 4. Valid OTP trusts device, stores token, dismisses prompt, and reveals access codes
    fireEvent.change(screen.getByTestId("device-trust-otp-input"), { target: { value: "654321" } });
    fireEvent.click(screen.getByTestId("device-trust-verify-otp-btn"));
    await settle();

    expect(window.localStorage.getItem("atlas_device_trust_v1_101")).toBe("dtok1");
    expect(screen.queryByTestId("device-trust-otp-prompt")).toBeNull();
    expect(screen.getByTestId("door-code-value")).toHaveTextContent("7890");
    expect(screen.getByText("GuestNet2026")).toBeInTheDocument();
  });
});
