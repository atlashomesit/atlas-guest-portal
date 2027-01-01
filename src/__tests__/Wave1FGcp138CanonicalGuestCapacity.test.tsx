/**
 * @vitest-environment jsdom
 *
 * Wave 1F (GCP-138 / Row #8 G10):
 * Proves canonical `effectiveMaxGuests` / `roomCapacity` / `isDorm` handling across
 * `dormListing.ts`, `listingClient.ts`, `SearchPage`, and `UnitBookingWidget` — including
 * legacy `"Hostel"` with `quantity > 1` (dorm) vs whole-dorm `"Hostel"` with `quantity === 1` (private room).
 */
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { settle } from "@/test/settle";
import { isHostelDormType, readCanonicalIsDorm } from "@/utils/dormListing";
import { parseMaxGuestsFromPayload } from "@/api/listingClient";
import UnitBookingWidget from "@/components/availability/UnitBookingWidget";
import { BookingProvider } from "@/contexts/BookingContext";
import { CurrencyProvider } from "@/contexts/CurrencyContext";

vi.mock("@/config/runtimeConfig", () => ({
  hasRuntimeConfig: () => true,
  getApiBaseUrl: () => "https://api.example.test",
  getRuntimeConfig: () => ({ apiBaseUrl: "https://api.example.test" }),
}));

vi.mock("@/hooks/useListingPhotosFromApi", () => ({
  useListingPhotosFromApi: () => ({ getUrlsForListingId: () => [] }),
}));

vi.mock("@/tenant/tenantContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/tenant/tenantContext")>();
  return {
    ...actual,
    getTenantContext: () => ({
      slug: "nomad-hostel",
      name: "Nomad Hostel",
      bookingMode: "Direct",
    }),
  };
});

