/**
 * @vitest-environment jsdom
 *
 * MRP-111: PrivatePromoAndBlendedStayCard is mounted inside UnitBookingWidget,
 * unlocks PrivatePromo rate plans via ?rateCode= / ?promoCode= on /api/listings/{id}/rate-plans/public,
 * refreshes public rate plans with the unlocked rateCode, and renders blended stay nightly rates.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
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

describe('MRP-111 — UnitBookingWidget PrivatePromoAndBlendedStayCard mounting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mocks.fetchCalendarPricing.mockResolvedValue({ dateToPrice: new Map<string, number>(), convenienceFeePercent: 0 });
    mocks.fetchGuestGstBreakdown.mockResolvedValue(null);
    mocks.fetchGuestPriceBreakdown.mockResolvedValue({
      baseAmount: 7700,
      discountAmount: 0,
      losDiscountAmount: 0,
      lastMinuteDiscountAmount: 0,
      repeatGuestDiscountAmount: 0,
      longStayDiscountAmount: 0,
      convenienceFeeAmount: 0,
      convenienceFeePercent: 0,
      touristTaxAmount: 0,
      gstPercent: 5,
      gstAmount: 385,
      finalAmount: 8085,
    });
    mocks.fetchPublicListingRatePlans.mockResolvedValue([
      {
        id: 101,
        listingId: 10,
        name: 'Standard BAR',
        isDefault: true,
        sortOrder: 0,
        baseNightlyRate: 4500,
        effectiveNightlyRate: 4500,
        totalStayAmount: 9000,
        guests: 2,
        cancellationPolicy: 'Flexible',
        cancellationSummary: 'Free cancellation',
        refundFreeUntilUtc: null,
        mealPlanCode: 'EP',
        mealPlanLabel: 'Room Only',
        isDerived: false,
        guestQuote: null,
      },
    ]);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
  });

  it('mounts PrivatePromoAndBlendedStayCard, unlocks private promo via rateCode, and renders blended stay nights', async () => {
    const start = addDays(getIstStartOfDay(new Date()), 10);
    const end = addDays(start, 2);
    const startIso = toISODate(start);
    const nextIso = toISODate(addDays(start, 1));
    window.history.replaceState({}, '', `/homes/atlas-homes/10?checkIn=${startIso}&checkOut=${toISODate(end)}&guests=2`);

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/listings/10/rate-plans/public')) {
        return new Response(
          JSON.stringify([
            {
              id: 202,
              name: 'VIP Secret Offer',
              baseNightlyRate: 3200,
              effectiveNightlyRate: 3200,
              visibilityMode: 'PrivatePromo',
              isPrivatePromoUnlocked: true,
              allowMixedRateBlendedStay: true,
              blendedNights: [
                { date: startIso, rate: 3200, sourcePlanName: 'VIP Secret Offer', isPromoNight: true },
                { date: nextIso, rate: 4500, sourcePlanName: 'Standard BAR', isPromoNight: false },
              ],
            },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <BookingProvider>
          <UnitBookingWidget listingId={10} listingName="Garden Villa" maxGuests={4} />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.getByTestId('private-promo-blended-card')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Private offer voucher code'), { target: { value: 'VIP2026' } });
    fireEvent.click(screen.getByRole('button', { name: 'Unlock Offer' }));

    await waitFor(() => {
      expect(screen.getByTestId('unlocked-private-offers')).toHaveTextContent('VIP Secret Offer');
    });

    const unlockCall = fetchMock.mock.calls.find((c) => String(c[0]).includes('/api/listings/10/rate-plans/public'));
    expect(unlockCall).toBeDefined();
    expect(String(unlockCall![0])).toContain('promoCode=VIP2026');
    expect(String(unlockCall![0])).toContain('rateCode=VIP2026');

    await waitFor(() => {
      expect(screen.getByTestId('blended-nightly-breakdown')).toHaveTextContent('VIP Secret Offer');
      expect(screen.getByTestId('blended-nightly-breakdown')).toHaveTextContent('Standard BAR');
    });

    // Re-fetched public rate plans with the unlocked rateCode as 8th argument
    expect(mocks.fetchPublicListingRatePlans).toHaveBeenLastCalledWith(
      10,
      startIso,
      toISODate(end),
      2,
      expect.any(AbortSignal),
      null,
      null,
      'VIP2026',
    );
  });

  it('picks up ?rateCode= from the initial URL and passes it to fetchPublicListingRatePlans', async () => {
    const start = addDays(getIstStartOfDay(new Date()), 10);
    const end = addDays(start, 2);
    const startIso = toISODate(start);
    const nextIso = toISODate(addDays(start, 1));
    window.history.replaceState(
      {},
      '',
      `/homes/atlas-homes/10?checkIn=${startIso}&checkOut=${toISODate(end)}&guests=2&rateCode=CORP99`,
    );

    mocks.fetchPublicListingRatePlans.mockResolvedValue([
      {
        id: 303,
        listingId: 10,
        name: 'Corporate Secret',
        isDefault: false,
        sortOrder: 1,
        baseNightlyRate: 3000,
        effectiveNightlyRate: 3000,
        totalStayAmount: 7500,
        guests: 2,
        cancellationPolicy: 'Flexible',
        cancellationSummary: 'Free cancellation',
        refundFreeUntilUtc: null,
        mealPlanCode: 'CP',
        mealPlanLabel: 'Breakfast Included',
        isDerived: false,
        guestQuote: null,
        visibilityMode: 'PrivatePromo',
        isPrivatePromoUnlocked: true,
        allowMixedRateBlendedStay: true,
        blendedNights: [
          { date: startIso, rate: 3000, sourcePlanName: 'Corporate Secret', isPromoNight: true },
          { date: nextIso, rate: 4500, sourcePlanName: 'Standard BAR', isPromoNight: false },
        ],
      },
    ]);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('[]', { status: 200 })));

    render(
      <MemoryRouter>
        <BookingProvider>
          <UnitBookingWidget listingId={10} listingName="Garden Villa" maxGuests={4} />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();

    expect(mocks.fetchPublicListingRatePlans).toHaveBeenCalledWith(
      10,
      startIso,
      toISODate(end),
      2,
      expect.any(AbortSignal),
      null,
      null,
      'CORP99',
    );
    expect(screen.getByTestId('blended-nightly-breakdown')).toHaveTextContent('Corporate Secret');
  });
});
