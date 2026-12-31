import fs from "node:fs";
import path from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CurrencyProvider } from "@/contexts/CurrencyContext";
import { BookingProvider } from "@/contexts/BookingContext";
import type { PublicListing } from "@/api/listingClient";
import { settle } from "@/test/settle";
import { _resetTenantContextForTests, _setTenantContextForTests } from "@/tenant/tenantContext";
import { _resetTenantResolutionForTests } from "@/tenant/tenantResolver";
import { resetCookieConsent } from "@/utils/cookieConsent";
import { observeElementResize } from "@/utils/safeResizeObserver";

vi.mock("@/api/listingClient", () => ({
  fetchPublicListings: vi.fn(),
}));

vi.mock("@/api/client", () => ({
  buildApiUrl: (p: string) => `https://api.test${p}`,
  getApiHeaders: () => ({}),
}));

vi.mock("@/hooks/useMarketplaceCardPrices", () => ({
  useMarketplaceCardPrices: (items: { id: number }[]) =>
    new Map(
      items.map((i) => [
        i.id,
        {
          status: "ready" as const,
          display: { standardNightly: null, realNightly: 3200, savingsPercent: 0, total: 3200, nights: 1 },
        },
      ]),
    ),
  toMarketplaceDateOnly: () => null,
  marketplaceStayNights: () => null,
}));

vi.mock("@/api/availabilitySummaryClient", () => ({
  fetchAvailabilitySummary: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/utils/analytics", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/utils/analytics")>();
  return { ...actual, trackEvent: vi.fn() };
});

import { fetchPublicListings } from "@/api/listingClient";
import * as useTenantListingsModule from "@/hooks/useTenantListings";
import AtlasOnlyCityLanding from "@/pages/AtlasOnlyCityLanding";
import Navbar from "@/components/commonComponents/navbar/Navbar";
import CookieConsentBanner from "@/components/CookieConsentBanner";
import HomePage_Locations from "@/components/homepage_components/homepage_locations/HomePage_Locations";
import ListingCard from "@/components/apartments/ListingCard";
import OptimizedImage from "@/components/ui/OptimizedImage";

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="router-pathname">{location.pathname}</div>;
}

const showcaseOtherCityListings: PublicListing[] = [
  {
    id: 901,
    maxGuests: 4,
    propertyName: "Pink Haveli Jaipur",
    propertyAddress: "Bani Park, Jaipur, Rajasthan",
    city: "Jaipur",
    name: "Courtyard Suite",
    displayName: "Courtyard Suite",
    baseNightlyRate: 4800,
    photoUrls: ["https://cdn.example.com/jaipur-1.jpg"],
    coverPhotoUrl: "https://cdn.example.com/jaipur-1.jpg",
  },
  {
    id: 902,
    maxGuests: 6,
    propertyName: "Anjuna Palm Villa",
    propertyAddress: "Anjuna, North Goa, India",
    city: "Goa",
    name: "Pool Villa",
    displayName: "Pool Villa",
    baseNightlyRate: 7200,
    photoUrls: ["https://cdn.example.com/goa-1.jpg"],
    coverPhotoUrl: "https://cdn.example.com/goa-1.jpg",
  },
  {
    id: 903,
    maxGuests: 4,
    propertyName: "Misty Estate",
    propertyAddress: "Madikeri, Karnataka",
    city: "Madikeri",
    name: "Coffee View Cottage",
    displayName: "Coffee View Cottage",
    baseNightlyRate: 5100,
    photoUrls: ["https://cdn.example.com/madikeri-1.jpg"],
    coverPhotoUrl: "https://cdn.example.com/madikeri-1.jpg",
  },
  {
    id: 904,
    maxGuests: 2,
    propertyName: "Lake Pichola Retreat",
    propertyAddress: "Old City, Udaipur, Rajasthan",
    city: "Udaipur",
    name: "Lakeview Room",
    displayName: "Lakeview Room",
    baseNightlyRate: 4300,
    photoUrls: ["https://cdn.example.com/udaipur-1.jpg"],
    coverPhotoUrl: "https://cdn.example.com/udaipur-1.jpg",
  },
];

