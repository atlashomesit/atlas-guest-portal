import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { CurrencyProvider } from "@/contexts/CurrencyContext";
import { appendActiveTenantQuery } from "@/utils/navigation";
import PropertyQaSection from "@/components/property/PropertyQaSection";
import HomePage_Locations from "./HomePage_Locations";
import { settle } from "@/test/settle";

vi.mock("@/contexts/ListingPhotosContext", () => ({
  useListingPhotosFromApi: () => ({ getUrlsForListingId: () => undefined }),
}));
vi.mock("@/hooks/useTenantListings", () => ({
  useTenantListings: () => ({
    listings: [{ id: 2417, title: "QA Fixture Beach Villa", subtitle: "Oceanfront villa", featured: false }],
    properties: [
      {
        id: 2417,
        listingId: 2417,
        propertyName: "QA Fixture Beach Villa",
        property_name: "QA Fixture Beach Villa",
        property_img: ["https://cdn.example/villa.jpg"],
        maxGuests: 6,
      },
    ],
    state: "success",
    fetchErrorMessage: null,
    refetch: vi.fn(),
  }),
}));
vi.mock("@/api/availabilitySummaryClient", () => ({
  fetchAvailabilitySummary: vi.fn().mockResolvedValue({}),
}));
vi.mock("@/hooks/useMarketplaceCardPrices", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/useMarketplaceCardPrices")>();
  return {
    ...actual,
    useMarketplaceCardPrices: () => new Map(),
  };
});

describe("GUEST-174: ?tenant= link preservation and 404 /qa guard", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("appendActiveTenantQuery preserves ?tenant= and ?brand= without duplicating params", () => {
    expect(appendActiveTenantQuery("/homes/qa-fixture-beach-villa/2417", "?tenant=qa-fixture-vacation")).toBe(
      "/homes/qa-fixture-beach-villa/2417?tenant=qa-fixture-vacation",
    );
    expect(
      appendActiveTenantQuery(
        "/homes/qa-fixture-beach-villa/2417?checkIn=2026-12-20",
        "?tenant=qa-fixture-vacation&brand=atlastays",
      ),
    ).toBe("/homes/qa-fixture-beach-villa/2417?checkIn=2026-12-20&tenant=qa-fixture-vacation&brand=atlastays");
    expect(
      appendActiveTenantQuery(
        "/homes/qa-fixture-beach-villa/2417?tenant=already-set",
        "?tenant=qa-fixture-vacation",
      ),
    ).toBe("/homes/qa-fixture-beach-villa/2417?tenant=already-set");
  });

  it("preserves ?tenant=qa-fixture-vacation on home card links at 393px", () => {
    Object.defineProperty(window, "innerWidth", { value: 393, configurable: true });
    render(
      <MemoryRouter initialEntries={["/?tenant=qa-fixture-vacation&guests=4"]}>
        <CurrencyProvider>
          <Routes>
            <Route path="/" element={<HomePage_Locations />} />
          </Routes>
        </CurrencyProvider>
      </MemoryRouter>,
    );

    const cardLink = screen.getByRole("link", { name: /QA Fixture Beach Villa/i });
    const href = cardLink.getAttribute("href") ?? "";
    expect(href).toContain("/homes/qa-fixture-beach-villa/2417?");
    expect(href).toContain("tenant=qa-fixture-vacation");
    expect(href).toContain("guests=4");
  });

  it("PropertyQaSection treats 404 from /api/public/listings/{id}/qa as clean empty list []", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: "Not found" }), {
        status: 404,
        headers: { "content-type": "application/json" },
      }),
    );

    render(<PropertyQaSection listingId={2417} tenantSlug="qa-fixture-vacation" />);
    await settle();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toContain("/api/public/listings/2417/qa");
    expect((init?.headers as Record<string, string>)["X-Tenant-Slug"]).toBe("qa-fixture-vacation");
    expect(screen.getByTestId("property-qa-section")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
