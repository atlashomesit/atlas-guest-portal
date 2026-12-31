/** Founder-approved proposals, bundle p1-g1: the new place, order or fold on a phone, and the old layout on a laptop. */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PhoneFold } from "@/components/booking/PhoneFold";
import { PhoneStickyAction } from "@/components/booking/PhoneStickyAction";
import SearchResultsMap from "@/components/search/SearchResultsMap";
import { STICKY_BAR_OFFSET_VAR } from "@/components/property/propertyHelpEvents";
import { BookingProvider } from "@/contexts/BookingContext";
import { CurrencyProvider } from "@/contexts/CurrencyContext";
import { GuestAuthContext } from "@/contexts/GuestAuthContext";
import { istInstantFromCalendarDate } from "@/utils/date";
import BookingConfirmationPage from "./BookingConfirmationPage";
import FavoritesPage from "./FavoritesPage";
import MyBookingsPage from "./MyBookingsPage";
import SearchPage from "./SearchPage";
import SelfCheckIn from "./SelfCheckIn";
import en from "../i18n/locales/en.json";
import GuestDetailsPage from "./booking/GuestDetailsPage";
import { settle } from "../test/settle";

vi.mock("@/runtime-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime-config")>()),
  getApiBaseUrl: () => "https://api.example.com",
  getGlobalDiscountPercent: () => 0,
}));
vi.mock("@/components/SEO", () => ({ default: () => null }));
vi.mock("@/components/map/MultiPinMap", () => ({ default: () => null }));
vi.mock("@/components/ReviewSummary", () => ({ default: () => null }));
vi.mock("@/components/ui/OptimizedImage", () => ({ default: () => null }));
vi.mock("@/utils/marketplaceListingCover", () => ({ enrichMarketplaceCoverItems: async <T,>(items: T[]) => items }));
vi.mock("@/lib/events", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/events")>()), track: vi.fn() }));
vi.mock("react-leaflet", () => ({
  MapContainer: () => null, Marker: () => null, Popup: () => null, TileLayer: () => null,
  useMap: () => ({ fitBounds: vi.fn(), setView: vi.fn() }),
}));
vi.mock("react-leaflet-cluster", () => ({ default: () => null }));

window.HTMLElement.prototype.scrollIntoView = vi.fn();

function onPhone(phone: boolean) {
  vi.mocked(window.matchMedia).mockImplementation((query: string) => ({
    matches: phone && query === "(max-width: 639px)",
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }) as unknown as MediaQueryList);
}

/** Answers every request from the first matching URL part; anything else gets an empty object. */
function serve(answers: Array<[string, unknown]>) {
  vi.stubGlobal("fetch", vi.fn(async (input: unknown) => {
    const url = String(input);
    const hit = answers.find(([part]) => url.includes(part));
    return new Response(JSON.stringify(hit ? hit[1] : {}), { status: 200, headers: { "content-type": "application/json" } });
  }));
}

const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  onPhone(false);
  window.history.replaceState({}, "", "/");
});