const hyderabadListing: PublicListing = {
  id: 905,
  maxGuests: 4,
  propertyName: "Deccan Terrace Home",
  propertyAddress: "Road No. 12, Jubilee Hills",
  city: "Hyderabad",
  name: "Terrace 2BHK",
  displayName: "Terrace 2BHK",
  baseNightlyRate: 3900,
  photoUrls: ["https://cdn.example.com/hyd-1.jpg"],
  coverPhotoUrl: "https://cdn.example.com/hyd-1.jpg",
};

describe("GUEST-217 — /homestays-in-hyderabad route honesty, ResizeObserver loop fix, and card image dimensions", () => {
  let originalResizeObserver: typeof globalThis.ResizeObserver;

  beforeEach(() => {
    originalResizeObserver = globalThis.ResizeObserver;
    _resetTenantContextForTests();
    _resetTenantResolutionForTests();
    resetCookieConsent();
    window.sessionStorage.clear();
    document.documentElement.style.removeProperty("--measured-nav-height");
    document.documentElement.style.removeProperty("--atlas-cookie-bar-h");
    vi.mocked(fetchPublicListings).mockReset();
  });

  afterEach(() => {
    cleanup();
    globalThis.ResizeObserver = originalResizeObserver;
    _resetTenantContextForTests();
    _resetTenantResolutionForTests();
    window.sessionStorage.clear();
    document.documentElement.style.removeProperty("--measured-nav-height");
    document.documentElement.style.removeProperty("--atlas-cookie-bar-h");
    vi.restoreAllMocks();
  });

  describe("1. /homestays-in-hyderabad without silent redirect to /", () => {
    it("stays on /homestays-in-hyderabad and renders an honest empty-city view with available location links when a showcase tenant has 0 Hyderabad listings", async () => {
      _setTenantContextForTests({
        slug: "atlas-showcase",
        name: "Atlas Showcase",
        brandName: "Atlas Showcase",
        isInternal: true,
        isMarketplaceRoot: false,
      });
      vi.mocked(fetchPublicListings).mockResolvedValue(showcaseOtherCityListings);

      render(
        <MemoryRouter initialEntries={["/homestays-in-hyderabad"]}>
          <CurrencyProvider>
            <BookingProvider>
              <LocationProbe />
              <Routes>
                <Route path="/homestays-in-hyderabad" element={<AtlasOnlyCityLanding citySlug="hyderabad" />} />
                <Route path="/" element={<div data-testid="unfiltered-homepage">Unfiltered Homepage</div>} />
              </Routes>
            </BookingProvider>
          </CurrencyProvider>
        </MemoryRouter>,
      );

      await settle();

      // Must NOT silently redirect to /
      expect(screen.getByTestId("router-pathname")).toHaveTextContent("/homestays-in-hyderabad");
      expect(screen.queryByTestId("unfiltered-homepage")).toBeNull();

      // Must NOT dump unrelated multi-city listings onto the Hyderabad page
      expect(screen.queryByTestId("city-landing-listings")).toBeNull();
      expect(screen.queryByText(/Courtyard Suite/i)).toBeNull();
      expect(screen.queryByText(/Pool Villa/i)).toBeNull();

      // Must NOT leak Atlas's hardcoded KPHB / HITECity editorial guide onto a non-Atlas showcase
      expect(screen.queryByTestId("city-landing-guide")).toBeNull();

      // Must render honest empty-city copy + clickable links to real available locations
      expect(screen.getByRole("heading", { level: 1, name: /Homestays in Hyderabad/i })).toBeInTheDocument();
      const emptyBox = screen.getByTestId("city-landing-empty");
      expect(emptyBox.textContent).toMatch(/No homestays listed in Hyderabad on Atlas Showcase yet/i);

      const locations = screen.getByTestId("city-landing-available-locations");
      const goaLink = within(locations).getByTestId("city-landing-location-link-goa");
      expect(goaLink).toHaveAttribute("href", "/homestays-in-goa");
      const jaipurLink = within(locations).getByTestId("city-landing-location-link-jaipur");
      expect(jaipurLink).toHaveAttribute("href", "/search?city=Jaipur");
      const udaipurLink = within(locations).getByTestId("city-landing-location-link-udaipur");
      expect(udaipurLink).toHaveAttribute("href", "/search?city=Udaipur");

      expect(screen.getByTestId("city-landing-browse-all-homes")).toHaveAttribute("href", "/");
    });

    it("renders ONLY matching Hyderabad listings when a multi-city tenant has Hyderabad supply (without redirecting to /)", async () => {
      _setTenantContextForTests({
        slug: "atlas-showcase",
        name: "Atlas Showcase",
        brandName: "Atlas Showcase",
        isInternal: true,
        isMarketplaceRoot: false,
      });
      vi.mocked(fetchPublicListings).mockResolvedValue([
        ...showcaseOtherCityListings,
        hyderabadListing,
      ]);

      render(
        <MemoryRouter initialEntries={["/homestays-in-hyderabad"]}>
          <CurrencyProvider>
            <BookingProvider>
              <LocationProbe />
              <Routes>
                <Route path="/homestays-in-hyderabad" element={<AtlasOnlyCityLanding citySlug="hyderabad" />} />
                <Route path="/" element={<div data-testid="unfiltered-homepage">Unfiltered Homepage</div>} />
              </Routes>
            </BookingProvider>
          </CurrencyProvider>
        </MemoryRouter>,
      );

      await settle();

      expect(screen.getByTestId("router-pathname")).toHaveTextContent("/homestays-in-hyderabad");
      expect(screen.queryByTestId("unfiltered-homepage")).toBeNull();
      expect(screen.queryByTestId("city-landing-empty")).toBeNull();

      const grid = screen.getByTestId("city-landing-listings");
      expect(within(grid).getByText(/Terrace 2BHK/i)).toBeInTheDocument();
      expect(within(grid).queryByText(/Courtyard Suite/i)).toBeNull();
      expect(within(grid).queryByText(/Pool Villa/i)).toBeNull();
      // White-label / showcase keeps Atlas editorial prose omitted
      expect(screen.queryByTestId("city-landing-guide")).toBeNull();
    });

    it("keeps full Atlas editorial guide and Hyderabad listings on the Atlas single-city tenant", async () => {
      _setTenantContextForTests({
        slug: "atlas",
        name: "Atlas Homes",
        brandName: "Atlas Homes",
        isMarketplaceRoot: true,
      });
      vi.mocked(fetchPublicListings).mockResolvedValue([hyderabadListing]);

      render(
        <MemoryRouter initialEntries={["/homestays-in-hyderabad"]}>
          <CurrencyProvider>
            <BookingProvider>
              <AtlasOnlyCityLanding citySlug="hyderabad" />
            </BookingProvider>
          </CurrencyProvider>
        </MemoryRouter>,
      );

      await settle();

      expect(screen.getByTestId("city-landing-listings")).toBeInTheDocument();
      expect(screen.getByText(/Terrace 2BHK/i)).toBeInTheDocument();
      expect(screen.getByTestId("city-landing-guide")).toBeInTheDocument();
    });
  });

  describe("2. ResizeObserver rAF coalescing (eliminates synchronous ResizeObserver loop)", () => {
    it("observeElementResize coalesces burst ResizeObserver ticks onto a single requestAnimationFrame and cancels on cleanup", () => {
      const roCallbacks: ResizeObserverCallback[] = [];
      const disconnectSpy = vi.fn();
      class MockRO implements ResizeObserver {
        constructor(cb: ResizeObserverCallback) {
          roCallbacks.push(cb);
        }
        observe() {}
        unobserve() {}
        disconnect() {
          disconnectSpy();
        }
      }
      globalThis.ResizeObserver = MockRO as unknown as typeof ResizeObserver;

      const rafQueue = new Map<number, FrameRequestCallback>();
      let nextId = 1;
      const rafSpy = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
        const id = nextId++;
        rafQueue.set(id, cb);
        return id;
      });
      const cafSpy = vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
        rafQueue.delete(id);
      });

      const el = document.createElement("div");
      const handler = vi.fn();
      const stop = observeElementResize(el, handler);

      // Fire 3 rapid ResizeObserver callbacks in the same frame
      roCallbacks[0]([], {} as ResizeObserver);
      roCallbacks[0]([], {} as ResizeObserver);
      roCallbacks[0]([], {} as ResizeObserver);

      // Zero synchronous invocations during ResizeObserver delivery turn
      expect(handler).toHaveBeenCalledTimes(0);
      expect(rafSpy).toHaveBeenCalledTimes(1);

      // Flush animation frame -> invoked exactly once
      for (const cb of [...rafQueue.values()]) cb(16);
      rafQueue.clear();
      expect(handler).toHaveBeenCalledTimes(1);

      // Queue another callback, then disconnect before the frame runs
      roCallbacks[0]([], {} as ResizeObserver);
      expect(rafQueue.size).toBe(1);
      stop();
      expect(disconnectSpy).toHaveBeenCalledTimes(1);
      expect(cafSpy).toHaveBeenCalledTimes(1);
      expect(rafQueue.size).toBe(0);
    });

    it("Navbar and CookieConsentBanner do not mutate :root synchronously inside ResizeObserver callbacks", () => {
      const roCallbacks: ResizeObserverCallback[] = [];
      class MockRO implements ResizeObserver {
        constructor(cb: ResizeObserverCallback) {
          roCallbacks.push(cb);
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      }
      globalThis.ResizeObserver = MockRO as unknown as typeof ResizeObserver;

      const rafQueue: FrameRequestCallback[] = [];
      vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
        rafQueue.push(cb);
        return rafQueue.length;
      });
      vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

      let barHeight = 80;
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        if (this.getAttribute("data-testid") === "navbar-topbar") {
          return { top: 0, left: 0, right: 1280, bottom: barHeight, width: 1280, height: barHeight, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
        }
        if (this.getAttribute("data-testid") === "cookie-consent-banner") {
          return { top: 0, left: 0, right: 1280, bottom: barHeight, width: 1280, height: barHeight, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
        }
        return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
      });

      render(
        <MemoryRouter initialEntries={["/"]}>
          <CurrencyProvider>
            <BookingProvider>
              <Navbar />
              <CookieConsentBanner />
            </BookingProvider>
          </CurrencyProvider>
        </MemoryRouter>,
      );

      // Initial mount publishes immediately
      expect(document.documentElement.style.getPropertyValue("--measured-nav-height")).toBe("80px");

      // Change heights and trigger ResizeObserver synchronously
      barHeight = 96;
      act(() => {
        for (const cb of roCallbacks) {
          cb([], {} as ResizeObserver);
        }
      });

      // Must NOT have mutated :root synchronously during the ResizeObserver callback
      expect(document.documentElement.style.getPropertyValue("--measured-nav-height")).toBe("80px");

      // Once the scheduled animation frame flushes, :root updates cleanly
      act(() => {
        while (rafQueue.length > 0) {
          rafQueue.shift()?.(16);
        }
      });
      expect(document.documentElement.style.getPropertyValue("--measured-nav-height")).toBe("96px");
    });
  });

  describe("3. Home card & gallery images have deterministic aspect-ratio containers and graceful fallbacks", () => {
    it("renders explicit intrinsic width/height on below-fold HomePage_Locations cards and falls back gracefully on image error", async () => {
      const fiveListings = [1, 2, 3, 4, 5].map((n) => ({
        id: String(100 + n),
        title: `Showcase Home ${n}`,
        subtitle: "Spacious private stay",
        featured: false,
      }));
      const fiveProps = [1, 2, 3, 4, 5].map((n) => ({
        id: 100 + n,
        listingId: 100 + n,
        property_name: `Showcase Home ${n}`,
        property_location: "Jaipur",
        property_img: [`https://cdn.example.com/broken-${n}.jpg`],
      }));
      vi.spyOn(useTenantListingsModule, "useTenantListings").mockReturnValue({
        listings: fiveListings as never,
        properties: fiveProps as never,
        state: "success",
        fetchErrorMessage: null,
        refetch: vi.fn(),
      });

      const { container } = render(
        <CurrencyProvider>
          <MemoryRouter initialEntries={["/"]}>
            <HomePage_Locations />
          </MemoryRouter>
        </CurrencyProvider>,
      );

      await settle();

      const imgs = Array.from(container.querySelectorAll("img.ahv2-card-photo")) as HTMLImageElement[];
      expect(imgs).toHaveLength(5);

      // Below-fold lazy card (index 3 / 4th card) must still carry explicit non-zero intrinsic dimensions
      const belowFoldImg = imgs[3];
      expect(belowFoldImg.getAttribute("loading")).toBe("lazy");
      expect(Number(belowFoldImg.getAttribute("width"))).toBeGreaterThan(0);
      expect(Number(belowFoldImg.getAttribute("height"))).toBeGreaterThan(0);

      // When primary external image fails, OptimizedImage falls back cleanly to local design artwork
      fireEvent.error(belowFoldImg);
      const updatedImg = container.querySelectorAll("img.ahv2-card-photo")[3] as HTMLImageElement;
      expect(updatedImg).toBeTruthy();
      expect(updatedImg.getAttribute("src")).toMatch(/^\/images\/stay-design-/);

      // Verify atlas-home-v2.css pins deterministic 4:3 container + full-bleed inner wrapper
      const css = fs.readFileSync(
        path.resolve(__dirname, "../components/homepage_components/atlas-home-v2.css"),
        "utf8",
      );
      expect(css).toMatch(/\.ahv2-card-photo-wrap\s*\{[^}]*aspect-ratio:\s*4\s*\/\s*3/s);
      expect(css).toMatch(/\.ahv2-card-photo-wrap\s*\{[^}]*width:\s*100%/s);
      expect(css).toMatch(/\.ahv2-card-photo-inner\s*\{[^}]*width:\s*100%[^}]*height:\s*100%/s);
    });

    it("ListingCard renders deterministic aspect-ratio container, full-width OptimizedImage wrapper, and graceful fallback", () => {
      const { container } = render(
        <MemoryRouter>
          <CurrencyProvider>
            <BookingProvider>
              <ListingCard
                id="501"
                name="Garden Suite"
                location="Goa"
                image="https://cdn.example.com/broken-card.jpg"
                price={4500}
                rating={4.8}
                reviews={12}
                propertyType="Homestay"
                guests={4}
                petFriendly={false}
                href="/homes/garden-suite/501"
              />
            </BookingProvider>
          </CurrencyProvider>
        </MemoryRouter>,
      );

      const imageLink = container.querySelector("a[href='/homes/garden-suite/501']") as HTMLAnchorElement;
      expect(imageLink.className).toContain("block");
      expect(imageLink.className).toContain("aspect-[4/3]");

      const img = imageLink.querySelector("img") as HTMLImageElement;
      expect(img).not.toBeNull();
      expect(Number(img.getAttribute("width"))).toBeGreaterThan(0);
      expect(Number(img.getAttribute("height"))).toBeGreaterThan(0);
      expect(img.parentElement?.className).toContain("w-full");
      expect(img.parentElement?.className).toContain("h-full");

      // Broken primary URL falls back to local design image instead of collapsing to 0x0
      fireEvent.error(img);
      const fallbackImg = imageLink.querySelector("img") as HTMLImageElement;
      expect(fallbackImg?.getAttribute("src")).toMatch(/^\/images\/stay-design-/);
    });

    it("OptimizedImage placeholder preserves h-full w-full when all image candidates fail", () => {
      const { container } = render(
        <OptimizedImage
          src=""
          alt="Missing photo"
          className="object-cover"
          wrapperClassName="aspect-[4/3]"
        />,
      );

      const placeholder = screen.getByTestId("optimized-image-fallback");
      expect(placeholder.className).toContain("h-full");
      expect(placeholder.className).toContain("w-full");
      expect(container.querySelector("img")).toBeNull();
    });
  });
});
