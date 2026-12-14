/**
 * @vitest-environment jsdom
 *
 * MRP-108: UnitBookingWidget renders bw-live-ota-comparison when GET /api/pricing/guest-breakdown
 * returns live connectedOtaComparisons, and hides it completely when empty.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { addDays } from 'date-fns';
import { toISODate } from '@/utils/dateRange';
import { getIstStartOfDay } from '@/utils/date';
import { BookingProvider } from '@/contexts/BookingContext';
import { settle } from '../../test/settle';

const mocks = vi.hoisted(() => ({
  fetchCalendarPricing: vi.fn(),
  fetchGuestGstBreakdown: vi.fn(),
  fetchGuestPriceBreakdown: vi.fn(),
  fetchPublicListingRatePlans: vi.fn(),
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
vi.mock('@/contexts/ListingPhotosContext', () => ({
  useListingPhotosFromApi: () => ({ getUrlsForListingId: () => undefined }),
}));
vi.mock('@/hooks/useDailyPricingSummary', () => ({
  useDailyPricingSummary: () => ({
    data: null,
    loading: false,
    error: null,
    getListingPricing: () => null,
  }),
}));
vi.mock('@/components/FomoBar', () => ({ default: () => null }));
vi.mock('@/lib/events', () => ({ track: vi.fn() }));

import UnitBookingWidget from './UnitBookingWidget';

describe('MRP-108 - UnitBookingWidget live connected-OTA comparison strip', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mocks.fetchCalendarPricing.mockResolvedValue({ dateToPrice: new Map<string, number>(), convenienceFeePercent: 0 });
    mocks.fetchGuestGstBreakdown.mockResolvedValue(null);
    mocks.fetchPublicListingRatePlans.mockResolvedValue([]);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } })));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
  });

  it('shows bw-live-ota-comparison when breakdown includes live connectedOtaComparisons', async () => {
    const start = addDays(getIstStartOfDay(new Date()), 10);
    const end = addDays(start, 2);
    window.history.replaceState({}, '', `/homes/atlas-homes/10?checkIn=${toISODate(start)}&checkOut=${toISODate(end)}&guests=2`);

    mocks.fetchGuestPriceBreakdown.mockResolvedValue({
      baseAmount: 8000,
      discountAmount: 0,
      losDiscountAmount: 0,
      lastMinuteDiscountAmount: 0,
      repeatGuestDiscountAmount: 0,
      longStayDiscountAmount: 0,
      convenienceFeeAmount: 0,
      convenienceFeePercent: 0,
      touristTaxAmount: 0,
      gstPercent: 5,
      gstAmount: 400,
      finalAmount: 8400,
      connectedOtaComparisons: [
        { channelName: 'Booking.com', otaTotalInr: 9883, directSavingsInr: 1483, savingsPercent: 15 },
      ],
    });

    render(
      <MemoryRouter>
        <BookingProvider>
          <UnitBookingWidget listingId={10} listingName="Garden Villa" maxGuests={4} />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();

    const strip = screen.getByTestId('bw-live-ota-comparison');
    expect(strip.textContent).toContain('Booking.com');
    expect(strip.textContent).toContain('1,483');
  });

  it('does not render bw-live-ota-comparison when connectedOtaComparisons is empty', async () => {
    const start = addDays(getIstStartOfDay(new Date()), 10);
    const end = addDays(start, 2);
    window.history.replaceState({}, '', `/homes/atlas-homes/10?checkIn=${toISODate(start)}&checkOut=${toISODate(end)}&guests=2`);

    mocks.fetchGuestPriceBreakdown.mockResolvedValue({
      baseAmount: 8000,
      discountAmount: 0,
      losDiscountAmount: 0,
      lastMinuteDiscountAmount: 0,
      repeatGuestDiscountAmount: 0,
      longStayDiscountAmount: 0,
      convenienceFeeAmount: 0,
      convenienceFeePercent: 0,
      touristTaxAmount: 0,
      gstPercent: 5,
      gstAmount: 400,
      finalAmount: 8400,
      connectedOtaComparisons: [],
    });

    render(
      <MemoryRouter>
        <BookingProvider>
          <UnitBookingWidget listingId={10} listingName="Garden Villa" maxGuests={4} />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.queryByTestId('bw-live-ota-comparison')).toBeNull();
  });
});
