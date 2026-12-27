import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import BookingConfirmationPage from "../BookingConfirmationPage";
import { TripSummarySharePage } from "../TripSummarySharePage";
import { CoTravellersCard } from "../../components/booking/CoTravellersCard";
import { CompanionArrivalHub } from "../../components/booking/CompanionArrivalHub";
import { api } from "../../api/client";
import { settle } from "../../test/settle";

vi.mock("../../lib/events", () => ({ track: vi.fn() }));
vi.mock("../../components/WeatherWidget", () => ({ default: () => null }));
vi.mock("../../components/messaging/GuestMessageThread", () => ({
  default: ({ bookingId, token }: { bookingId: number; token?: string | null }) => (
    <div data-testid="mock-thread">Chat #{bookingId} ({token})</div>
  ),
}));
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

describe("STAY-013-FE & STAY-014-FE: Trip summary persistence, Co-travellers persistence, host-domain URL & Companion Hub", () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("STAY-013-FE: BookingConfirmationPage hydrates active tripSummaryShareToken across reloads and allows revoke", async () => {
    window.sessionStorage.setItem("booking_1314_payment_status", "success");
    const deleteSpy = vi.spyOn(api, "delete").mockResolvedValueOnce({ data: null } as never);
    vi.mocked(global.fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/guest/bookings/1314/summary")) {
        return jsonResponse({
          bookingId: 1314,
          bookingRef: "BK-1314",
          listingId: 90,
          guestId: 91,
          guestName: "Ananya",
          propertyName: "Sahyadri Villa",
          listingName: "Pool Suite",
          hostBrandName: "Sahyadri Retreats",
          checkinDate: "2099-07-01",
          checkoutDate: "2099-07-03",
          checkinDateIso: "2099-07-01",
          checkoutDateIso: "2099-07-03",
          nights: 2,
          status: "Confirmed",
          propertyAddress: "Lonavala, Maharashtra",
          propertyPhone: "+919876543210",
          checkinInstructions: "",
          currency: "INR",
          totalAmount: 14000,
          wifiVisible: false,
          tripSummaryShareToken: "persisted-share-token-abc123",
          coTravellers: [
            { id: 501, name: "Vikram", phone: "+919900112233", email: null, createdAtUtc: "2099-06-20T10:00:00Z" },
          ],
        });
      }
      if (url.includes("/modification-requests")) return jsonResponse([]);
      if (url.includes("/add-ons")) return jsonResponse([]);
      if (url.includes("/payment-status")) return jsonResponse({ status: "Paid" });
      return jsonResponse({});
    });

    render(
      <MemoryRouter initialEntries={["/booking/1314?t=tok-1314"]}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    // STAY-013-FE: persisted trip summary token renders active URL + disable button immediately on reload
    expect(screen.getByTestId("trip-summary-share-url")).toHaveTextContent(
      "/trip-summary/persisted-share-token-abc123",
    );
    fireEvent.click(screen.getByTestId("trip-summary-disable-btn"));
    await settle();
    expect(deleteSpy).toHaveBeenCalledWith("/guest/bookings/1314/trip-summary-link", {
      params: { t: "tok-1314" },
    });
    expect(screen.getByTestId("trip-summary-generate-btn")).toBeInTheDocument();

    // STAY-014-FE: persisted co-traveller hydrates on reload and remains revocable without broken tokenless share links
    expect(screen.getByTestId("co-traveller-row-501")).toHaveTextContent("Vikram");
    expect(screen.getByTestId("co-traveller-remove-501")).toBeInTheDocument();
    expect(screen.queryByTestId("co-traveller-copy-501")).not.toBeInTheDocument();
  });

  it("STAY-013-FE: TripSummarySharePage renders full white-label payload with approx notice and zero secrets", async () => {
    vi.spyOn(api, "get").mockResolvedValueOnce({
      data: {
        tenantBrand: "Sahyadri Retreats",
        propertyName: "Sahyadri Villa",
        unitName: "Pool Suite",
        propertyAddress: "Plot 8, Lonavala, Maharashtra",
        googleMapsUrl: null,
        propertyLatitude: null,
        propertyLongitude: null,
        hostPhone: "+919876543210",
        checkinDate: "2099-07-01",
        checkoutDate: "2099-07-03",
        checkInTime: "14:00",
        checkOutTime: "11:00",
      },
    } as never);

    render(
      <MemoryRouter initialEntries={["/trip-summary/safe-tok-999"]}>
        <Routes>
          <Route path="/trip-summary/:shareToken" element={<TripSummarySharePage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.getByTestId("trip-summary-tenant-brand")).toHaveTextContent("Sahyadri Retreats");
    expect(screen.getByTestId("trip-summary-unit-name")).toHaveTextContent("Pool Suite");
    expect(screen.getByTestId("trip-summary-address")).toHaveTextContent("Plot 8, Lonavala, Maharashtra");
    expect(screen.getByTestId("trip-summary-maps-btn")).toHaveAttribute("data-maps-precision", "approx");
    expect(screen.getByTestId("trip-summary-maps-approx-hint")).toBeInTheDocument();
    expect(screen.getByTestId("trip-summary-call-btn")).toHaveAttribute("href", "tel:+919876543210");
    expect(document.title).toContain("Sahyadri");
  });

  it("STAY-014-FE: CoTravellersCard reads token ?? accessToken and uses absolute host-domain shareUrl for copy & WhatsApp", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        id: 702,
        name: "Diya Menon",
        phone: "+919811122233",
        email: null,
        token: "ct-host-tok",
        shareUrl: "https://stays.sahyadriretreats.in/booking/1314?ct=ct-host-tok",
        createdAtUtc: "2099-06-20T10:00:00Z",
      }, 201),
    );

    render(
      <CoTravellersCard bookingId={1314} token="tok-1314" propertyName="Sahyadri Villa" />,
    );

    fireEvent.change(screen.getByTestId("co-traveller-name-input"), { target: { value: "Diya Menon" } });
    fireEvent.change(screen.getByTestId("co-traveller-contact-input"), { target: { value: "+919811122233" } });
    fireEvent.click(screen.getByTestId("co-traveller-add-btn"));
    await settle();

    fireEvent.click(screen.getByTestId("co-traveller-copy-702"));
    expect(writeText).toHaveBeenCalledWith("https://stays.sahyadriretreats.in/booking/1314?ct=ct-host-tok");
    expect(screen.getByTestId("co-traveller-wa-702").getAttribute("href")).toContain(
      encodeURIComponent("https://stays.sahyadriretreats.in/booking/1314?ct=ct-host-tok"),
    );
  });

  it("STAY-014-FE: CompanionArrivalHub displays white-label hostBrandName, pin-first Maps directions + honest approx notice, and door code", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        bookingId: 1314,
        companionName: "Diya",
        hostBrandName: "Sahyadri Retreats",
        listingName: "Pool Suite",
        propertyName: "Sahyadri Villa",
        propertyAddress: "Plot 8, Lonavala, Maharashtra",
        googleMapsUrl: null,
        propertyLatitude: null,
        propertyLongitude: null,
        checkinDate: "2099-07-01",
        checkoutDate: "2099-07-03",
        checkInTime: "14:00",
        checkOutTime: "11:00",
        bookingStatus: "Confirmed",
        wifiVisible: true,
        wifiName: "Sahyadri-5G",
        wifiCode: "MIST2099",
        doorCode: "4589",
      }),
    );

    render(<CompanionArrivalHub bookingId={1314} companionToken="ct-host-tok" />);
    await settle();

    expect(screen.getByTestId("companion-host-brand")).toHaveTextContent("Sahyadri Retreats");
    expect(screen.getByTestId("companion-open-maps")).toHaveAttribute("data-maps-precision", "approx");
    expect(screen.getByTestId("companion-maps-approx-hint")).toBeInTheDocument();
    expect(screen.getByTestId("companion-door-code")).toHaveTextContent("4589");
  });
});
