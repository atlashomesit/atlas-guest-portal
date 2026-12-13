/**
 * @vitest-environment jsdom
 *
 * MRP-106: Visible child count stepper & per-child age dropdowns inside UnitBookingWidget
 * syncing BookingContext.childAges, re-fetching public rate plans & guest breakdown with
 * childAges=[3, 9], displaying bw-children-fee-row, and forwarding childAges to checkout.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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

describe('MRP-106 - Visible child-age picker inside UnitBookingWidget', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mocks.fetchCalendarPricing.mockResolvedValue({ dateToPrice: new Map<string, number>(), convenienceFeePercent: 0 });
    mocks.fetchGuestGstBreakdown.mockResolvedValue(null);
    mocks.fetchPublicListingRatePlans.mockResolvedValue([
      {
        id: 50,
        listingId: 10,
        name: 'Standard Rate',
        isDefault: true,
        sortOrder: 0,
        baseNightlyRate: 4000,
        effectiveNightlyRate: 4000,
        totalStayAmount: 8000,
        guests: 2,
        cancellationPolicy: 'Flexible',
        cancellationSummary: null,
        refundFreeUntilUtc: null,
        mealPlanCode: 'RO',
        mealPlanLabel: null,
        isDerived: false,
        guestQuote: null,
        childFreeMaxAge: 5,
        childPaidMaxAge: 12,
        childNightlyRate: 500,
      },
    ]);
    mocks.fetchGuestPriceBreakdown.mockImplementation(
      (_lid: unknown, _ci: unknown, _co: unknown, _sig: unknown, _rpId: unknown, _guests: unknown, _slug: unknown, _b: unknown, _p: unknown, childAges?: number[] | null) => {
        const payingKids = (childAges ?? []).filter((a) => a > 5 && a <= 12).length;
        const childFee = payingKids * 500 * 2;
        return Promise.resolve({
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
          gstAmount: Math.round((8000 + childFee) * 0.05),
          finalAmount: 8000 + childFee + Math.round((8000 + childFee) * 0.05),
          childChargeAmount: childFee,
          childPricingSummary: childFee > 0 ? `Children (ages ${(childAges ?? []).join(', ')})` : undefined,
          childAges: childAges ?? [],
        });
      },
    );
    vi.stubGlobal('fetch', vi.fn(async () => new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } })));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
  });

  it('adds 2 children (ages 3 and 9), passes childAges=[3,9] to rate plans & breakdown, and displays bw-children-fee-row', async () => {
    const start = addDays(getIstStartOfDay(new Date()), 10);
    const end = addDays(start, 2);
    const ci = toISODate(start);
    const co = toISODate(end);
    window.history.replaceState({}, '', `/homes/atlas-homes/10?checkIn=${ci}&checkOut=${co}&guests=2`);

    render(
      <MemoryRouter>
        <BookingProvider>
          <UnitBookingWidget
            listingId={10}
            listingName="Family Villa"
            maxGuests={6}
            propertySlug="atlas-homes"
            unitSlug="family-villa"
          />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();

    // Open guests popover
    fireEvent.click(document.getElementById('unit-booking-guests')!);
    expect(screen.getByTestId('bw-children-count')).toHaveTextContent('0');
    expect(screen.getByTestId('bw-children-selector')).toHaveTextContent(/Ages 0–5 free/i);

    // Add 2 children
    fireEvent.click(screen.getByTestId('bw-children-increase'));
    fireEvent.click(screen.getByTestId('bw-children-increase'));
    expect(screen.getByTestId('bw-children-count')).toHaveTextContent('2');

    // Set Child 1 age = 3 (free), Child 2 age = 9 (paying)
    fireEvent.change(screen.getByTestId('bw-child-age-0'), { target: { value: '3' } });
    fireEvent.change(screen.getByTestId('bw-child-age-1'), { target: { value: '9' } });
    await settle();

    // Both fetchPublicListingRatePlans and fetchGuestPriceBreakdown receive [3, 9]
    const ratePlanCalls = mocks.fetchPublicListingRatePlans.mock.calls;
    expect(ratePlanCalls.some((c) => Array.isArray(c[6]) && c[6].join(',') === '3,9')).toBe(true);

    const breakdownCalls = mocks.fetchGuestPriceBreakdown.mock.calls;
    expect(breakdownCalls.some((c) => Array.isArray(c[9]) && c[9].join(',') === '3,9')).toBe(true);

    // Child surcharge line renders in breakdown
    const childRow = screen.getByTestId('bw-children-fee-row');
    expect(childRow).toHaveTextContent(/1,000/);
  });
});
