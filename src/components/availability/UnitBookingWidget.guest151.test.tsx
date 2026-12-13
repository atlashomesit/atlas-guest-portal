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

describe('GUEST-151: Pre-filled URL hydration eliminates aborted rate-plans request and activates Reserve immediately', () => {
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

  it('hydrates ?checkIn=&checkOut=&guests= on render 0, fires zero undated rate-plan requests, and enables Reserve immediately once pricing settles', async () => {
    const start = addDays(getIstStartOfDay(new Date()), 10);
    const end = addDays(start, 1);
    const ci = toISODate(start);
    const co = toISODate(end);
    window.history.replaceState({}, '', `/homes/atlas-homes/1?checkIn=${ci}&checkOut=${co}&guests=2&src=ai_receptionist&tenant=atlas`);

    const ratePlanSignals: AbortSignal[] = [];
    let resolveRatePlans!: (plans: unknown[]) => void;
    mocks.fetchPublicListingRatePlans.mockImplementation((_lid, _ci, _co, _guests, signal: AbortSignal) => {
      ratePlanSignals.push(signal);
      return new Promise((res) => {
        resolveRatePlans = res;
      });
    });

    mocks.fetchGuestPriceBreakdown.mockResolvedValue({
      baseAmount: 4000,
      discountAmount: 1000,
      convenienceFeePercent: 3,
      convenienceFeeAmount: 90,
      gstPercent: 0,
      gstAmount: 0,
      finalAmount: 3090,
      nights: 1,
      originalNightlyRate: 4000,
      discountedNightlyRate: 3000,
    });

    const { default: UnitBookingWidget } = await import('./UnitBookingWidget');
    await act(async () => {
      render(
        <MemoryRouter>
          <UnitBookingWidget
            listingId={1}
            propertyId={1}
            listingName="Atlas 101"
            propertySlug="atlas-homes"
            unitSlug="1"
            minStayNights={1}
            cancellationTier="Flexible"
          />
        </MemoryRouter>,
      );
    });
    await settle();

    // Zero undated pre-mount rate-plans call; first and only call already carries checkIn & checkOut!
    expect(mocks.fetchPublicListingRatePlans).toHaveBeenCalledTimes(1);
    expect(mocks.fetchPublicListingRatePlans.mock.calls[0][1]).toBe(ci);
    expect(mocks.fetchPublicListingRatePlans.mock.calls[0][2]).toBe(co);
    expect(ratePlanSignals[0].aborted).toBe(false);

    // Reserve is already enabled once the first server quote settles (no "Loading price…" noise either)
    const reserveBtn = screen.getByTestId('guest-booking-submit') as HTMLButtonElement;
    expect(reserveBtn.disabled).toBe(false);
    expect(screen.queryByText('Loading price…')).toBeNull();

    // When rate-plans resolves and selects the default plan, Reserve MUST STAY enabled without stalling!
    mocks.fetchGuestPriceBreakdown.mockImplementation(() => new Promise(() => {}));
    await act(async () => {
      resolveRatePlans([
        {
          id: 42,
          name: 'Double (DEFAULT)',
          isDefault: true,
          guests: 2,
          effectiveNightlyRate: 3000,
        },
      ]);
    });
    await settle();
    expect((screen.getByTestId('guest-booking-submit') as HTMLButtonElement).disabled).toBe(false);
    expect(ratePlanSignals[0].aborted).toBe(false);
  });
});
