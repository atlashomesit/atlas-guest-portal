import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { addDays } from "date-fns";
import { toISODate } from "@/utils/dateRange";
import { getIstStartOfDay } from "@/utils/date";
import { settle } from "@/test/settle";

const mocks = vi.hoisted(() => ({
  fetchCalendarPricing: vi.fn(),
  fetchGuestGstBreakdown: vi.fn(),
  fetchGuestPriceBreakdown: vi.fn(),
  fetchPublicListingRatePlans: vi.fn(),
  updateBooking: vi.fn(),
  navigate: vi.fn(),
  booking: { checkIn: null as string | null, checkOut: null as string | null, guests: 2 },
}));

vi.mock("react-router-dom", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useNavigate: () => mocks.navigate,
}));
vi.mock("@/runtime-config", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  hasRuntimeConfig: () => true,
}));
vi.mock("@/tenant/tenantContext", () => ({
  getTenantContext: () => ({
    slug: "atlas-homes",
    name: "Atlas Homes",
    paymentProvider: "RAZORPAY",
    bookingMode: "ONLINE",
    isMarketplaceRoot: true,
  }),
}));
vi.mock("@/tenant/tenantResolver", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isMarketplaceMode: () => true,
  isMarketplaceHostname: () => true,
}));
vi.mock("@/api/client", () => ({
  buildApiUrl: (path: string) => `http://localhost:5120${path}`,
  getApiHeaders: (slug?: string | null) => (slug ? { "X-Tenant-Slug": slug } : {}),
  getOrderRequestHeaders: () => ({}),
}));
vi.mock("@/api/availabilityCalendarClient", () => ({
  dedupedAvailabilityCalendarFetch: async () =>
    new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } }),
}));
vi.mock("@/api/pricingClient", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  fetchCalendarPricing: mocks.fetchCalendarPricing,
  fetchGuestGstBreakdown: mocks.fetchGuestGstBreakdown,
  fetchGuestPriceBreakdown: mocks.fetchGuestPriceBreakdown,
  fetchPublicListingRatePlans: mocks.fetchPublicListingRatePlans,
}));
vi.mock("@/api/listingClient", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  fetchPublicListings: async () => [],
}));
vi.mock("@/contexts/BookingContext", () => ({
  useBooking: () => ({ booking: mocks.booking, updateBooking: mocks.updateBooking }),
}));
vi.mock("@/contexts/ListingPhotosContext", () => ({
  useListingPhotosFromApi: () => ({ getUrlsForListingId: () => undefined }),
}));
vi.mock("@/hooks/useDailyPricingSummary", () => ({
  useDailyPricingSummary: () => ({
    data: null,
    loading: false,
    error: null,
    getListingPricing: () => null,
  }),
}));
vi.mock("@/components/FomoBar", () => ({ default: () => null }));
vi.mock("@/lib/events", () => ({ track: vi.fn() }));

