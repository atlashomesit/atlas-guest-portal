import React from "react";
import { addDays, format } from "date-fns";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

const navigateMock = vi.fn();
const fetchMock = vi.fn();

vi.mock("react-router-dom", () => {
  const searchParams = new URLSearchParams();

  return {
    __esModule: true,
    Link: ({ to, children, ...props }: { to: string | { pathname?: string }; children: React.ReactNode }) => (
      <a href={typeof to === "string" ? to : to?.pathname ?? "/"} {...props}>
        {children}
      </a>
    ),
    MemoryRouter: ({ children }: { children: React.ReactNode }) => <div data-router>{children}</div>,
    useLocation: () => ({ pathname: "/", search: "", hash: "", state: null, key: "default" }),
    useNavigate: () => navigateMock,
    useSearchParams: () => [searchParams, vi.fn()],
  };
});

vi.mock("react-date-range", () => ({
  DateRange: ({
    onChange,
    ranges,
    disabledDay,
  }: {
    onChange: (payload: unknown) => void;
    ranges?: Array<{ startDate: Date; endDate: Date }>;
    disabledDay?: (date: Date) => boolean;
  }) => {
    const base = ranges?.[0]?.startDate ?? new Date();
    const next = ranges?.[0]?.endDate ?? addDays(base, 1);
    const days = [addDays(base, -1), base, next, addDays(base, 3), addDays(base, 4)];

    return (
      <div role="grid">
        {days.map((day) => {
          const isDisabled = disabledDay?.(day) ?? false;

          return (
            <button
              key={format(day, "yyyy-MM-dd")}
              data-testid={`hero-date-${format(day, "yyyy-MM-dd")}`}
              type="button"
              aria-disabled={isDisabled}
              disabled={isDisabled}
              className={isDisabled ? "disabled-day" : ""}
              onClick={(event: React.MouseEvent<HTMLButtonElement>) => {
                if (isDisabled) return;

                const useSameDay = event.shiftKey;

                onChange({
                  selection: { startDate: day, endDate: useSameDay ? day : addDays(day, 1) },
                });
              }}
            >
              {format(day, "d")}
            </button>
          );
        })}
      </div>
    );
  },
}));
vi.mock("../../../contexts/BookingContext", () => ({
  useBooking: () => ({
    booking: { propertyId: null, checkIn: null, checkOut: null, guests: 2 },
    updateBooking: vi.fn(),
    setProperty: vi.fn(),
    setDates: vi.fn(),
    setGuests: vi.fn(),
    pendingScrollTarget: null,
    setPendingScrollTarget: vi.fn(),
  }),
  BookingProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("../../../hooks/useTenantListings", () => ({
  useTenantListings: () => ({ properties: [{ id: 1 }, { id: 2 }, { id: 3 }], loading: false, error: null }),
}));
import Slider from "./Slider";
import * as analytics from "../../../utils/analytics";
import { getIstCalendarDate } from "../../../utils/date";
import { BookingProvider } from "../../../contexts/BookingContext";
import { getTenantContext } from "../../../tenant/tenantContext";

vi.mock("../../../tenant/tenantContext", async () => {
  const actual = await vi.importActual<typeof import("../../../tenant/tenantContext")>(
    "../../../tenant/tenantContext",
  );
  return {
    ...actual,
    getTenantContext: vi.fn(() => ({
      name: "Atlas Homestays",
      slug: "atlas",
      isMarketplaceRoot: true,
    })),
  };
});

const renderSlider = () =>
  render(
    <MemoryRouter>
      <BookingProvider>
        <Slider />
      </BookingProvider>
    </MemoryRouter>,
  );

const _renderSliderAtWidth = (width: number) => {
  const viewportSpy = vi.spyOn(window, "innerWidth", "get");
  viewportSpy.mockReturnValue(width);
  const utils = renderSlider();
  return { ...utils, viewportSpy };
};

describe("Slider hero search", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    vi.mocked(getTenantContext).mockReturnValue({
      name: "Atlas Homestays",
      slug: "atlas",
      isMarketplaceRoot: true,
    });
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    vi.stubGlobal("fetch", fetchMock);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2025-12-22T00:00:00.000Z"));
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
    analytics.resetAnalyticsTransport();
    vi.runAllTimers();
    vi.runOnlyPendingTimers();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("renders without crashing", () => {
    renderSlider();
    expect(screen.getByRole("button", { name: /check availability/i })).toBeInTheDocument();
  });

  it("renders hero overlay and trust microcopy", () => {
    renderSlider();
    const overlay = screen.getByTestId("hero-overlay");
    expect(overlay).toBeInTheDocument();
    expect(overlay.style.backgroundImage).toMatch(/linear-gradient|linear-gradient-overlay/i);
    expect(screen.getByRole("heading", { name: /Thoughtfully curated stays/i })).toBeInTheDocument();
    // TASK-101317: no home verification exists (MKT-002 found none ever recorded), so the hero never claims it.
    expect(screen.queryByText(/Verified homes/i)).not.toBeInTheDocument();
  });

  it.each([
    [{ slug: "online-host", bookingMode: "ONLINE", paymentProvider: "RAZORPAY" }, true],
    [{ slug: "whatsapp-host", bookingMode: "WHATSAPP", paymentProvider: null }, false],
    [{ slug: "manual-host", bookingMode: "MANUAL", paymentProvider: null }, false],
    [null, false],
  ])("claims instant confirmation only when the tenant takes online payment (%j)", (tenant, shown) => {
    vi.mocked(getTenantContext).mockReturnValue(tenant as never);
    renderSlider();
    const guarantees = screen.getByRole("list", { name: "Booking guarantees" });
    if (shown) expect(within(guarantees).getByText("Instant confirmation")).toBeInTheDocument();
    else expect(within(guarantees).queryByText("Instant confirmation")).not.toBeInTheDocument();
  });

  it("shows Check availability CTA button (Browse all apartments link removed — Home v2 Gap 3)", () => {
    renderSlider();
    expect(screen.getByRole("button", { name: /check availability/i })).toBeInTheDocument();
    // "Browse all apartments" link removed per Home v2 Gap 3 — duplicate of trust strip
    expect(screen.queryByRole("link", { name: /browse all apartments/i })).toBeNull();
  });

  it("blocks past dates from being selected", () => {
    renderSlider();
    fireEvent.click(screen.getAllByTestId("hero-date-toggle")[0]);

    const yesterdayTestId = `hero-date-${format(addDays(new Date(), -1), "yyyy-MM-dd")}`;
    const pastDateButton = screen.getByTestId(yesterdayTestId) as HTMLButtonElement;

    expect(pastDateButton).toBeDisabled();
    fireEvent.click(pastDateButton);

    expect(screen.getByRole("status")).toHaveTextContent(/hero form ready/i);
  });

  it("GUEST-037: pay-at-host tenant gets no '24 hours' refund chip (host arranges refunds)", () => {
    vi.mocked(getTenantContext).mockReturnValue({
      name: "Comfort Cove",
      slug: "comfortcove",
      isMarketplaceRoot: false,
      paymentProvider: undefined,
      bookingMode: "WHATSAPP",
    });
    renderSlider();
    expect(screen.getByTestId("hero-refund-processing-chip")).toHaveTextContent("Host-managed refunds");
    expect(screen.queryByText(/within 24 hours/i)).toBeNull();
  });

  it("shows the inline trust strip without inventing free-cancellation hour counts (TASK-7201 / DESIGN-028)", () => {
    vi.mocked(getTenantContext).mockReturnValue({
      name: "Atlas Homestays",
      slug: "atlas",
      isMarketplaceRoot: true,
      paymentProvider: "RAZORPAY",
      bookingMode: "ONLINE",
    });
    renderSlider();
    // Home v2: trust badges section replaced with inline strip inside the hero.
    // TASK-7201 / DESIGN-028: hero has no listing context — defer free-cancel deadlines to
    // /policies; assert unconditional refund *processing* (within 24 hours) instead.
    const trustStrip = screen.getByRole("list", { name: /booking guarantees/i });
    expect(trustStrip).toBeInTheDocument();
    // TASK-101317: no "Verified homes" claim; "Instant confirmation" depends on the payment rail (tested above).
    expect(within(trustStrip).queryByText(/verified homes/i)).not.toBeInTheDocument();
    expect(within(trustStrip).getByTestId("hero-refund-processing-chip")).toHaveTextContent(
      /refunds approved within 24 hours/i,
    );
    expect(within(trustStrip).getByRole("link", { name: /see cancellation policy/i })).toHaveAttribute(
      "href",
      "/policies",
    );
    expect(within(trustStrip).queryByText(/free cancellation/i)).toBeNull();
    // Processing chip may say "24 hours"; still never invent free-cancel "48h before check-in".
    expect(within(trustStrip).queryByText(/48h/i)).toBeNull();
  });

  it("lets laptop guests increment the count while the trust chips are on screen", () => {
    const { viewportSpy } = _renderSliderAtWidth(1280);

    const trigger = screen.getByTestId("hero-guest-toggle");
    fireEvent.click(trigger);

    expect(screen.getByTestId("hero-guest-dropdown")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: /booking guarantees/i })).toBeInTheDocument();

    const before = trigger.textContent ?? "";
    fireEvent.click(screen.getByRole("button", { name: /increase adults/i }));
    expect(trigger.textContent).not.toBe(before);
    expect(trigger.textContent).toMatch(/\d+\s+guests?/i);

    viewportSpy.mockRestore();
  });

  it("does not hardcode Hyderabad/KPHB copy on white-label tenants (TASK-7194)", () => {
    vi.mocked(getTenantContext).mockReturnValue({
      name: "Stay by City Focus",
      slug: "staybycf",
      isMarketplaceRoot: false,
    });
    renderSlider();
    expect(screen.queryByText(/Hyderabad/i)).toBeNull();
    expect(screen.queryByText(/KPHB/i)).toBeNull();
    expect(screen.getByRole("heading", { name: /Thoughtfully curated stays/i })).toBeInTheDocument();
  });

  it("renders India instead of Bhopal for aesthetic-homestay hero headline", () => {
    vi.mocked(getTenantContext).mockReturnValue({
      name: "Aesthetic Homestay",
      slug: "aesthetic-homestay",
      isMarketplaceRoot: false,
      legalContactPack: { city: "Bhopal" },
    });
    renderSlider();
    expect(screen.getByRole("heading", { name: /Thoughtfully curated stays in India/i })).toBeInTheDocument();
    expect(screen.queryByText(/Bhopal/i)).toBeNull();
  });

  describe("TASK-101158: homepage promo subline is gated by hasOnlinePaymentRail", () => {
    it("WHATSAPP/no-provider tenant: promo strip has no Razorpay or UPI claim", () => {
      vi.mocked(getTenantContext).mockReturnValue({
        name: "Atlas Homestays",
        slug: "atlas",
        isMarketplaceRoot: true,
        paymentProvider: undefined,
        bookingMode: "WHATSAPP",
      });
      renderSlider();
      const promo = screen.getByTestId("home-direct-booking-promo");
      expect(promo.textContent).not.toMatch(/razorpay/i);
      expect(promo.textContent).not.toMatch(/\bUPI\b/i);
    });

    it("ONLINE tenant: promo strip still shows the Razorpay/UPI claim", () => {
      vi.mocked(getTenantContext).mockReturnValue({
        name: "Atlas Homestays",
        slug: "atlas",
        isMarketplaceRoot: true,
        paymentProvider: "RAZORPAY",
        bookingMode: "ONLINE",
      });
      renderSlider();
      const promo = screen.getByTestId("home-direct-booking-promo");
      expect(promo.textContent).toMatch(/razorpay/i);
      expect(promo.textContent).toMatch(/\bUPI\b/i);
    });
  });

  describe("TASK-4911: Check availability CTA surfaces inline validation instead of silently no-op-ing", () => {
    it("clicking Check availability after check-out is cleared shows an inline message and does not navigate", () => {
      renderSlider();
      fireEvent.click(screen.getAllByTestId("hero-date-toggle")[0]);

      // Default dates are today/tomorrow (both filled). Clicking the CURRENT
      // check-in day while a full range is already selected restarts the stay
      // and clears check-out (AtlasDateRangePicker's RANGE_SELECTED →
      // CHECK_IN_SELECTED transition for a check-in that does NOT invalidate
      // the held check-out; TASK-102076 auto-advances only the invalidating
      // case) — reproducing the "check-out left empty" repro state without
      // needing a two-click calendar interaction. The day is derived from the
      // property's IST civil date, not the runner's local date, so this holds
      // in every zone.
      const todayTestId = `hero-date-${format(getIstCalendarDate(), "yyyy-MM-dd")}`;
      fireEvent.click(screen.getByTestId(todayTestId));

      const submit = screen.getAllByTestId("hero-search-submit")[0];
      // TASK-4911: must stay clickable — an html-disabled button is the original silent no-op bug.
      expect(submit).toBeEnabled();

      fireEvent.click(submit);

      const alerts = screen.getAllByRole("alert");
      expect(alerts.some((el) => /add a check-out date to continue/i.test(el.textContent ?? ""))).toBe(true);
      expect(navigateMock).not.toHaveBeenCalled();
    });

    it("focuses the check-out field when Check availability is clicked with check-out missing", () => {
      renderSlider();
      fireEvent.click(screen.getAllByTestId("hero-date-toggle")[0]);

      // Same checkout-cleared setup as above: re-picking the current check-in
      // day restarts the stay without invalidating the held check-out, so the
      // picker clears (not auto-advances, see TASK-102076) and check-out is
      // left empty for the submit below.
      const todayTestId = `hero-date-${format(getIstCalendarDate(), "yyyy-MM-dd")}`;
      fireEvent.click(screen.getByTestId(todayTestId));

      const submit = screen.getAllByTestId("hero-search-submit")[0];
      fireEvent.click(submit);

      const checkoutToggle = screen.getAllByTestId("hero-date-toggle-checkout")[0];
      expect(document.activeElement).toBe(checkoutToggle);
    });
  });
});
