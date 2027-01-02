/**
 * TASK-8293 — INVARIANT: the widget's rendered price line items must sum to the widget's own
 * rendered Total.
 *
 * Why this file exists as its own suite: the pre-existing parity specs check the widget's Total
 * against the SERVER's quote, and never check the Total against the lines printed directly above
 * it. That left a whole defect class invisible — `netChargeableRoomFare` re-subtracted the four
 * rule discounts (`losDiscountAmount`, `lastMinuteDiscountAmount`, `repeatGuestDiscountAmount`,
 * `longStayDiscountAmount`) that the server had ALREADY netted into `BaseAmount`, so the
 * accommodation line came out low while the Total (which prefers the server's `finalAmount`)
 * stayed right. On a default 7-night ₹3,000/night stay that is a ₹2,100 unexplained gap, and
 * TASK-4322 had removed the "Long-stay discount" row, so no line absorbed it. To a guest that
 * reads as a hidden fee — the exact opposite of the paymentRail "no surprise OTA markups" claim.
 *
 * The invariant, not any single number, is the thing being pinned: sum(line rows) === Total row,
 * read out of the rendered DOM.
 *
 * SERVER CONTRACT these fixtures encode (see `netChargeableRoomFare`'s doc comment in
 * src/api/pricingClient.ts for the full derivation):
 *   `finalAmount` = (`baseAmount` − `discountAmount`) + GST + convenience fee + tourist tax,
 *   where `baseAmount` is ALREADY net of LOS / last-minute / min-price-floor / long-stay, and
 *   `discountAmount` (the tenant GLOBAL discount) is applied AFTER `BaseAmount` is fixed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { addDays, nextFriday } from 'date-fns';
import { toISODate } from '@/utils/dateRange';
import { getIstStartOfDay } from '@/utils/date';
import type { GuestPriceBreakdown } from '@/api/pricingClient';
import { settle } from '../../test/settle';

const mocks = vi.hoisted(() => ({
  fetchCalendarPricing: vi.fn(),
  fetchGuestPriceBreakdown: vi.fn(),
  updateBooking: vi.fn(),
  booking: { checkIn: null as string | null, checkOut: null as string | null, guests: 2 },
  // TASK-10298998: switchable so the same widget can be measured on an ONLINE host and a WhatsApp hand-off host.
  tenant: {
    slug: 'atlas',
    name: 'Atlastays',
    paymentProvider: 'RAZORPAY' as string | null,
    bookingMode: 'ONLINE' as 'ONLINE' | 'WHATSAPP',
  },
  sticky: { totalAmount: null as number | null },
}));

vi.mock('@/runtime-config', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  hasRuntimeConfig: () => true,
}));
// An ONLINE Razorpay tenant, so `hasOnlinePaymentRail()` is true and the processing-fee row
// renders — the branch where the Total prefers the server `finalAmount`.
vi.mock('@/tenant/tenantContext', () => ({
  getTenantContext: () => ({ ...mocks.tenant }),
}));
vi.mock('@/api/client', () => ({
  buildApiUrl: (path: string) => `http://localhost:5120${path}`,
  getApiHeaders: () => ({}),
  getOrderRequestHeaders: () => ({}),
}));
vi.mock('@/api/availabilityCalendarClient', () => ({
  dedupedAvailabilityCalendarFetch: async () =>
    new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } }),
}));
// NOTE: `netChargeableRoomFare` is deliberately NOT mocked — it is the code under test.
vi.mock('@/api/pricingClient', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  fetchCalendarPricing: mocks.fetchCalendarPricing,
  fetchGuestPriceBreakdown: mocks.fetchGuestPriceBreakdown,
}));
vi.mock('@/api/listingClient', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  fetchPublicListings: async () => [],
}));
vi.mock('@/contexts/BookingContext', () => ({
  useBooking: () => ({ booking: mocks.booking, updateBooking: mocks.updateBooking }),
}));
vi.mock('@/contexts/ListingPhotosContext', () => ({
  useListingPhotosFromApi: () => ({ getUrlsForListingId: () => undefined }),
}));
vi.mock('@/hooks/useDailyPricingSummary', () => ({
  useDailyPricingSummary: () => ({
    data: null,
    loading: false,
    error: null,
    getListingPricing: () => ({ baseAmount: 6000, actualPrice: 6000, globalDiscountPercent: 0 }),
  }),
}));
vi.mock('@/components/FomoBar', () => ({ default: () => null }));
vi.mock('@/lib/events', () => ({ track: vi.fn() }));
vi.mock('./AtlasBookingCalendar', () => ({ AtlasBookingCalendar: () => null }));

/** Digits only, so ₹ / thin-space / comma formatting cannot break the assertion. */
const money = (text: string | null | undefined): number => Number((text ?? '').replace(/[^0-9]/g, ''));

