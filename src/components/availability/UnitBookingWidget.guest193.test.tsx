import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { addDays } from 'date-fns';
import { toISODate } from '@/utils/dateRange';
import { getIstStartOfDay } from '@/utils/date';
import { settle } from '../../test/settle';

const mocks = vi.hoisted(() => ({
  fetchCalendarPricing: vi.fn(),
  fetchGuestGstBreakdown: vi.fn(),
  fetchGuestPriceBreakdown: vi.fn(),
  fetchPublicListingRatePlans: vi.fn(),
  booking: { checkIn: null as string | null, checkOut: null as string | null, guests: 2 },
  dailySummaryLoading: true,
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
  fetchGuestGstBreakdown: mocks.fetchGuestGstBreakdown,
  fetchGuestPriceBreakdown: mocks.fetchGuestPriceBreakdown,
  fetchPublicListingRatePlans: mocks.fetchPublicListingRatePlans,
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
    loading: mocks.dailySummaryLoading,
    error: null,
    getListingPricing: () => null,
  }),
}));
vi.mock('@/components/FomoBar', () => ({ default: () => null }));
vi.mock('@/lib/events', () => ({ track: vi.fn() }));

describe('GUEST-193: the default plan quote carried by the rate-plans answer is used, not asked for again', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.booking.checkIn = null;
    mocks.booking.checkOut = null;
    mocks.booking.guests = 2;
    mocks.dailySummaryLoading = true;
    mocks.fetchCalendarPricing.mockResolvedValue({ dateToPrice: new Map<string, number>(), convenienceFeePercent: 0 });
    mocks.fetchGuestGstBreakdown.mockResolvedValue(null);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } })));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
  });

  const quote = (finalAmount: number) => ({
    baseAmount: 4000, discountAmount: 1000, convenienceFeePercent: 3, convenienceFeeAmount: 90,
    gstPercent: 0, gstAmount: 0, finalAmount, nights: 1, originalNightlyRate: 4000, discountedNightlyRate: 3000,
  });

  it('shows the embedded quote while guest-breakdown for the plan is still slow, and never asks for the plan again', async () => {
    const start = addDays(getIstStartOfDay(new Date()), 10);
    const ci = toISODate(start);
    const co = toISODate(addDays(start, 1));
    window.history.replaceState({}, '', `/homes/atlas-homes/1?checkIn=${ci}&checkOut=${co}&guests=2&tenant=atlas`);
    mocks.fetchPublicListingRatePlans.mockResolvedValue([
      { id: 42, name: 'Double', isDefault: true, guests: 2, effectiveNightlyRate: 3000, guestQuote: quote(3090) },
    ]);
    // The initial (null plan) quote and any later one never answer.
    mocks.fetchGuestPriceBreakdown.mockImplementation(() => new Promise(() => {}));

    const { default: UnitBookingWidget } = await import('./UnitBookingWidget');
    await act(async () => {
      render(
        <MemoryRouter>
          <UnitBookingWidget listingId={1} propertyId={1} listingName="Atlas 101" propertySlug="atlas-homes" unitSlug="1" minStayNights={1} cancellationTier="Flexible" />
        </MemoryRouter>,
      );
    });
    await settle();

    expect(screen.queryByTestId('bw-price-pending')).toBeNull();
    expect((screen.getByTestId('guest-booking-submit') as HTMLButtonElement).disabled).toBe(false);
    // Only the first, plan-less request was ever made; the default plan was NOT asked for again.
    const planIds = mocks.fetchGuestPriceBreakdown.mock.calls.map((c) => c[4]);
    expect(planIds.filter((id) => id === 42)).toHaveLength(0);
  });

  it('keeps asking when the rate-plans answer carries no quote', async () => {
    const start = addDays(getIstStartOfDay(new Date()), 10);
    const ci = toISODate(start);
    const co = toISODate(addDays(start, 1));
    window.history.replaceState({}, '', `/homes/atlas-homes/1?checkIn=${ci}&checkOut=${co}&guests=2&tenant=atlas`);
    mocks.fetchPublicListingRatePlans.mockResolvedValue([
      { id: 42, name: 'Double', isDefault: true, guests: 2, effectiveNightlyRate: 3000, guestQuote: null },
    ]);
    mocks.fetchGuestPriceBreakdown.mockImplementation(() => new Promise(() => {}));
    const { default: UnitBookingWidget } = await import('./UnitBookingWidget');
    await act(async () => {
      render(
        <MemoryRouter>
          <UnitBookingWidget listingId={1} propertyId={1} listingName="Atlas 101" propertySlug="atlas-homes" unitSlug="1" minStayNights={1} cancellationTier="Flexible" />
        </MemoryRouter>,
      );
    });
    await settle();
    expect(mocks.fetchGuestPriceBreakdown.mock.calls.some((c) => c[4] === 42)).toBe(true);
  });
});
