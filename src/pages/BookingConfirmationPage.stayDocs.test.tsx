import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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

// Same fixture shape used by TASK-102114 — keep parity for downstream test audits.
const summaryBody = {
  bookingId: 102057,
  listingId: 777,
  guestId: 3001,
  guestName: "Anita Tester",
  propertyName: "Lakeview Villa",
  listingName: "Lakeview Villa",
  checkinDate: "2026-10-12",
  checkoutDate: "2026-10-15",
  nights: 3,
  status: "Confirmed",
  propertyAddress: "12 Lake View Road, Hyderabad",
  propertyPhone: "+919999999999",
  checkinInstructions: "Self check-in. Lockbox code shared on arrival day.",
  currency: "INR",
  totalAmount: 18499,
  wifiVisible: true,
  wifiName: "Lakeview Guest",
  wifiPassword: "Welcome2026",
  checkInTime: "14:00",
  checkOutTime: "11:00",
  guidebookCheckoutChecklistText: "Strip beds. Take out trash. Return keys.",
  guidebookTrashParkingText: "Bins behind the kitchen door. One parking spot on the right.",
  nearbyLandmarks: ["Lake Park — 5 min walk", "Cafe Lotus — 200 m"],
};

function renderPage(path = "/booking/102057?t=test-token") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

function mockSummaryFetch(overrides: Record<string, unknown> = {}) {
  vi.mocked(global.fetch).mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/api/guest/bookings/102057/summary")) return jsonResponse({ ...summaryBody, ...overrides });
    if (url.includes("/api/public/bookings/102057/modification-requests")) return jsonResponse([]);
    if (url.includes("/listings/777/add-ons")) return jsonResponse([]);
    if (url.includes("/bookings/102057/payment-status")) return jsonResponse({ status: "Paid" });
    return jsonResponse({});
  });
}

