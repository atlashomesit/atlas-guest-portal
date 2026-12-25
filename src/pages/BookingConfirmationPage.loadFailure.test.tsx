/**
 * The booking page only says "Booking not found" when the API answers 404. On 25 Dec 2026 a guest's real booking link
 * was refused with 401 and the page told them the booking did not exist. A refusal, a server error or no network now
 * says the page could not be loaded, offers "Try again" and points the guest at their host, with no booking detail.
 */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import BookingConfirmationPage from "./BookingConfirmationPage";
import { settle } from "../test/settle";

vi.mock("../lib/events", () => ({ track: vi.fn() }));
vi.mock("../components/SEO", () => ({ default: () => null }));
vi.mock("../components/WeatherWidget", () => ({ default: () => null }));

const PROPERTY = "Hilltop Villa";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

const summaryBody = {
  bookingId: 101,
  guestName: "Test Guest",
  propertyName: PROPERTY,
  listingName: "Garden Room",
  checkinDate: "2027-05-12",
  checkoutDate: "2027-05-14",
  nights: 2,
  status: "Confirmed",
  propertyAddress: "12 Lake View Road",
  propertyPhone: "+919999999999",
  checkinInstructions: "",
  currency: "INR",
  totalAmount: 5000,
  wifiVisible: false,
};

/** Answers the summary call from `answer`; every other call the page makes gets an empty 200. */
function mockSummary(answer: () => Response) {
  vi.mocked(global.fetch).mockImplementation(async (input) =>
    String(input).includes("/api/guest/bookings/101/summary") ? answer() : jsonResponse({}),
  );
}

async function openPage(url = "/booking/101?t=tok-abc12345") {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
      </Routes>
    </MemoryRouter>,
  );
  await settle();
}

function expectCouldNotLoad() {
  expect(screen.getByRole("heading", { name: "We could not load this page" })).toBeInTheDocument();
  expect(screen.getByTestId("booking-load-problem")).toHaveTextContent("contact your host");
  expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  expect(screen.queryByText(/Booking not found/i)).toBeNull();
  expect(screen.queryByTestId("booking-confirmation-page")).toBeNull();
  expect(document.body).not.toHaveTextContent(PROPERTY);
}

describe("BookingConfirmationPage: what a failed load says", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.sessionStorage.setItem("booking_101_payment_status", "success");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  test("404: says the booking was not found", async () => {
    mockSummary(() => new Response(null, { status: 404 }));
    await openPage();

    expect(screen.getByRole("heading", { name: "Booking not found" })).toBeInTheDocument();
    expect(screen.getByTestId("error-display")).toHaveTextContent("contact your host");
    expect(screen.queryByTestId("booking-load-retry")).toBeNull();
  });

  test.each([401, 403, 500, 503])("%i: says the page could not be loaded, never that the booking is missing", async (status) => {
    mockSummary(() => new Response(null, { status }));
    await openPage();

    expectCouldNotLoad();
  });

  test("a server message on a refusal is not shown to the guest", async () => {
    mockSummary(() => jsonResponse({ code: "UNAUTHORIZED", message: "Token rejected for tenant 140" }, 401));
    await openPage();

    expectCouldNotLoad();
    expect(document.body).not.toHaveTextContent("Token rejected");
  });

  test("no network and nothing saved on the device: says the page could not be loaded", async () => {
    vi.mocked(global.fetch).mockImplementation(async () => {
      throw new TypeError("Failed to fetch");
    });
    await openPage();

    expectCouldNotLoad();
  });

  test("Try again asks the API again and shows the booking when it answers", async () => {
    let answer = () => new Response(null, { status: 500 });
    mockSummary(() => answer());
    await openPage();
    expectCouldNotLoad();

    answer = () => jsonResponse(summaryBody);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await settle();

    expect(screen.getByTestId("booking-confirmation-page")).toBeInTheDocument();
    expect(screen.queryByTestId("booking-load-problem")).toBeNull();
  });

  test("a link with no key says the link is not complete, without calling it a missing booking", async () => {
    mockSummary(() => jsonResponse(summaryBody));
    await openPage("/booking/101");

    expect(screen.getByRole("heading", { name: "This link is not complete" })).toBeInTheDocument();
    expect(screen.getByTestId("booking-load-problem")).toHaveTextContent("contact your host");
    expect(screen.queryByText(/Booking not found/i)).toBeNull();
    expect(screen.queryByTestId("booking-load-retry")).toBeNull();
    expect(vi.mocked(global.fetch).mock.calls.some(([url]) => String(url).includes("/summary"))).toBe(false);
  });
});

describe("BookingConfirmationPage: a booking-site guest is shown no payment to confirm and no refund promise", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const loaded = (extra: Record<string, unknown>) => () =>
    jsonResponse({ ...summaryBody, canClaimListingMismatch: true, ...extra });

  test("booking-site booking: no 'confirming your payment', no refund offer", async () => {
    mockSummary(loaded({ isOtaBooking: true }));
    await openPage();

    expect(screen.getByTestId("booking-confirmation-page")).toBeInTheDocument();
    expect(screen.queryByTestId("payment-polling-status")).toBeNull();
    expect(screen.queryByTestId("booking-finalizing-payment")).toBeNull();
    expect(document.body).not.toHaveTextContent(/full refund/i);
  });

  test("own booking with payment still pending: both stay as before", async () => {
    mockSummary(loaded({ isOtaBooking: false }));
    await openPage();

    expect(screen.getByTestId("payment-polling-status")).toBeInTheDocument();
    expect(document.body).toHaveTextContent(/full refund/i);
  });
});
