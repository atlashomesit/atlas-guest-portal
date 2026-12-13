import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import FavoritesPage from "../FavoritesPage";
import { settle } from "@/test/settle";

vi.mock("@/api/listingClient", () => ({
  fetchPublicListings: vi.fn().mockResolvedValue([
    { id: 1, name: "Villa One", propertyName: "Atlas Villa", maxGuests: 4, baseNightlyRate: 4000 },
    { id: 2, name: "Villa Two", propertyName: "Atlas Villa", maxGuests: 4, baseNightlyRate: 5000 },
    { id: 3, name: "Villa Three", propertyName: "Atlas Villa", maxGuests: 4, baseNightlyRate: 6000 },
    { id: 4, name: "Villa Four", propertyName: "Atlas Villa", maxGuests: 4, baseNightlyRate: 7000 },
    { id: 5, name: "Villa Five", propertyName: "Atlas Villa", maxGuests: 4, baseNightlyRate: 8000 },
  ]),
}));

vi.mock("@/contexts/GuestAuthContext", () => ({
  useGuestAuth: () => ({
    auth: { isAuthenticated: false, token: null, guestId: null, email: null },
    isLoading: false,
  }),
}));

vi.mock("@/contexts/CurrencyContext", () => ({
  useCurrency: () => ({
    format: (n: number) => `₹${n}`,
    formatINR: (n: number) => `₹${n}`,
    isConverted: false,
  }),
}));

vi.mock("@/hooks/useTenantProcessingFee", () => ({
  useTenantProcessingFee: () => 0,
}));

vi.mock("@/hooks/useDailyPricingSummary", () => ({
  useDailyPricingSummary: () => ({ getListingPricing: () => null }),
}));

vi.mock("@/components/SEO", () => ({ default: () => null }));
vi.mock("@/components/SavedHomesReminder", () => ({ default: () => null }));
vi.mock("@/components/PriceDropAlertModal", () => ({ PriceDropAlertControl: () => null }));
vi.mock("@/components/marketplace/CollaborativeTripWishlistBoard", () => ({
  CollaborativeTripWishlistBoard: () => null,
}));

describe("FavoritesPage — compareIds cleanup on favorite removal (FN-003)", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("atlas_favorites_v1", JSON.stringify([1, 2, 3, 4, 5]));
  });

  afterEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it("releases compare slots when a compared favorite is removed", async () => {
    render(
      <MemoryRouter initialEntries={["/favorites"]}>
        <FavoritesPage />
      </MemoryRouter>,
    );
    await settle();

    // Select MAX_COMPARE_STAYS (4) favorites to compare -> 5th toggle becomes disabled
    fireEvent.click(screen.getByTestId("favorites-compare-toggle-1"));
    fireEvent.click(screen.getByTestId("favorites-compare-toggle-2"));
    fireEvent.click(screen.getByTestId("favorites-compare-toggle-3"));
    fireEvent.click(screen.getByTestId("favorites-compare-toggle-4"));
    expect(screen.getByTestId("favorites-compare-toggle-5")).toBeDisabled();

    // Remove favorite #1 (which is currently selected for comparison)
    fireEvent.click(screen.getByTestId("favorites-remove-1"));
    await settle();

    // Slot must be freed immediately so listing #5 can be compared
    expect(screen.getByTestId("favorites-compare-toggle-5")).not.toBeDisabled();
  });
});