type Scenario = {
  /** Nights in the stay. */
  nights: number;
  /** Per-night rate the CALENDAR endpoint reports (base/weekend/override minus global discount). */
  calendarPerNight: number;
  /** The `/pricing/guest-breakdown` quote the charge engine returns for this range. */
  quote: Omit<GuestPriceBreakdown, 'convenienceFeePercent'> & { convenienceFeePercent?: number };
};

/**
 * Renders the widget for `scenario` and returns the money rows it actually painted.
 * `lineTotal` sums every non-Total row, which is precisely the number a guest adds up.
 */
async function renderBreakdown(scenario: Scenario) {
  const checkIn = getIstStartOfDay(nextFriday(addDays(new Date(), 7)));
  const checkOut = addDays(checkIn, scenario.nights);
  mocks.booking.checkIn = toISODate(checkIn);
  mocks.booking.checkOut = toISODate(checkOut);

  const dateToPrice = new Map<string, number>();
  for (let i = 0; i < scenario.nights; i += 1) {
    dateToPrice.set(toISODate(addDays(checkIn, i)), scenario.calendarPerNight);
  }
  mocks.fetchCalendarPricing.mockResolvedValue({ dateToPrice, convenienceFeePercent: 3 });
  mocks.fetchGuestPriceBreakdown.mockResolvedValue({
    convenienceFeePercent: 3,
    ...scenario.quote,
  });

  const { default: UnitBookingWidget } = await import('./UnitBookingWidget');
  await act(async () => {
    render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={7}
          propertyId={3}
          listingName="Atlas 501 PH"
          propertySlug="atlas501-ph"
          unitSlug="ph"
          onStickySummaryChange={(summary: { totalAmount: number | null }) => {
            mocks.sticky.totalAmount = summary.totalAmount;
          }}
        />
      </MemoryRouter>,
    );
  });

  await settle();
  const totalLabel = screen.getByText('Total');
  const totalRow = totalLabel.closest('.lv-price-row') as HTMLElement;
  await settle();
  expect(money(totalRow.querySelector('.lv-num')?.textContent)).toBeGreaterThan(1);

  const rowsContainer = totalRow.parentElement as HTMLElement;
  const allRows = Array.from(rowsContainer.querySelectorAll<HTMLElement>('.lv-price-row'));
  const itemRows = allRows.filter((r) => !r.classList.contains('lv-total'));

  // Uniform calendar rates are used throughout, so the accommodation line is the single
  // averaged `price-line-base` row. If the per-night detail rows ever appear here the sum
  // below would double-count them against the Subtotal — assert they are absent rather than
  // let the invariant quietly measure the wrong thing.
  expect(rowsContainer.querySelector('[data-testid="bw-bd-night-row-0"]')).toBeNull();
  expect(rowsContainer.querySelector('[data-testid="bw-bd-accommodation-subtotal"]')).toBeNull();

  return {
    total: money(totalRow.querySelector('.lv-num')?.textContent),
    // TASK-10298998: the headline "₹X total · N nights · all fees included" in the booking box.
    boxTotal: money(screen.getByTestId('bw-per-night-price').textContent),
    boxSub: document.querySelector('.lv-booking-sub')?.textContent ?? '',
    stickyTotal: mocks.sticky.totalAmount,
    feeRow: rowsContainer.querySelector('[data-testid="bw-bd-service-fee-row"]'),
    gstRow: rowsContainer.querySelector('[data-testid="bw-bd-gst-row"]'),
    // Founder ruling 2026-10-21: the direct-booking discount is its own line ("−₹2,100"), so a minus row
    // subtracts — exactly as a guest reading the breakdown would add it up.
    lineTotal: itemRows.reduce((sum, r) => {
      const text = r.querySelector('.lv-num')?.textContent ?? '';
      const sign = /^s*[−-]/.test(text) ? -1 : 1;
      return sum + sign * money(text);
    }, 0),
    directDiscount: money(
      rowsContainer.querySelector('[data-testid="bw-bd-direct-discount"] .lv-num')?.textContent,
    ),
    accommodation: money(
      rowsContainer.querySelector('[data-testid="price-line-base"] .lv-num')?.textContent,
    ),
    labels: itemRows.map((r) => r.textContent ?? ''),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  mocks.booking.checkIn = null;
  mocks.booking.checkOut = null;
  mocks.tenant.paymentProvider = 'RAZORPAY';
  mocks.tenant.bookingMode = 'ONLINE';
  mocks.sticky.totalAmount = null;
});