describe("AGT-1122: UnitBookingWidget preserves src=ai_receptionist over marketplace origin on atlastays.com", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    mocks.booking.checkIn = null;
    mocks.booking.checkOut = null;
    mocks.booking.guests = 2;
    mocks.fetchCalendarPricing.mockResolvedValue({ dateToPrice: new Map<string, number>(), convenienceFeePercent: 0 });
    mocks.fetchGuestGstBreakdown.mockResolvedValue(null);
    mocks.fetchPublicListingRatePlans.mockResolvedValue([]);
    mocks.fetchGuestPriceBreakdown.mockResolvedValue({
      baseAmount: 5000,
      discountAmount: 0,
      convenienceFeePercent: 0,
      convenienceFeeAmount: 0,
      gstPercent: 0,
      gstAmount: 0,
      finalAmount: 5000,
      nights: 1,
      originalNightlyRate: 5000,
      discountedNightlyRate: 5000,
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ hasVerifiedComparison: false, channels: [] }), { status: 200, headers: { "content-type": "application/json" } })),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.sessionStorage.clear();
    window.history.replaceState({}, "", "/");
  });

  it("sets holdBookingChannel='ai_receptionist' (NOT 'marketplace') when Reserve is clicked on atlastays.com with ?tenant=atlas-homes&src=ai_receptionist, and keeps it on a sibling room hop", async () => {
    const start = addDays(getIstStartOfDay(new Date()), 10);
    const end = addDays(start, 1);
    const ci = toISODate(start);
    const co = toISODate(end);
    window.history.replaceState(
      {},
      "",
      `/homes/atlas-homes/1?checkIn=${ci}&checkOut=${co}&guests=2&tenant=atlas-homes&src=ai_receptionist`,
    );

    const { default: UnitBookingWidget } = await import("../UnitBookingWidget");
    await act(async () => {
      render(
        <MemoryRouter>
          <UnitBookingWidget
            listingId={1}
            propertyId={1}
            listingName="Atlas 101"
            propertySlug="atlas-homes"
            unitSlug="1"
            tenantContext={{ slug: "atlas-homes", name: "Atlas Homes" } as never}
            minStayNights={1}
            cancellationTier="Flexible"
          />
        </MemoryRouter>,
      );
    });
    await settle();
    await settle();

    const reserveBtn = screen.getByTestId("guest-booking-submit");
    fireEvent.click(reserveBtn);
    await settle();

    const reserveUpdate = mocks.updateBooking.mock.calls.find(
      ([arg]) => arg && typeof arg === "object" && "holdBookingChannel" in arg,
    );
    expect(reserveUpdate).toBeTruthy();
    expect(reserveUpdate![0].holdBookingChannel).toBe("ai_receptionist");

    // Sibling room hop for SAME tenant without ?src= in URL retains ai_receptionist via sessionStorage
    cleanup();
    mocks.updateBooking.mockClear();
    window.history.replaceState(
      {},
      "",
      `/homes/atlas-homes/2?checkIn=${ci}&checkOut=${co}&guests=2&tenant=atlas-homes`,
    );

    await act(async () => {
      render(
        <MemoryRouter>
          <UnitBookingWidget
            listingId={2}
            propertyId={1}
            listingName="Atlas 102"
            propertySlug="atlas-homes"
            unitSlug="2"
            tenantContext={{ slug: "atlas-homes", name: "Atlas Homes" } as never}
            minStayNights={1}
            cancellationTier="Flexible"
          />
        </MemoryRouter>,
      );
    });
    await settle();
    await settle();

    fireEvent.click(screen.getByTestId("guest-booking-submit"));
    await settle();

    const siblingUpdate = mocks.updateBooking.mock.calls.find(
      ([arg]) => arg && typeof arg === "object" && "holdBookingChannel" in arg,
    );
    expect(siblingUpdate).toBeTruthy();
    expect(siblingUpdate![0].holdBookingChannel).toBe("ai_receptionist");
  });

  it("still sets holdBookingChannel='marketplace' for plain atlastays.com visits without AI/IG src, and never bleeds Tenant A AI attribution to Tenant B", async () => {
    const start = addDays(getIstStartOfDay(new Date()), 10);
    const end = addDays(start, 1);
    const ci = toISODate(start);
    const co = toISODate(end);

    // First capture AI attribution for Tenant A (atlas-homes)
    const { captureDirectLeadAttribution } = await import("@/utils/directLeadAttribution");
    captureDirectLeadAttribution("?tenant=atlas-homes&src=ai_receptionist", Date.now());

    // Now browse Tenant B (other-host) on atlastays.com without ?src=
    window.history.replaceState(
      {},
      "",
      `/homes/other-host/99?checkIn=${ci}&checkOut=${co}&guests=2&tenant=other-host`,
    );

    const { default: UnitBookingWidget } = await import("../UnitBookingWidget");
    await act(async () => {
      render(
        <MemoryRouter>
          <UnitBookingWidget
            listingId={99}
            propertyId={9}
            listingName="Other Villa"
            propertySlug="other-host"
            unitSlug="99"
            tenantContext={{ slug: "other-host", name: "Other Host" } as never}
            minStayNights={1}
            cancellationTier="Flexible"
          />
        </MemoryRouter>,
      );
    });
    await settle();
    await settle();

    fireEvent.click(screen.getByTestId("guest-booking-submit"));
    await settle();

    const updateCall = mocks.updateBooking.mock.calls.find(
      ([arg]) => arg && typeof arg === "object" && "holdBookingChannel" in arg,
    );
    expect(updateCall).toBeTruthy();
    expect(updateCall![0].holdBookingChannel).toBe("marketplace");
  });
});
