import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TripSummarySharePage } from "../TripSummarySharePage";
import { buildStayGuideHtml, type StayGuidePrintArgs } from "../../components/booking/StayGuidePrint";
import YourBookingPage from "../YourBookingPage";
import SelfCheckIn from "../SelfCheckIn";
import GuestGuidebookPage from "../GuestGuidebookPage";
import { api } from "../../api/client";
import { settle } from "../../test/settle";

const APPROX_NOTICE_RE = /Approximate area\s*[—-]\s*exact pin not set by host/i;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("STAY-005-FE: Pin-first Google Maps directions & honest approx notice across post-booking surfaces", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("TripSummarySharePage shows honest approx notice when unpinned and hides it when exact pin/coords exist", async () => {
    const getSpy = vi.spyOn(api, "get");
    getSpy.mockResolvedValueOnce({
      data: {
        tenantBrand: "Palm Grove",
        propertyName: "Palm Grove Villa",
        propertyAddress: "Anjuna, Goa",
        googleMapsUrl: null,
        propertyLatitude: null,
        propertyLongitude: null,
        checkinDate: "2027-01-10",
        checkoutDate: "2027-01-12",
      },
    });

    const first = render(
      <MemoryRouter initialEntries={["/trip-summary/unpinned-tok"]}>
        <Routes>
          <Route path="/trip-summary/:shareToken" element={<TripSummarySharePage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.getByTestId("trip-summary-maps-btn")).toHaveAttribute("data-maps-precision", "approx");
    expect(screen.getByTestId("trip-summary-maps-approx-hint")).toHaveTextContent(APPROX_NOTICE_RE);
    first.unmount();
    cleanup();

    getSpy.mockResolvedValueOnce({
      data: {
        tenantBrand: "Palm Grove",
        propertyName: "Palm Grove Villa",
        propertyAddress: "Anjuna, Goa",
        googleMapsUrl: null,
        propertyLatitude: 15.5736,
        propertyLongitude: 73.7407,
        checkinDate: "2027-01-10",
        checkoutDate: "2027-01-12",
      },
    });

    render(
      <MemoryRouter initialEntries={["/trip-summary/pinned-tok"]}>
        <Routes>
          <Route path="/trip-summary/:shareToken" element={<TripSummarySharePage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    const pinBtn = screen.getByTestId("trip-summary-maps-btn");
    expect(pinBtn).toHaveAttribute("data-maps-precision", "pin");
    expect(pinBtn).toHaveAttribute("href", "https://www.google.com/maps/search/?api=1&query=15.5736,73.7407");
    expect(screen.queryByTestId("trip-summary-maps-approx-hint")).toBeNull();
  });

  it("StayGuidePrint renders approx notice when unpinned and omits it when googleMapsUrl or coords exist", () => {
    const base: StayGuidePrintArgs = {
      bookingId: 501,
      propertyName: "Palm Grove Villa",
      checkinDate: "2027-01-10",
      checkoutDate: "2027-01-12",
      nights: 2,
      propertyAddress: "Anjuna, Goa",
      propertyPhone: "+919876543210",
      brandName: "Palm Grove",
    };

    const unpinnedHtml = buildStayGuideHtml(base);
    expect(unpinnedHtml).toContain('data-maps-precision="approx"');
    expect(unpinnedHtml).toMatch(APPROX_NOTICE_RE);

    const pinnedHtml = buildStayGuideHtml({
      ...base,
      googleMapsUrl: "https://maps.app.goo.gl/ExactPin123",
    });
    expect(pinnedHtml).toContain('data-maps-precision="pin"');
    expect(pinnedHtml).toContain("https://maps.app.goo.gl/ExactPin123");
    expect(pinnedHtml).not.toMatch(APPROX_NOTICE_RE);
  });

  it("YourBookingPage shows approx directions + honest notice when directionsUrl is null (unpinned)", async () => {
    vi.mocked(global.fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/public/your-booking/tok-unpinned")) {
        return jsonResponse({
          guestFirstName: "Riya",
          homeName: "Garden Cottage",
          brand: "Coorg Estates",
          checkInDate: "2027-01-10",
          checkInTime: "14:00",
          checkOutDate: "2027-01-12",
          checkOutTime: "11:00",
          nights: 2,
          reference: "BK-501",
          status: "confirmed",
          isCancelled: false,
          statusMessage: null,
          directionsUrl: null,
          propertyAddress: "Madikeri, Coorg",
          receipt: {
            title: "Payment receipt",
            note: "Receipt only",
            currency: "INR",
            total: 4000,
            amountReceived: 4000,
            balance: 0,
            paidThroughBookingSite: false,
            rows: [],
            pdfPath: "receipt.pdf",
          },
          houseRules: null,
          otherRules: null,
          cancellationPolicy: { policyName: "Moderate", headline: "Moderate", detail: "", refundFreeUntilUtc: null, timezoneId: null },
          agreementLine: "",
          supportPhone: null,
        });
      }
      return jsonResponse({});
    });

    render(
      <MemoryRouter initialEntries={["/your-booking/tok-unpinned"]}>
        <Routes>
          <Route path="/your-booking/:token" element={<YourBookingPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    const dir = screen.getByTestId("your-booking-directions");
    expect(dir).toHaveAttribute("data-maps-precision", "approx");
    expect(dir.getAttribute("href")).toContain("google.com/maps/search");
    expect(screen.getByTestId("your-booking-maps-approx-hint")).toHaveTextContent(APPROX_NOTICE_RE);
  });

  it("SelfCheckIn renders pin-first Directions link and shows approx notice when unpinned", async () => {
    vi.mocked(global.fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/public/checkin/BK-888")) {
        return jsonResponse({
          bookingId: 888,
          bookingRef: "BK-888",
          listingName: "Lotus Suite",
          propertyBrandName: "Lotus Homestay",
          propertyAddress: "Banjara Hills, Hyderabad",
          googleMapsUrl: null,
          propertyLatitude: null,
          propertyLongitude: null,
          checkinDate: "2027-01-10",
          checkoutDate: "2027-01-12",
          checkinTime: "14:00",
          checkoutTime: "11:00",
          checkinInstructions: "",
          wifiName: "",
          wifiPassword: "",
          houseRulesText: "",
          emergencyContactPhone: "",
          doorCode: "",
          idUploadRequired: false,
          guestName: "Ananya",
          guestHasDeliverablePhone: true,
          guestHasUsableEmail: true,
        });
      }
      return jsonResponse({});
    });

    render(
      <MemoryRouter initialEntries={["/check-in/BK-888?t=tok-888"]}>
        <Routes>
          <Route path="/check-in/:bookingRef" element={<SelfCheckIn />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    const mapsBtn = screen.getByTestId("checkin-open-maps");
    expect(mapsBtn).toHaveAttribute("data-maps-precision", "approx");
    expect(mapsBtn.getAttribute("href")).toContain("google.com/maps/search");
    expect(screen.getByTestId("checkin-maps-approx-hint")).toHaveTextContent(APPROX_NOTICE_RE);
  });

  it("GuestGuidebookPage renders pin-first Directions link with approx notice when unpinned and pin precision when coords present", async () => {
    vi.mocked(global.fetch).mockImplementationOnce(async () =>
      jsonResponse({
        tenantSlug: "coorg-estates",
        listingId: 77,
        roomName: "Cedar Room",
        propertyName: "Coorg Estates",
        propertyAddress: "Madikeri, Karnataka",
        googleMapsUrl: null,
        propertyLatitude: null,
        propertyLongitude: null,
      }),
    );

    const first = render(
      <MemoryRouter initialEntries={["/guide/coorg-estates/77"]}>
        <Routes>
          <Route path="/guide/:tenantSlug/:listingId" element={<GuestGuidebookPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.getByTestId("guidebook-open-maps")).toHaveAttribute("data-maps-precision", "approx");
    expect(screen.getByTestId("guidebook-maps-approx-hint")).toHaveTextContent(APPROX_NOTICE_RE);
    first.unmount();
    cleanup();

    vi.mocked(global.fetch).mockImplementationOnce(async () =>
      jsonResponse({
        tenantSlug: "coorg-estates",
        listingId: 77,
        roomName: "Cedar Room",
        propertyName: "Coorg Estates",
        propertyAddress: "Madikeri, Karnataka",
        googleMapsUrl: "https://maps.app.goo.gl/CoorgExactPin",
      }),
    );

    render(
      <MemoryRouter initialEntries={["/guide/coorg-estates/77"]}>
        <Routes>
          <Route path="/guide/:tenantSlug/:listingId" element={<GuestGuidebookPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.getByTestId("guidebook-open-maps")).toHaveAttribute("data-maps-precision", "pin");
    expect(screen.getByTestId("guidebook-open-maps")).toHaveAttribute("href", "https://maps.app.goo.gl/CoorgExactPin");
    expect(screen.queryByTestId("guidebook-maps-approx-hint")).toBeNull();
  });
});