describe("P16/P29 checkout: the form before the perks card", () => {
  async function show() {
    window.sessionStorage.setItem("atlas_guest_checkout_hold", JSON.stringify({
      savedAt: Date.now(),
      holdListingId: 637,
      holdPropertySlug: "grove-co",
      holdUnitSlug: "penthouse",
      holdListingName: "Penthouse Suite",
      checkIn: istInstantFromCalendarDate(new Date(2027, 9, 20)).toISOString(),
      checkOut: istInstantFromCalendarDate(new Date(2027, 9, 21)).toISOString(),
      guests: 2,
    }));
    serve([]);
    render(
      <MemoryRouter initialEntries={["/book/grove-co/penthouse/details"]}>
        <BookingProvider><GuestDetailsPage /></BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    return { name: screen.getByTestId("guest-booking-name"), perks: screen.getByTestId("book-direct-perks") };
  }

  it("phone: the card follows the form", async () => {
    onPhone(true);
    const { name, perks } = await show();
    expect(before(name, perks)).toBe(true);
  });

  it("laptop: the card stays above the form", async () => {
    const { name, perks } = await show();
    expect(before(perks, name)).toBe(true);
  });
});

describe("P30 booking page: check-in first, optional forms fold", () => {
  async function show() {
    serve([
      ["/api/guest/bookings/101/summary", {
        bookingId: 101, bookingRef: "BK-101", listingId: 777, guestId: 3001, guestName: "Test Guest",
        propertyName: "Atlas Stay", listingName: "Atlas Stay", checkinDate: "2099-05-12", checkoutDate: "2099-05-14",
        nights: 2, status: "Confirmed", propertyAddress: "Somewhere", propertyPhone: "+910000000000",
        checkinInstructions: "Front desk", currency: "INR", totalAmount: 5000, wifiVisible: false, maxGuests: 4,
      }],
      ["/modification-requests", []],
      ["/add-ons", []],
    ]);
    render(
      <MemoryRouter initialEntries={["/booking/101?t=test-token"]}>
        <Routes><Route path="/booking/:bookingId" element={<BookingConfirmationPage />} /></Routes>
      </MemoryRouter>,
    );
    await settle();
  }

  it("phone: the arrival hub is ordered ahead of the stay facts, and the four forms are closed rows", async () => {
    onPhone(true);
    await show();
    expect(screen.getByTestId("stay-arrival-hub").className).toContain("max-sm:order-[-4]");
    expect(screen.getByTestId("confirmation-checkin").closest("[class*='max-sm:order-[-3]']")).not.toBeNull();
    for (const id of ["fold-co-travellers", "fold-luggage", "fold-extra-guest", "fold-special-requests"]) {
      expect(within(screen.getByTestId(id)).getAllByRole("button")[0]).toHaveAttribute("aria-expanded", "false");
    }
    expect(screen.getByTestId("fold-co-travellers")).toHaveTextContent("0/3");
    for (const id of ["fold-co-travellers", "fold-luggage", "fold-extra-guest"]) {
      const heading = screen.getByTestId(id).querySelector("[data-fold-heading]");
      expect(heading?.closest("[class*='[data-fold-heading]]:hidden']")).not.toBeNull();
    }
  });

  it("laptop: no fold rows", async () => {
    await show();
    expect(within(screen.getByTestId("fold-luggage")).queryByRole("button", { expanded: false })).toBeNull();
    expect(screen.getByTestId("luggage-request-card").parentElement).not.toHaveClass("hidden");
  });

  it("a row holding typed text or an error does not close", () => {
    onPhone(true);
    const { rerender } = render(<PhoneFold title="Row" testId="fold"><input aria-label="field" /></PhoneFold>);
    const row = screen.getByRole("button", { name: "Row" });
    fireEvent.click(row);
    fireEvent.input(screen.getByLabelText("field"), { target: { value: "typed" } });
    fireEvent.click(row);
    expect(row).toHaveAttribute("aria-expanded", "true");
    fireEvent.input(screen.getByLabelText("field"), { target: { value: "" } });
    fireEvent.click(row);
    expect(row).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(row);
    rerender(<PhoneFold title="Row" testId="fold"><p role="alert">bad</p></PhoneFold>);
    fireEvent.click(row);
    expect(row).toHaveAttribute("aria-expanded", "true");
  });
});

describe("P30 rows open on a late error", () => {
  it("a closed row opens when an error appears inside it", async () => {
    onPhone(true);
    const { rerender } = render(<PhoneFold title="Row" testId="fold"><span>form</span></PhoneFold>);
    const row = screen.getByRole("button", { name: "Row" });
    expect(row).toHaveAttribute("aria-expanded", "false");
    rerender(<PhoneFold title="Row" testId="fold"><p role="alert">could not save</p></PhoneFold>);
    await settle();
    expect(row).toHaveAttribute("aria-expanded", "true");
  });
});

describe("P32 self check-in: Continue stays in view", () => {
  const show = (go: () => void) => render(<PhoneStickyAction><button type="button" onClick={go} disabled={false}>Continue</button></PhoneStickyAction>);

  it("phone: fixed bar, same handler, height published for the cookie banner and chat button", () => {
    onPhone(true);
    const go = vi.fn();
    const { unmount } = show(go);
    expect(screen.getByTestId("phone-sticky-action")).toHaveClass("fixed", "bottom-0");
    expect(document.body.style.getPropertyValue(STICKY_BAR_OFFSET_VAR)).toBe("0px");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(go).toHaveBeenCalledTimes(1);
    unmount();
    expect(document.body.style.getPropertyValue(STICKY_BAR_OFFSET_VAR)).toBe("");
  });

  it("phone: an error raised off screen is scrolled into view", () => {
    onPhone(true);
    vi.useFakeTimers();
    const scroll = vi.mocked(window.HTMLElement.prototype.scrollIntoView);
    scroll.mockClear();
    const rect = vi.spyOn(window.HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ top: -200, bottom: -180, height: 20 } as DOMRect);
    const Step = () => {
      const [error, setError] = useState("");
      return (
        <div className="rounded-2xl">
          {error && <p role="alert">{error}</p>}
          <PhoneStickyAction><button type="button" onClick={() => setError("Enter the guest count")}>Continue</button></PhoneStickyAction>
        </div>
      );
    };
    render(<Step />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    act(() => { vi.runAllTimers(); });
    expect(scroll).toHaveBeenCalledTimes(1);
    rect.mockRestore();
    vi.useRealTimers();
  });

  it("laptop: the wrapper draws no box", () => {
    show(vi.fn());
    expect(screen.getByTestId("phone-sticky-action")).toHaveClass("contents");
    expect(screen.getByTestId("phone-sticky-action")).not.toHaveClass("fixed");
  });
});

describe("P32 self check-in summary: the DPDP notice travels with Continue", () => {
  async function show() {
    serve([
      ["/upgrade-offers", []],
      ["/api/public/checkin/", { bookingId: 1, bookingRef: "REF-1", listingName: "Room", propertyBrandName: "Test Stay", propertyAddress: "Road", checkinDate: "2099-01-01", checkoutDate: "2099-01-03", checkinTime: "14:00", checkoutTime: "11:00", houseRulesText: "No smoking.", guestCount: 2, guestName: "Test Guest" }],
    ]);
    render(
      <MemoryRouter initialEntries={["/check-in/REF-1?t=tok"]}>
        <Routes><Route path="/check-in/:bookingRef" element={<SelfCheckIn />} /></Routes>
      </MemoryRouter>,
    );
    await settle();
    return screen.getByTestId("checkin-dpdp-notice");
  }

  it("phone: one notice, in the bar, above the button", async () => {
    onPhone(true);
    const notice = await show();
    const bar = screen.getByTestId("phone-sticky-action");
    expect(screen.getAllByTestId("checkin-dpdp-notice")).toHaveLength(1);
    expect(bar).toContainElement(notice);
    expect(before(notice, within(bar).getByRole("button"))).toBe(true);
  });

  it.each([[true, 1], [false, 0]])("phone %s: a step change scrolls to the top %i time", async (phone, times) => {
    onPhone(phone);
    await show();
    const scroll = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    fireEvent.click(within(screen.getByTestId("phone-sticky-action")).getByRole("button"));
    await settle();
    expect(screen.queryByTestId("checkin-dpdp-notice")).toBeNull();
    expect(scroll.mock.calls.filter(([arg]) => (arg as ScrollToOptions).top === 0)).toHaveLength(times);
    scroll.mockRestore();
  });

  it("laptop: the wrapper draws no box around notice and button", async () => {
    const notice = await show();
    expect(notice.parentElement).toHaveClass("contents");
  });
});

describe("P6 map view: no note meant for hosts", () => {
  it("keeps the line for guests and drops the instruction for hosts", () => {
    render(
      <MemoryRouter>
        <SearchResultsMap
          units={[{ numericId: 1, title: "Home", pricePerNight: 100, canonicalPath: "/homes/a/1", latitude: null, longitude: null, city: "Hyderabad" }]}
          formatPrice={String}
          querySuffix=""
        />
      </MemoryRouter>,
    );
    const note = screen.getByTestId("search-results-map").querySelector("p");
    expect(note?.textContent).toMatch(/^Showing 1 of 1 .+ with approximate map pins \(homes without a recognised city are listed below, not pinned\)\.$/);
  });
});

describe("P5 and P15 search", () => {
  async function show(paidPlacementOn = false) {
    window.history.replaceState({}, "", "/?brand=atlastays");
    serve([
      ["/marketplace/listings", { items: [1, 2].map((id) => ({ id, tenantSlug: "grove", title: `Home ${id}`, slug: String(id), city: "Goa", pricePerNight: 5000, maxGuests: 2 })), total: 2, paidPlacementOn }],
      ["/marketplace/properties", []],
      ["/api/promo-codes/validate", { valid: true }],
    ]);
    render(
      <CurrencyProvider>
        <MemoryRouter initialEntries={["/search?brand=atlastays"]}><SearchPage /></MemoryRouter>
      </CurrencyProvider>,
    );
    await settle();
    await settle();
    return { homes: screen.getAllByTestId("guest-listing-card"), banner: screen.getByTestId("direct-discount-banner"), ranking: screen.getByTestId("search-ranking-explained") };
  }

  it("phone: the explanation is closed under its heading and the banner follows the first home", async () => {
    onPhone(true);
    const { homes, banner, ranking } = await show();
    const row = within(ranking).getByRole("button", { name: "How we order homes" });
    expect(row).toHaveAttribute("aria-expanded", "false");
    expect(ranking.querySelector("p")).toHaveAttribute("hidden");
    fireEvent.click(row);
    expect(ranking.querySelector("p")).not.toHaveAttribute("hidden");
    expect(ranking).toHaveTextContent("This is a mix, not a strict order.");
    expect(before(homes[0], banner)).toBe(true);
    expect(before(banner, homes[1])).toBe(true);
  });

  it("phone: the paid placement sentence stays visible with the row closed, and open reads as on a laptop", async () => {
    onPhone(true);
    const { ranking } = await show(true);
    const general = within(ranking).getByText(en.marketplaceLegal.rankingBody);
    const paid = () => ranking.querySelector("p") as HTMLElement;
    expect(paid()).toBeVisible();
    expect(paid()).toHaveTextContent(en.marketplaceLegal.rankingPaid);
    expect(general).not.toBeVisible();
    fireEvent.click(within(ranking).getByRole("button"));
    expect(general).toBeVisible();
    expect(paid().textContent).toBe(`${en.marketplaceLegal.rankingBody} ${en.marketplaceLegal.rankingPaid}`);
  });

  it("laptop: the paragraph is open and the banner is above the homes", async () => {
    const { homes, banner, ranking } = await show();
    expect(ranking.tagName).toBe("P");
    expect(before(banner, homes[0])).toBe(true);
  });
});

describe("P31 saved homes: homes first on a phone", () => {
  it("orders the homes ahead of the trip list and reminder cards", async () => {
    window.localStorage.setItem("atlas_favorites_v1", "[7]");
    serve([["/listings", [{ id: 7, name: "Saved One", baseNightlyRate: 100, maxGuests: 2 }]]]);
    render(
      <CurrencyProvider>
        <GuestAuthContext.Provider value={{ auth: { isAuthenticated: false, token: null, email: null, guestId: null }, isLoading: false, login: vi.fn(), logout: vi.fn() }}>
          <MemoryRouter initialEntries={["/favorites"]}><FavoritesPage /></MemoryRouter>
        </GuestAuthContext.Provider>
      </CurrencyProvider>,
    );
    await settle();
    await settle();
    const page = screen.getByRole("heading", { level: 1 }).closest("[class*='max-w-5xl']");
    expect(page).toHaveClass("max-sm:flex", "max-sm:flex-col");
    expect(screen.getByTestId("favorites-grid")).toHaveClass("max-sm:order-[-1]");
    expect(screen.getByRole("heading", { level: 1 }).parentElement).toHaveClass("max-sm:order-[-2]");
  });
});

describe("P33 my bookings: stay actions inside the card (all widths)", () => {
  it("puts both links in the booking's own card", async () => {
    serve([["/api/", [{ id: 992, bookingRef: "SYN-992", propertyName: "Synthetic House", listingName: "Past suite", checkinDate: "2024-01-01", checkoutDate: "2024-01-03", status: "CheckedOut", totalAmount: 8500, token: "synthetic-past", listingId: 89 }]]]);
    render(
      <MemoryRouter initialEntries={["/my-bookings"]}>
        <GuestAuthContext.Provider value={{ auth: { isAuthenticated: true, token: "synthetic", email: "synthetic@example.com", guestId: 1 }, isLoading: false, login: vi.fn(), logout: vi.fn() }}>
          <MyBookingsPage />
        </GuestAuthContext.Provider>
      </MemoryRouter>,
    );
    await settle();
    fireEvent.click(screen.getAllByRole("tab")[1]);
    const card = screen.getByRole("link", { name: /Past suite/ }).parentElement as HTMLElement;
    expect(card).toHaveClass("rounded-2xl", "border");
    expect(within(card).getByTestId("my-bookings-review-cta")).toBeInTheDocument();
    expect(within(card).getByTestId("my-bookings-rebook-cta")).toBeInTheDocument();
  });
});