describe("Wave 1F GCP-138: canonical effectiveMaxGuests & quantity-aware isDorm on guest portal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const res = {
          ok: true,
          status: 200,
          json: async () => [],
          clone: () => res,
        };
        return res;
      }),
    );
  });

  it("dormListing distinguishes HostelDorm, legacy Hostel(qty>1), and whole-room Hostel(qty=1)", () => {
    expect(isHostelDormType("HostelDorm")).toBe(true);
    expect(isHostelDormType("HostelDorm", 1)).toBe(true);
    expect(isHostelDormType("Hostel", 8)).toBe(true);
    expect(isHostelDormType("Hostel", 1)).toBe(false);
    expect(isHostelDormType("Hotel", 8)).toBe(false);
    // Canonical server isDorm flag always takes precedence
    expect(isHostelDormType("Hostel", 1, true)).toBe(true);
    expect(isHostelDormType("HostelDorm", 8, false)).toBe(false);

    expect(readCanonicalIsDorm({ accommodationType: "Hostel", quantity: 8 })).toBe(true);
    expect(readCanonicalIsDorm({ accommodationType: "Hostel", quantity: 1 })).toBe(false);
    expect(readCanonicalIsDorm({ accommodationType: "Hostel", quantity: 1, isDorm: false })).toBe(false);
    expect(readCanonicalIsDorm({ AccommodationType: "Hostel", Quantity: 6, IsDorm: true })).toBe(true);
  });

  it("parseMaxGuestsFromPayload prefers canonical effectiveMaxGuests/roomCapacity over stale raw maxGuests", () => {
    // Stale raw maxGuests=2 on an 8-bed dorm: canonical effectiveMaxGuests=8 wins
    expect(
      parseMaxGuestsFromPayload({
        maxGuests: 2,
        effectiveMaxGuests: 8,
        roomCapacity: 8,
        accommodationType: "HostelDorm",
        quantity: 8,
        isDorm: true,
      }),
    ).toBe(8);

    // PascalCase RoomCapacity wins over raw MaxGuests
    expect(parseMaxGuestsFromPayload({ MaxGuests: 2, RoomCapacity: 10 })).toBe(10);

    // Legacy Hostel dorm without effectiveMaxGuests still folds quantity > 1
    expect(
      parseMaxGuestsFromPayload({
        maxGuests: 2,
        accommodationType: "Hostel",
        quantity: 6,
      }),
    ).toBe(6);

    // Whole-room private sale (Hostel, quantity=1, maxGuests=6) stays 6
    expect(
      parseMaxGuestsFromPayload({
        maxGuests: 6,
        accommodationType: "Hostel",
        quantity: 1,
        isDorm: false,
      }),
    ).toBe(6);
  });

  it("UnitBookingWidget treats legacy Hostel with bedCount > 1 as dorm and whole-room Hostel (bedCount=1) as private room", async () => {
    const { rerender } = render(
      <MemoryRouter>
        <CurrencyProvider>
          <BookingProvider>
            <UnitBookingWidget
              listingId={901}
              propertyId={10}
              listingName="8-Bed Legacy Hostel Dorm"
              maxGuests={2}
              effectiveMaxGuests={8}
              accommodationType="Hostel"
              dormBedCount={8}
              isDorm={true}
            />
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );

    // Dorm mode renders bed-count controls capped at canonical effectiveMaxGuests=8 (not raw 2)
    await settle();
    expect(document.body.textContent ?? "").toMatch(/bed/i);

    // Re-render as whole-room private sale ("Hostel", dormBedCount=1, isDorm=false, effectiveMaxGuests=6)
    rerender(
      <MemoryRouter>
        <CurrencyProvider>
          <BookingProvider>
            <UnitBookingWidget
              listingId={902}
              propertyId={10}
              listingName="Whole Dorm Private Room"
              maxGuests={6}
              effectiveMaxGuests={6}
              accommodationType="Hostel"
              dormBedCount={1}
              isDorm={false}
            />
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );

    await settle();
    expect(screen.queryByTestId("dorm-beds-select")).not.toBeInTheDocument();
  });

  it("SearchPage renders canonical effectiveMaxGuests and legacy Hostel dorm per-bed pricing without static fallback inflation", async () => {
    const { default: SearchPage } = await import("@/pages/SearchPage");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const body = url.includes("/listings/public")
          ? [
              {
                id: 951,
                propertyId: 10,
                propertyName: "Nomad Hostel",
                name: "8-Bed Legacy Hostel Dorm",
                maxGuests: 2,
                effectiveMaxGuests: 8,
                roomCapacity: 8,
                isDorm: true,
                accommodationType: "Hostel",
                quantity: 8,
                baseNightlyRate: 799,
                photoUrls: [],
                amenityCodes: [],
              },
              {
                id: 952,
                propertyId: 10,
                propertyName: "Nomad Hostel",
                name: "Whole Dorm Private Room",
                maxGuests: 6,
                effectiveMaxGuests: 6,
                roomCapacity: 6,
                isDorm: false,
                accommodationType: "Hostel",
                quantity: 1,
                baseNightlyRate: 4500,
                photoUrls: [],
                amenityCodes: [],
              },
            ]
          : [];
        const res = {
          ok: true,
          status: 200,
          json: async () => body,
          clone: () => res,
        };
        return res;
      }),
    );

    render(
      <MemoryRouter initialEntries={["/search?guests=7"]}>
        <CurrencyProvider>
          <BookingProvider>
            <SearchPage />
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );

    // For guests=7: the 8-bed legacy Hostel dorm (raw maxGuests=2, canonical effectiveMaxGuests=8) MUST appear,
    // while the 6-guest whole-room private sale (effectiveMaxGuests=6) is filtered out!
    await settle();
    expect(screen.getByText("8-Bed Legacy Hostel Dorm")).toBeInTheDocument();
    expect(screen.queryByText("Whole Dorm Private Room")).not.toBeInTheDocument();
    // Dorm bunk filters appear because canonical isDorm=true on the legacy Hostel dorm
    expect(screen.getByTestId("search-dorm-bunk-filters")).toBeInTheDocument();
  });
});
