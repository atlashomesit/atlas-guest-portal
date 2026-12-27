/** @vitest-environment jsdom */

import "@testing-library/jest-dom/vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { Suspense } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Homepage_PropertyDetails from "./Homepage_PropertyDetails";
import { settle } from "../../../test/settle";
import {
  _clearListingTenantCacheForTests,
  _setTenantContextForTests,
} from "@/tenant/tenantContext";
import { _resetTenantResolutionForTests } from "@/tenant/tenantResolver";

vi.mock("@/components/availability/UnitBookingWidget", () => ({
  __esModule: true,
  default: () => <div data-testid="mock-booking-widget">UnitBookingWidget</div>,
}));
vi.mock("@/components/AvailabilityCalendar", () => ({
  __esModule: true,
  default: () => <div>Availability Calendar</div>,
}));
vi.mock("@/components/GuestAssistant", () => ({
  __esModule: true,
  default: () => <div>Guest Assistant</div>,
}));
vi.mock("@/utils/analytics", () => ({ trackEvent: vi.fn() }));
vi.mock("@/utils/pricing", () => ({
  calculateNightlyPrice: vi.fn(() => ({ finalNightlyPrice: 2500 })),
  inferUnitType: vi.fn(() => "studio"),
}));
vi.mock("@/contexts/BookingContext", () => ({
  useBooking: () => ({
    booking: { propertyId: null, checkIn: null, checkOut: null, guests: 2 },
    setProperty: vi.fn(),
    setPendingScrollTarget: vi.fn(),
    updateBooking: vi.fn(),
    setDates: vi.fn(),
    setGuests: vi.fn(),
    pendingScrollTarget: null,
  }),
  BookingProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@fancyapps/ui", () => ({
  Fancybox: { bind: vi.fn(), destroy: vi.fn(), show: vi.fn() },
}));

const mockFetchListingById = vi.fn();
vi.mock("@/api/listingClient", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/listingClient")>();
  return {
    ...actual,
    fetchListingById: (...args: unknown[]) => mockFetchListingById(...args),
    fetchPublicListings: vi.fn().mockResolvedValue([]),
    fetchAllActiveListings: vi.fn().mockResolvedValue([]),
  };
});

const mockResolveListing = vi.fn();
vi.mock("@/utils/listingResolver", () => ({
  resolveListing: (...args: unknown[]) => mockResolveListing(...args),
}));

const mockUseTenantListings = vi.fn();
vi.mock("@/hooks/useTenantListings", () => ({
  useTenantListings: () => mockUseTenantListings(),
}));

const LIST_ROW = {
  id: 1712,
  listingId: 1712,
  propertyName: "QA Fixture Deluxe Room",
  property_name: "QA Fixture Deluxe Room",
  property_location: "Hyderabad",
  property_img: ["https://cdn.example.com/room1.jpg"],
  property_amenities: [],
  property_description: "Bright deluxe room.",
  property_price: 2500,
  property_rating: 0,
  property_reviews: 0,
  checkInTime: "14:00",
  checkOutTime: "11:00",
  status: "Published",
};

describe("Listing detail breadcrumb touch target size (>= 44x44px)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _clearListingTenantCacheForTests();
    _resetTenantResolutionForTests();
    _setTenantContextForTests({
      slug: "atlas",
      name: "Atlas Homes",
      brandName: "Atlas Homes",
      bookingMode: "ONLINE",
      paymentProvider: "RAZORPAY",
    });
    mockResolveListing.mockResolvedValue({
      id: 1712,
      propertyId: 99,
      name: "QA Fixture Deluxe Room",
      propertyName: "QA Fixture Deluxe Room",
    });
    mockFetchListingById.mockResolvedValue({
      id: 1712,
      propertyName: "QA Fixture Deluxe Room",
      shortDescription: "Bright deluxe room.",
      longDescription: "Bright deluxe room.",
    });
    mockUseTenantListings.mockReturnValue({
      listings: [],
      properties: [LIST_ROW],
      state: "success",
      refetch: vi.fn(),
    });
  });

  afterEach(() => {
    cleanup();
    _clearListingTenantCacheForTests();
    _resetTenantResolutionForTests();
  });

  it("enforces min-w-[44px] and min-h-[44px] on Home and Stays breadcrumb links", async () => {
    render(
      <MemoryRouter initialEntries={["/homes/qa-fixture-deluxe-room/1712"]}>
        <Suspense fallback={<div>Loading...</div>}>
          <Routes>
            <Route path="/homes/:propertySlug/:unitSlug" element={<Homepage_PropertyDetails />} />
          </Routes>
        </Suspense>
      </MemoryRouter>,
    );

    await settle();
    await settle();

    const nav = screen.getByRole("navigation", { name: /breadcrumb/i });
    const homeLink = within(nav).getByRole("link", { name: "Home" });
    const staysLink = within(nav).getByRole("link", { name: "Stays" });

    for (const link of [homeLink, staysLink]) {
      expect(link).toHaveClass("inline-flex", "items-center", "justify-center", "min-w-[44px]", "min-h-[44px]");
    }
  });

  it("enforces min-width: 44px and min-height: 44px on .pp-crumbs a in both Classic and Heritage CSS", () => {
    const classicCss = readFileSync(resolve(__dirname, "Homepage_PropertyDetails.css"), "utf-8");
    const heritageCss = readFileSync(
      resolve(__dirname, "../../../themes/heritage/PropertyDetails.css"),
      "utf-8",
    );

    for (const css of [classicCss, heritageCss]) {
      expect(css).toMatch(/\.pp-crumbs\s+a\s*\{[^}]*min-width:\s*44px/);
      expect(css).toMatch(/\.pp-crumbs\s+a\s*\{[^}]*min-height:\s*44px/);
    }
  });
});