describe('UnitBookingWidget — TASK-8293: rendered line items sum to the rendered Total', () => {
  it('no discounts: 7 × ₹3,000', async () => {
    // base 21,000 → GST 0% (ADR-0107) 0 → fee 3% 630 → final 21,630.
    const { total, lineTotal, accommodation } = await renderBreakdown({
      nights: 7,
      calendarPerNight: 3000,
      quote: {
        baseAmount: 21000,
        discountAmount: 0,
        losDiscountAmount: 0,
        lastMinuteDiscountAmount: 0,
        repeatGuestDiscountAmount: 0,
        longStayDiscountAmount: 0,
        convenienceFeeAmount: 630,
        touristTaxAmount: 0,
        gstPercent: 0,
        gstAmount: 0,
        finalAmount: 21630,
      },
    });

    expect(accommodation).toBe(21000);
    expect(lineTotal).toBe(total);
    expect(total).toBe(21630);
  });

  it('long-stay 7 nights at the DEFAULT 10% (no host configuration): the ₹2,100 gap case', async () => {
    // LongStayDiscounts.Default gives 10% at 7+ nights on EVERY unconfigured listing, so this is
    // the ordinary path, not an edge case. Gross 21,000 → server BaseAmount 18,900 (already net);
    // longStayDiscountAmount 2,100 is REPORTING METADATA. GST 0% 0, fee 3% 567, final 19,467.
    // Pre-fix the accommodation line rendered 16,800 and the lines summed to 18,312 against a
    // Total of 19,467 — the exact ₹2,100 gap TASK-8293 was raised on.
    const { total, lineTotal, accommodation } = await renderBreakdown({
      nights: 7,
      calendarPerNight: 3000, // the calendar endpoint knows nothing about long-stay
      quote: {
        baseAmount: 18900,
        discountAmount: 0,
        losDiscountAmount: 0,
        lastMinuteDiscountAmount: 0,
        repeatGuestDiscountAmount: 0,
        longStayDiscountAmount: 2100,
        convenienceFeeAmount: 567,
        touristTaxAmount: 0,
        gstPercent: 0,
        gstAmount: 0,
        finalAmount: 19467,
      },
    });

    // The long-stay discount is REFLECTED in the accommodation line (₹2,700 × 7, not ₹3,000 × 7),
    // never silently absorbed — done-when 4.
    expect(accommodation).toBe(18900);
    expect(lineTotal).toBe(total);
    expect(total).toBe(19467);
  });

  it('last-minute discount: 2 × ₹5,000 with 15% off already netted into BaseAmount', async () => {
    // Gross 10,000 → BaseAmount 8,500; lastMinuteDiscountAmount 1,500 is metadata.
    // GST 0% 0, fee 3% 255, final 8,755.
    const { total, lineTotal, accommodation } = await renderBreakdown({
      nights: 2,
      calendarPerNight: 5000,
      quote: {
        baseAmount: 8500,
        discountAmount: 0,
        losDiscountAmount: 0,
        lastMinuteDiscountAmount: 1500,
        repeatGuestDiscountAmount: 0,
        longStayDiscountAmount: 0,
        convenienceFeeAmount: 255,
        touristTaxAmount: 0,
        gstPercent: 0,
        gstAmount: 0,
        finalAmount: 8755,
      },
    });

    expect(accommodation).toBe(8500);
    expect(lineTotal).toBe(total);
    expect(total).toBe(8755);
  });

  it('floored listing: the min-price floor clamps BaseAmount, so the reported rule discount was only PARTLY realised', async () => {
    // Gross 4,000 for 2 nights; a 30% long-stay rule would have taken 1,200 off, but the
    // minimum-price floor (₹1,800/night) clamps BaseAmount at 3,600 — only ₹400 was actually
    // given. `longStayDiscountAmount` still REPORTS the full 1,200. This is why subtracting the
    // metadata is wrong rather than merely redundant: the old code produced 2,400, understating
    // the fare by ₹1,200 more than the guest ever received.
    const { total, lineTotal, accommodation } = await renderBreakdown({
      nights: 2,
      calendarPerNight: 2000,
      quote: {
        baseAmount: 3600,
        discountAmount: 0,
        losDiscountAmount: 0,
        lastMinuteDiscountAmount: 0,
        repeatGuestDiscountAmount: 0,
        longStayDiscountAmount: 1200,
        convenienceFeeAmount: 108,
        touristTaxAmount: 0,
        gstPercent: 0,
        gstAmount: 0,
        finalAmount: 3708,
      },
    });

    expect(accommodation).toBe(3600);
    expect(lineTotal).toBe(total);
    expect(total).toBe(3708);
  });

  it('tenant GLOBAL discount is applied AFTER BaseAmount, so it MUST still be subtracted here', async () => {
    // The other half of the asymmetry, guarding the over-correction: a fix that simply returned
    // `baseAmount` would render 21,000 against a Total of 19,467 and break this case.
    // BaseAmount 21,000 gross of the global discount; discountAmount 2,100 → net 18,900.
    // Founder ruling 2026-10-21: the breakdown now shows the standard 21,000 and the 2,100 direct-booking
    // discount as its own minus line, instead of a nightly rate with the discount silently netted in.
    const { total, lineTotal, accommodation, directDiscount } = await renderBreakdown({
      nights: 7,
      calendarPerNight: 2700, // the calendar DOES net the global discount per day
      quote: {
        baseAmount: 21000,
        discountAmount: 2100,
        losDiscountAmount: 0,
        lastMinuteDiscountAmount: 0,
        repeatGuestDiscountAmount: 0,
        longStayDiscountAmount: 0,
        convenienceFeeAmount: 567,
        touristTaxAmount: 0,
        gstPercent: 0,
        gstAmount: 0,
        finalAmount: 19467,
      },
    });

    expect(accommodation).toBe(21000);
    expect(directDiscount).toBe(2100);
    expect(lineTotal).toBe(total);
    expect(total).toBe(19467);
  });

  it('tourist tax is inside the server finalAmount, so it gets its own line', async () => {
    // 0% GST + 5% tourist tax per ADR-0107. Before TASK-8293 the widget rendered no tourist-tax row
    // at all while the Total still preferred a finalAmount that included it — a second, identical
    // "lines do not add up to the total" gap.
    const { total, lineTotal, accommodation } = await renderBreakdown({
      nights: 2,
      calendarPerNight: 5000,
      quote: {
        baseAmount: 10000,
        discountAmount: 0,
        losDiscountAmount: 0,
        lastMinuteDiscountAmount: 0,
        repeatGuestDiscountAmount: 0,
        longStayDiscountAmount: 0,
        convenienceFeeAmount: 300,
        touristTaxAmount: 500,
        gstPercent: 0,
        gstAmount: 0,
        finalAmount: 10800,
      },
    });

    expect(accommodation).toBe(10000);
    expect(screen.getByTestId('bw-bd-tourist-tax-row')).toBeInTheDocument();
    expect(lineTotal).toBe(total);
    expect(total).toBe(10800);
  });

  it('GST-enabled quote (Atlas Homes: base=2550, disc=204, GST 5%=117.30, fee 3%=70.38, final=2533.68) renders BOTH GST (5%) and Payment processing (3%) summing to Total', async () => {
    const { total, lineTotal, accommodation, directDiscount, gstRow, feeRow } = await renderBreakdown({
      nights: 1,
      calendarPerNight: 2346,
      quote: {
        baseAmount: 2550,
        discountAmount: 204,
        losDiscountAmount: 0,
        lastMinuteDiscountAmount: 0,
        repeatGuestDiscountAmount: 0,
        longStayDiscountAmount: 0,
        convenienceFeeAmount: 70.38,
        convenienceFeePercent: 3,
        touristTaxAmount: 0,
        gstPercent: 5,
        gstAmount: 117.3,
        finalAmount: 2533.68,
      },
    });

    expect(accommodation).toBe(2550);
    expect(directDiscount).toBe(204);
    expect(gstRow).not.toBeNull();
    expect(gstRow?.textContent).toContain('GST (5%)');
    expect(feeRow).not.toBeNull();
    expect(feeRow?.textContent).toContain('Payment processing (3%)');
    expect(total).toBe(2534);
    expect(lineTotal).toBe(total);

    // Clicking Reserve must forward authoritative gstAmount & gstPercent into BookingContext.holdPriceBreakdown.
    fireEvent.click(screen.getByTestId('guest-booking-submit'));
    await settle();
    const reserveCall = mocks.updateBooking.mock.calls.find(
      (call) => call[0] && typeof call[0] === 'object' && 'holdPriceBreakdown' in call[0],
    );
    expect(reserveCall?.[0]?.holdPriceBreakdown).toMatchObject({
      gstAmount: 117.3,
      gstPercent: 5,
      finalAmount: 2533.68,
    });
  });

  it('GST-enabled quote with tourist tax renders GST (5%), Tourist tax, and Payment processing (3%) summing to Total', async () => {
    const { total, lineTotal, accommodation, gstRow, feeRow } = await renderBreakdown({
      nights: 2,
      calendarPerNight: 5000,
      quote: {
        baseAmount: 10000,
        discountAmount: 0,
        losDiscountAmount: 0,
        lastMinuteDiscountAmount: 0,
        repeatGuestDiscountAmount: 0,
        longStayDiscountAmount: 0,
        convenienceFeeAmount: 300,
        convenienceFeePercent: 3,
        touristTaxAmount: 500,
        gstPercent: 5,
        gstAmount: 500,
        finalAmount: 11300,
      },
    });

    expect(accommodation).toBe(10000);
    expect(gstRow).not.toBeNull();
    expect(gstRow?.textContent).toContain('GST (5%)');
    expect(money(gstRow?.querySelector('.lv-num')?.textContent)).toBe(500);
    expect(screen.getByTestId('bw-bd-tourist-tax-row')).toBeInTheDocument();
    expect(feeRow).not.toBeNull();
    expect(money(feeRow?.querySelector('.lv-num')?.textContent)).toBe(300);
    expect(total).toBe(11300);
    expect(lineTotal).toBe(total);
  });

  it('non-GST quote (gstPercent=0, gstAmount=0) renders ZERO GST row and sums cleanly', async () => {
    const { total, lineTotal, accommodation, gstRow, feeRow } = await renderBreakdown({
      nights: 2,
      calendarPerNight: 5000,
      quote: {
        baseAmount: 10000,
        discountAmount: 0,
        losDiscountAmount: 0,
        lastMinuteDiscountAmount: 0,
        repeatGuestDiscountAmount: 0,
        longStayDiscountAmount: 0,
        convenienceFeeAmount: 300,
        convenienceFeePercent: 3,
        touristTaxAmount: 0,
        gstPercent: 0,
        gstAmount: 0,
        finalAmount: 10300,
      },
    });

    expect(accommodation).toBe(10000);
    expect(gstRow).toBeNull();
    expect(feeRow).not.toBeNull();
    expect(total).toBe(10300);
    expect(lineTotal).toBe(total);
  });

  it('PAY-1146: a quote with no payment fee shows no fee line, whatever the calendar says', async () => {
    // A switched-on atlastays.com host: the quote says 0% and Rs 0 while the calendar still carries a percent (3 here).
    // Falling back to it showed a fee line that the payment page then took off again as a "Discount".
    const { total, lineTotal, accommodation, feeRow, boxSub } = await renderBreakdown({
      nights: 1,
      calendarPerNight: 3330,
      quote: {
        baseAmount: 3330,
        discountAmount: 0,
        losDiscountAmount: 0,
        lastMinuteDiscountAmount: 0,
        repeatGuestDiscountAmount: 0,
        longStayDiscountAmount: 0,
        convenienceFeeAmount: 0,
        convenienceFeePercent: 0,
        touristTaxAmount: 0,
        gstPercent: 0,
        gstAmount: 0,
        finalAmount: 3330,
      },
    });

    expect(feeRow).toBeNull();
    expect(boxSub).toContain('all fees included');
    expect(accommodation).toBe(3330);
    expect(lineTotal).toBe(total);
    expect(total).toBe(3330);
  });
});

