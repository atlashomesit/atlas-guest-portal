/**
 * The price quote for a stay (GET /pricing/guest-breakdown) was asked for once and never again. One dropped request or a busy
 * moment (429) left a guest either with a dead end ("We couldn't work out the price", Reserve greyed out, nothing to press) or,
 * on a home without guest-count pricing, with the calendar's own sum, which has no length-of-stay discount, cleaning fee or
 * tourist tax in it. Our browser test met this on 2026-11-06 and reloaded the page up to 3 times until a price appeared.
 * Pinned here: one quiet automatic retry, then "Try again" for the guest, and never a guessed total while the retry is running.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { settle, settlePastQuoteRetry } from '../../test/settle';
import { PricingNotConfiguredError } from '@/utils/pricingNotConfigured';

const mocks = vi.hoisted(() => ({
  fetchCalendarPricing: vi.fn(),
  fetchGuestPriceBreakdown: vi.fn(),
  booking: { checkIn: '2026-06-10' as string | null, checkOut: '2026-06-12' as string | null, guests: 3 },
}));

vi.mock('@/runtime-config', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  hasRuntimeConfig: () => true,
}));
vi.mock('@/tenant/tenantContext', () => ({
  getTenantContext: () => ({ slug: 'atlas', name: 'Atlastays', paymentProvider: 'RAZORPAY', bookingMode: 'ONLINE' }),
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
  useBooking: () => ({ booking: mocks.booking, updateBooking: vi.fn() }),
}));
vi.mock('@/contexts/ListingPhotosContext', () => ({
  useListingPhotosFromApi: () => ({ getUrlsForListingId: () => undefined }),
}));
vi.mock('@/hooks/useDailyPricingSummary', () => ({
  useDailyPricingSummary: () => ({
    data: null,
    loading: false,
    error: null,
    getListingPricing: () => ({ baseAmount: 3000, actualPrice: 3000, globalDiscountPercent: 0 }),
  }),
}));
vi.mock('@/components/FomoBar', () => ({ default: () => null }));
vi.mock('@/lib/events', () => ({ track: vi.fn() }));
vi.mock('./AtlasBookingCalendar', () => ({ AtlasBookingCalendar: () => null }));

const FIXED_NOW = new Date('2026-06-01T06:00:00Z');
/** What checkout charges: 2 nights x 3,000 + 2 x 500 for the third guest. The calendar's own sum is 6,000. */
const QUOTE = { baseAmount: 7000, discountAmount: 0, convenienceFeeAmount: 0, touristTaxAmount: 0, finalAmount: 7000, gstPercent: 0, gstAmount: 0 };
const GUEST_COUNT_PRICING = { includedGuests: 2, extraGuestRate: 500 };
const dropped = () => Promise.reject(new TypeError('Failed to fetch'));

const text = () => screen.getByTestId('guest-booking-form').textContent ?? '';
const reserve = () => screen.getByTestId('guest-booking-submit');

async function renderStay(props: Record<string, unknown> = GUEST_COUNT_PRICING) {
  const { default: UnitBookingWidget } = await import('./UnitBookingWidget');
  await act(async () => {
    render(
      <MemoryRouter>
        <UnitBookingWidget listingId={1515} propertyId={3} listingName="Room 1" propertySlug="qa-bot" unitSlug="room-1" maxGuests={4} {...props} />
      </MemoryRouter>,
    );
  });
  await settle();
}

describe('UnitBookingWidget - a price quote that fails once is not a dead end', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(FIXED_NOW);
    mocks.fetchCalendarPricing.mockResolvedValue({
      dateToPrice: new Map([['2026-06-10', 3000], ['2026-06-11', 3000], ['2026-06-12', 3000]]),
      convenienceFeePercent: 0,
    });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    mocks.fetchGuestPriceBreakdown.mockReset(); // clearAllMocks keeps the answers queued by the last test
    vi.useRealTimers();
  });

  it('asks once more by itself: the guest gets the real total and can reserve', async () => {
    mocks.fetchGuestPriceBreakdown.mockImplementationOnce(dropped).mockResolvedValue(QUOTE);
    await renderStay();
    await settlePastQuoteRetry();

    expect(text()).toContain('7,000');
    expect(screen.queryByTestId('bw-pricing-not-configured')).toBeNull();
    expect(reserve()).toBeEnabled();
  });

  it('shows no guessed total and holds Reserve while it asks again', async () => {
    mocks.fetchGuestPriceBreakdown.mockImplementationOnce(dropped).mockResolvedValue(QUOTE);
    await renderStay({}); // no guest-count pricing: this home used to show the calendar's 6,000 here, with Reserve on

    expect(screen.getByTestId('bw-price-pending')).toBeInTheDocument();
    expect(text()).not.toContain('6,000');
    expect(reserve()).toBeDisabled();

    await settlePastQuoteRetry();
    expect(text()).toContain('7,000');
    expect(reserve()).toBeEnabled();
  });

  it('after a second failure it stops by itself and offers "Try again", which works', async () => {
    mocks.fetchGuestPriceBreakdown.mockImplementation(dropped);
    await renderStay();
    const firstAsks = mocks.fetchGuestPriceBreakdown.mock.calls.length;
    await settlePastQuoteRetry();
    await settlePastQuoteRetry();
    expect(mocks.fetchGuestPriceBreakdown.mock.calls.length).toBe(firstAsks + 1); // one retry, no loop
    expect(screen.getByTestId('bw-pricing-not-configured')).toHaveTextContent('We couldn’t work out the price for these dates.');
    expect(reserve()).toBeDisabled();

    mocks.fetchGuestPriceBreakdown.mockResolvedValue(QUOTE);
    await act(async () => { fireEvent.click(screen.getByTestId('bw-quote-retry')); });
    await settle();
    expect(text()).toContain('7,000');
    expect(reserve()).toBeEnabled();
  });

  it('a room the host has not priced yet is an answer, not a failure: no retry and no "Try again"', async () => {
    const refusal = new PricingNotConfiguredError('This room can’t be booked online yet. Please contact the host.');
    mocks.fetchGuestPriceBreakdown.mockImplementation(() => Promise.reject(refusal));
    await renderStay();
    const asks = mocks.fetchGuestPriceBreakdown.mock.calls.length;
    await settlePastQuoteRetry();

    expect(mocks.fetchGuestPriceBreakdown.mock.calls.length).toBe(asks);
    expect(screen.getByTestId('bw-pricing-not-configured')).toHaveTextContent('Please contact the host.');
    expect(screen.queryByTestId('bw-quote-retry')).toBeNull();
  });
});