describe("BookingConfirmationPage unified Documents card, Stay Guide & House Rules", () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    window.localStorage.clear();
    vi.restoreAllMocks();
    Object.defineProperty(URL, "createObjectURL", {
      value: originalCreateObjectURL,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: originalRevokeObjectURL,
      configurable: true,
      writable: true,
    });
  });

  test("renders unified Documents card with real PDF links and NO duplicate Stay documents / Download Stay Receipt card", async () => {
    window.sessionStorage.setItem("booking_102057_payment_status", "success");
    mockSummaryFetch();
    renderPage();
    await settle();
    expect(screen.getByTestId("booking-confirmation-page")).toBeInTheDocument();
    expect(screen.getByTestId("booking-documents-card")).toBeInTheDocument();
    expect(screen.getByTestId("download-voucher-btn")).toBeInTheDocument();
    expect(screen.getByTestId("download-payment-receipt-btn")).toBeInTheDocument();
    expect(screen.getByTestId("download-stay-guide-btn")).toBeInTheDocument();
    // Duplicate Stay documents card and Download Stay Receipt button must NOT render
    expect(screen.queryByTestId("stay-documents-section")).not.toBeInTheDocument();
    expect(screen.queryByTestId("download-receipt-btn")).not.toBeInTheDocument();
  });

  test("clicking Print / Save Stay Guide opens a Blob URL (never about:blank with noopener) carrying WiFi, house rules and host contacts", async () => {
    window.sessionStorage.setItem("booking_102057_payment_status", "success");
    mockSummaryFetch();

    const createObjectURL = vi.fn(() => "blob:https://stay.example/stay-guide-102057");
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { value: createObjectURL, configurable: true, writable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: revokeObjectURL, configurable: true, writable: true });

    const openMock = vi.fn().mockReturnValue({
      focus: vi.fn(),
      print: vi.fn(),
      addEventListener: vi.fn(),
    } as unknown as Window);
    vi.spyOn(window, "open").mockImplementation(openMock);

    renderPage();
    await settle();
    const btn = screen.getByTestId("download-stay-guide-btn");
    fireEvent.click(btn);

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(openMock).toHaveBeenCalledTimes(1);
    expect(openMock).toHaveBeenCalledWith("blob:https://stay.example/stay-guide-102057", "_blank");
    expect(openMock.mock.calls[0][2]).toBeUndefined();

    const writtenHtml = await (createObjectURL.mock.calls[0][0] as Blob).text();
    expect(writtenHtml).toContain("Stay Guide");
    expect(writtenHtml).toContain("Lakeview Guest");
    expect(writtenHtml).toContain("Welcome2026");
    expect(writtenHtml).toContain("Self check-in. Lockbox code shared on arrival day.");
    expect(writtenHtml).toContain("12 Lake View Road, Hyderabad");
    expect(writtenHtml).toContain("Strip beds.");
    expect(writtenHtml).toContain("+919999999999");
  });

  test("documents and stay guide actions are hidden on cancelled bookings", async () => {
    window.sessionStorage.setItem("booking_102057_payment_status", "success");
    mockSummaryFetch({ status: "Cancelled" });

    renderPage();
    await settle();
    expect(screen.queryByTestId("booking-documents-card")).not.toBeInTheDocument();
    expect(screen.queryByTestId("stay-documents-section")).not.toBeInTheDocument();
    expect(screen.queryByTestId("download-receipt-btn")).not.toBeInTheDocument();
    expect(screen.queryByTestId("download-voucher-btn")).not.toBeInTheDocument();
    expect(screen.queryByTestId("download-payment-receipt-btn")).not.toBeInTheDocument();
    expect(screen.queryByTestId("download-stay-guide-btn")).not.toBeInTheDocument();
  });

  test("renders House rules card with ₹10,000 security deposit callout and house rules text when present", async () => {
    window.sessionStorage.setItem("booking_102057_payment_status", "success");
    mockSummaryFetch({
      houseRulesText: "No loud music after 10 PM.\nValid government photo ID required at check-in.",
      securityDepositAmount: 10000,
      securityDepositCollectionMethod: "AtProperty",
      securityDepositNotice: "Refundable ₹10,000 security deposit payable at check-in via UPI or cash.",
    });

    renderPage();
    await settle();

    const card = screen.getByTestId("booking-house-rules-card");
    expect(card).toBeInTheDocument();
    expect(card).toHaveTextContent("House rules");

    const callout = screen.getByTestId("booking-security-deposit-callout");
    expect(callout).toHaveTextContent("₹10,000");
    expect(screen.getByTestId("booking-security-deposit-notice")).toHaveTextContent(
      "Refundable ₹10,000 security deposit payable at check-in via UPI or cash.",
    );

    const rulesText = screen.getByTestId("booking-house-rules-text");
    expect(rulesText).toHaveTextContent("No loud music after 10 PM.");
    expect(rulesText).toHaveTextContent("Valid government photo ID required at check-in.");
  });

  test("renders House rules card with collection-method fallback copy when securityDepositAmount > 0 without custom notice", async () => {
    window.sessionStorage.setItem("booking_102057_payment_status", "success");
    mockSummaryFetch({
      houseRulesText: null,
      securityDepositAmount: 10000,
      securityDepositCollectionMethod: "AtProperty",
      securityDepositNotice: null,
    });

    renderPage();
    await settle();

    const card = screen.getByTestId("booking-house-rules-card");
    expect(card).toBeInTheDocument();
    expect(screen.getByTestId("booking-security-deposit-heading")).toHaveTextContent("₹10,000");
    expect(screen.getByTestId("booking-security-deposit-method")).toHaveTextContent(/check-in/i);
    expect(screen.queryByTestId("booking-house-rules-text")).not.toBeInTheDocument();
  });

  test("hides House rules card completely when houseRulesText, securityDepositNotice, and securityDepositAmount are absent", async () => {
    window.sessionStorage.setItem("booking_102057_payment_status", "success");
    mockSummaryFetch({
      houseRulesText: null,
      securityDepositAmount: 0,
      securityDepositCollectionMethod: null,
      securityDepositNotice: null,
    });

    renderPage();
    await settle();

    expect(screen.queryByTestId("booking-house-rules-card")).not.toBeInTheDocument();
  });

  test("hides House rules card on cancelled bookings even when rules and deposit exist", async () => {
    window.sessionStorage.setItem("booking_102057_payment_status", "success");
    mockSummaryFetch({
      status: "Cancelled",
      houseRulesText: "No parties.",
      securityDepositAmount: 10000,
      securityDepositNotice: "₹10,000 deposit.",
    });

    renderPage();
    await settle();

    expect(screen.queryByTestId("booking-house-rules-card")).not.toBeInTheDocument();
  });
});