/**
 * TASK-10298998 (founder ruling 2026-10-21: the price shown is the price charged). The guest-journey check saw
 * comfort-cove / grove-and-co / vistara-stays boxes read "₹10,000 total · all fees included" while
 * `GET /api/pricing/guest-breakdown` returned finalAmount ₹10,300 (3% fee, CustomerPays), and read it as "the
 * box drops the fee when the host has no direct discount". Measured: those three hosts are bookingMode
 * WHATSAPP — no gateway, so checkout (POST /api/Razorpay/order) refuses with 422 and nothing is ever charged on
 * the site; the ₹300 fee in the quote is never collected (TASK-7428: no processor, no fee). The discount is
 * not the variable — the payment rail is. These four cases pin both axes: with and without a direct discount,
 * on an ONLINE host (box = the quote's finalAmount, fee line shown) and on a no-gateway host (box = the room
 * price, no fee line), with the sticky bar and the breakdown always equal to the box.
 */
describe('UnitBookingWidget — TASK-10298998: the booking box total is what this site charges', () => {
  // Comfort Cove's live numbers, 23 → 25 Oct, 2 guests: ₹5,000 × 2, fee 3% = ₹300.
  const noDiscount = {
    baseAmount: 10000,
    discountAmount: 0,
    losDiscountAmount: 0,
    lastMinuteDiscountAmount: 0,
    repeatGuestDiscountAmount: 0,
    longStayDiscountAmount: 0,
    convenienceFeeAmount: 300,
    touristTaxAmount: 0,
    gstPercent: 0,
    gstAmount: 0,
    finalAmount: 10300,
  };
  // Same stay with a 25% direct discount (the Atlas Homes shape): net 7,500, fee 3% = 225.
  const withDiscount = { ...noDiscount, discountAmount: 2500, convenienceFeeAmount: 225, finalAmount: 7725 };

  it('ONLINE host, no direct discount: box = sticky = breakdown = quote finalAmount, fee line shown', async () => {
    const r = await renderBreakdown({ nights: 2, calendarPerNight: 5000, quote: noDiscount });
    expect(r.boxTotal).toBe(10300);
    expect(r.stickyTotal).toBe(10300);
    expect(r.total).toBe(10300);
    expect(r.lineTotal).toBe(10300);
    expect(r.feeRow).not.toBeNull();
    expect(money(r.feeRow?.querySelector('.lv-num')?.textContent)).toBe(300);
    // GUEST-065: the box ties the claim to the fee lines the guest can see (it used to say "all fees included" beside a Payment processing line).
    expect(r.boxSub).toContain('includes all fees listed below');
    expect(screen.getByTestId('bw-charge-note')).toHaveTextContent("You won't be charged yet");
  });

  it('ONLINE host, 25% direct discount: box = sticky = breakdown = quote finalAmount, fee line shown', async () => {
    const r = await renderBreakdown({ nights: 2, calendarPerNight: 3750, quote: withDiscount });
    expect(r.boxTotal).toBe(7725);
    expect(r.stickyTotal).toBe(7725);
    expect(r.total).toBe(7725);
    expect(r.lineTotal).toBe(7725);
    expect(r.directDiscount).toBe(2500);
    expect(money(r.feeRow?.querySelector('.lv-num')?.textContent)).toBe(225);
  });

  it('WhatsApp hand-off host (no gateway), no direct discount: box shows the room price, never a fee nobody charges', async () => {
    mocks.tenant.bookingMode = 'WHATSAPP';
    mocks.tenant.paymentProvider = null;
    const r = await renderBreakdown({ nights: 2, calendarPerNight: 5000, quote: noDiscount });
    expect(r.boxTotal).toBe(10000);
    expect(r.stickyTotal).toBe(10000);
    expect(r.total).toBe(10000);
    expect(r.lineTotal).toBe(10000);
    expect(r.feeRow).toBeNull();
    expect(r.labels.join(' ')).not.toMatch(/payment processing/i);
    // GUEST-065: no online payment, so no "not charged yet", and no "listed below" claim with no fee line to point at.
    expect(screen.getByTestId('bw-charge-note')).toHaveTextContent('Nothing is charged online. The host confirms your booking.');
    expect(r.boxSub).toContain('all fees included');
  });

  it('WhatsApp hand-off host (no gateway), 25% direct discount: box shows the discounted room price, no fee', async () => {
    mocks.tenant.bookingMode = 'WHATSAPP';
    mocks.tenant.paymentProvider = null;
    const r = await renderBreakdown({ nights: 2, calendarPerNight: 3750, quote: withDiscount });
    expect(r.boxTotal).toBe(7500);
    expect(r.stickyTotal).toBe(7500);
    expect(r.total).toBe(7500);
    expect(r.lineTotal).toBe(7500);
    expect(r.directDiscount).toBe(2500);
    expect(r.feeRow).toBeNull();
  });
});
