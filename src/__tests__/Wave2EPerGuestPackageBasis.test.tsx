import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, test, vi } from "vitest";
import BookingConfirmationPage from "../pages/BookingConfirmationPage";
import { formatPackageItemBasis } from "../utils/packageBasisLabel";
import { settle } from "../test/settle";

vi.mock("../lib/events", () => ({ track: vi.fn() }));
vi.mock("../components/SEO", () => ({ default: () => null }));
vi.mock("../components/WeatherWidget", () => ({ default: () => null }));
vi.mock("../config/contact", () => ({
  getContactEmail: () => "",
  getContactPhone: () => "+919999999999",
  hasHostContact: () => true,
}));

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

const baseSummary = {
  bookingId: 404,
  listingId: 88,
  guestId: 3001,
  guestName: "Ananya Rao",
  propertyName: "Coastal Retreat",
  listingName: "Sea Breeze Villa",
  checkinDate: "2030-07-10",
  checkoutDate: "2030-07-13",
  nights: 3,
  status: "Confirmed",
  propertyAddress: "Gokarna",
  propertyPhone: "+919999999999",
  checkinInstructions: "Front desk",
  currency: "INR",
  totalAmount: 14500,
  wifiVisible: false,
};

describe("Wave 2E / GCP-133 guest-portal per_guest package item basis parity", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  test("formatPackageItemBasis renders (per guest), (per night), and (per stay) accurately", () => {
    expect(formatPackageItemBasis("per_guest")).toBe(" (per guest)");
    expect(formatPackageItemBasis("PER_GUEST")).toBe(" (per guest)");
    expect(formatPackageItemBasis("per_night")).toBe(" (per night)");
    expect(formatPackageItemBasis("per_stay")).toBe(" (per stay)");
    expect(formatPackageItemBasis("")).toBe(" (per stay)");
    expect(formatPackageItemBasis(null)).toBe(" (per stay)");
    expect(formatPackageItemBasis(undefined)).toBe(" (per stay)");
  });

  test("BookingConfirmationPage renders (per guest) alongside (per night) and (per stay) on package items", async () => {
    vi.mocked(global.fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/guest/bookings/404/summary")) {
        return jsonResponse({
          ...baseSummary,
          includedPackage: {
            title: "All-Inclusive Coastal Escape",
            description: "Meals and activities included",
            items: [
              { addOnServiceId: 601, label: "Sunset Kayaking", basis: "per_guest", quantity: 1 },
              { addOnServiceId: 602, label: "Breakfast Buffet", basis: "per_night", quantity: 1 },
              { addOnServiceId: 603, label: "Airport Transfer", basis: "per_stay", quantity: 1 },
            ],
          },
        });
      }
      if (url.includes("/bookings/404/payment-status")) return jsonResponse({ status: "Paid" });
      if (url.includes("/modification-requests")) return jsonResponse([]);
      if (url.includes("/add-ons")) return jsonResponse([]);
      return jsonResponse({});
    });

    render(
      <MemoryRouter initialEntries={["/booking/404?t=test-token"]}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    const pkgSection = screen.getByTestId("confirmation-included-package");
    expect(pkgSection.textContent).toContain("Sunset Kayaking (per guest)");
    expect(pkgSection.textContent).toContain("Breakfast Buffet (per night)");
    expect(pkgSection.textContent).toContain("Airport Transfer (per stay)");
    expect(pkgSection.textContent).not.toContain("Sunset Kayaking (per stay)");
  });
});
