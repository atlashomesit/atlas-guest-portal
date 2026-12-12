import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import SharedWishlistBoard from "../SharedWishlistBoard";
import FavoritesPage from "../../../pages/FavoritesPage";
import { settle } from "../../../test/settle";

vi.mock("../../../components/SEO", () => ({ default: () => null }));
vi.mock("../../../contexts/GuestAuthContext", () => ({
  useGuestAuth: () => ({ auth: { isAuthenticated: false }, isLoading: false }),
}));
vi.mock("../../../contexts/CurrencyContext", () => ({
  useCurrency: () => ({
    currency: "INR",
    format: (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`,
    formatINR: (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`,
    isConverted: false,
  }),
}));
vi.mock("../../../hooks/useDailyPricingSummary", () => ({
  useDailyPricingSummary: () => ({ getListingPricing: () => null }),
}));
vi.mock("../../../hooks/useTenantProcessingFee", () => ({
  useTenantProcessingFee: () => 0,
}));
vi.mock("../../../api/listingClient", () => ({
  fetchPublicListings: vi.fn(async () => [
    { id: 101, name: "Coffee Estate Villa", propertyName: "Hillside", baseNightlyRate: 6500, tenantSlug: "hillside" },
  ]),
}));

describe("MKT-123: SharedWishlistsController <-> guest-portal contract", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  test("FavoritesPage reads boardToken from 201 POST /api/public/wishlists and never falls back to localStorage", async () => {
    window.localStorage.setItem("atlas_favorites_v1", JSON.stringify([101]));
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    Object.defineProperty(navigator, "share", {
      value: undefined,
      configurable: true,
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes("/api/public/wishlists") && String(init?.method).toUpperCase() === "POST") {
        // Server returns boardToken (canonical) without needing local fallback
        return new Response(
          JSON.stringify({
            boardToken: "board_test_share_123",
            title: "Hillside shortlist",
            listingIds: [101],
          }),
          { status: 201, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ items: [], total: 0 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    render(
      <MemoryRouter initialEntries={["/favorites"]}>
        <FavoritesPage />
      </MemoryRouter>,
    );
    await settle();
    await settle();

    fireEvent.click(screen.getByRole("button", { name: /Share wishlist/i }));
    await settle();
    await settle();

    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining("/api/public/wishlists"),
      expect.objectContaining({ method: "POST" }),
    );
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining("board=board_test_share_123"),
    );
    // Must not have fallen back to local trip wishlists storage
    expect(window.localStorage.getItem("atlas_trip_wishlists_v1")).toBeNull();
  });

  test("SharedWishlistBoard renders server items[] on a fresh device, posts voterKey to /vote, and posts body to /notes", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || "GET").toUpperCase();
      if (url.includes("/api/public/wishlists/tok_sql_123") && method === "GET") {
        return new Response(
          JSON.stringify({
            boardToken: "tok_sql_123",
            token: "tok_sql_123",
            title: "Goa Reunion",
            listingIds: [202],
            items: [
              {
                listingId: 202,
                title: "Sunset Pool Villa",
                tenantSlug: "goa-stays",
                coverPhotoUrl: "https://cdn.example.com/villa.jpg",
                baseNightlyRate: 9500,
                city: "Assagao",
                voteCount: 4,
                viewerVoted: false,
                notes: [
                  { id: "n1", authorName: "Meera", body: "Great pool for kids!", text: "Great pool for kids!" },
                ],
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("/api/public/wishlists/tok_sql_123/vote") && !url.includes("/votes") && method === "POST") {
        const payload = JSON.parse(String(init?.body));
        expect(payload.voterKey).toBeTruthy();
        expect(payload.listingId).toBe(202);
        return new Response(
          JSON.stringify({ voted: true, viewerVoted: true, count: 5, voteCount: 5 }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("/api/public/wishlists/tok_sql_123/notes") && method === "POST") {
        const payload = JSON.parse(String(init?.body));
        expect(payload.body).toBe("Love the lawn!");
        expect(payload.listingId).toBe(202);
        return new Response(
          JSON.stringify({ id: "n2", listingId: 202, authorName: "Kiran", body: "Love the lawn!", text: "Love the lawn!" }),
          { status: 201, headers: { "content-type": "application/json" } },
        );
      }
      return new Response("{}", { status: 404 });
    });

    // Empty listingsById simulates friend opening link on a brand new device with empty localStorage
    render(
      <MemoryRouter>
        <SharedWishlistBoard
          boardToken="tok_sql_123"
          listingsById={new Map()}
          defaultVisitorName="Kiran"
        />
      </MemoryRouter>,
    );

    await settle();
    await settle();

    // Renders full card metadata from server items[] even with empty listingsById
    expect(screen.getByTestId("shared-wishlist-board")).toHaveTextContent("Goa Reunion");
    expect(screen.getByTestId("shared-wishlist-card-202")).toHaveTextContent("Sunset Pool Villa");
    expect(screen.getByTestId("wishlist-vote-count-202")).toHaveTextContent("4");

    // GET request passed voterKey query param
    const getCall = fetchSpy.mock.calls.find(
      ([u, init]) => String(u).includes("/api/public/wishlists/tok_sql_123") && (!init?.method || String(init.method).toUpperCase() === "GET"),
    );
    expect(String(getCall![0])).toContain("voterKey=");

    // Toggle vote hits /vote (singular) with voterKey
    fireEvent.click(screen.getByTestId("wishlist-vote-btn-202"));
    await settle();
    expect(screen.getByTestId("wishlist-vote-count-202")).toHaveTextContent("5");
    expect(
      fetchSpy.mock.calls.some(([u, init]) =>
        String(u).endsWith("/api/public/wishlists/tok_sql_123/vote") && String(init?.method).toUpperCase() === "POST",
      ),
    ).toBe(true);

    // Post note sends body + text
    fireEvent.click(screen.getByTestId("wishlist-notes-toggle-202"));
    expect(screen.getByTestId("wishlist-notes-panel-202")).toHaveTextContent("Great pool for kids!");
    fireEvent.change(screen.getByTestId("wishlist-note-input-202"), { target: { value: "Love the lawn!" } });
    fireEvent.click(screen.getByTestId("wishlist-note-submit-202"));
    await settle();
    expect(screen.getByTestId("wishlist-notes-panel-202")).toHaveTextContent("Love the lawn!");
  });
});
