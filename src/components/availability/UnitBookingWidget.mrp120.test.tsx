import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { addDays } from 'date-fns';
import { toISODate } from '@/utils/dateRange';
import { getIstStartOfDay } from '@/utils/date';
import { BookingProvider } from '@/contexts/BookingContext';
import { settle } from '@/test/settle';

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
vi.mock('@/api/pricingClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/pricingClient')>();
  return {
    ...actual,
    fetchCalendarPricing: mocks.fetchCalendarPricing,
    fetchGuestGstBreakdown: mocks.fetchGuestGstBreakdown,
    fetchGuestPriceBreakdown: mocks.fetchGuestPriceBreakdown,
    fetchPublicListingRatePlans: mocks.fetchPublicListingRatePlans,
  };
});
vi.mock('@/api/listingClient', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  fetchPublicListings: async () => [],
}));
vi.mock('@/contexts/ListingPhotosContext', () => ({
  useListingPhotosFromApi: () => ({ getUrlsForListingId: () => undefined }),
}));
vi.mock('@/hooks/useDailyPricingSummary', () => ({
  useDailyPricingSummary: () => ({ data: null, loading: false, error: null, getListingPricing: () => null }),
}));
vi.mock('@/components/FomoBar', () => ({ default: () => null }));
vi.mock('@/lib/events', () => ({ track: vi.fn() }));
vi.mock('./AtlasBookingCalendar', () => ({ AtlasBookingCalendar: () => null }));

import UnitBookingWidget, { resolveRatePlanPublicTitle } from './UnitBookingWidget';

describe('MRP-120 — Guest-facing public title, description, and up to 3 benefit highlights on rate-plan cards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mocks.fetchCalendarPricing.mockResolvedValue({ dateToPrice: new Map<string, number>(), convenienceFeePercent: 0 });
    mocks.fetchGuestGstBreakdown.mockResolvedValue(null);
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
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('never leaks internal SKU or default BAR names when publicTitle falls back to Name, while showing explicit publicTitle', () => {
    expect(resolveRatePlanPublicTitle({ name: 'OTA-NR-10', publicTitle: 'OTA-NR-10', mealPlanCode: 'EP', mealPlanLabel: 'Room Only' })).toBeNull();
    expect(resolveRatePlanPublicTitle({ name: 'Standard BAR', publicTitle: 'Standard BAR', mealPlanCode: 'EP', mealPlanLabel: 'Room Only' })).toBeNull();
    expect(resolveRatePlanPublicTitle({ name: 'OTA-NR-10', publicTitle: 'Early Saver Non-Refundable', mealPlanCode: 'EP', mealPlanLabel: 'Room Only' })).toBe('Early Saver Non-Refundable');
  });

  it('maps publicTitle, publicDescription, and caps benefitHighlights to 3 items in fetchPublicListingRatePlans', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([
      {
        id: 201,
        listingId: 10,
        name: 'OTA-NR-10',
        publicTitle: 'Weekend Saver',
        publicDescription: 'Best value for fixed travel plans.',
        benefitHighlights: ['Save 10% vs standard rate', 'Priority check-in', 'Free welcome drink', 'Fourth item dropped'],
        isDefault: false,
        sortOrder: 1,
        baseNightlyRate: 4000,
        effectiveNightlyRate: 3600,
        totalStayAmount: 7200,
        guests: 2,
        cancellationPolicy: 'NonRefundable',
        cancellationSummary: 'Non-refundable',
        mealPlanCode: 'CP',
        mealPlanLabel: 'Breakfast included',
        isDerived: true,
      },
    ]), { status: 200, headers: { 'content-type': 'application/json' } })));

    const actualPricing = await vi.importActual<typeof import('@/api/pricingClient')>('@/api/pricingClient');
    const plans = await actualPricing.fetchPublicListingRatePlans(10);
    expect(plans).toHaveLength(1);
    expect(plans[0].publicTitle).toBe('Weekend Saver');
    expect(plans[0].publicDescription).toBe('Best value for fixed travel plans.');
    expect(plans[0].benefitHighlights).toEqual([
      'Save 10% vs standard rate',
      'Priority check-in',
      'Free welcome drink',
    ]);
  });

  it('renders guest-facing publicTitle, publicDescription, and up to 3 benefit highlights on UnitBookingWidget rate cards without leaking internal Name', async () => {
    const start = addDays(getIstStartOfDay(new Date()), 12);
    const end = addDays(start, 2);
    window.localStorage.setItem(
      'atlasHeroSearch',
      JSON.stringify({ checkIn: toISODate(start), checkOut: toISODate(end), guests: 2, datesChosen: true }),
    );

    mocks.fetchPublicListingRatePlans.mockResolvedValue([
      {
        id: 301,
        listingId: 10,
        name: 'CORP-BAR-01',
        publicTitle: 'CORP-BAR-01',
        publicDescription: null,
        benefitHighlights: [],
        isDefault: true,
        sortOrder: 0,
        baseNightlyRate: 4500,
        effectiveNightlyRate: 4500,
        totalStayAmount: 9000,
        guests: 2,
        cancellationPolicy: 'Flexible',
        cancellationSummary: 'Free cancellation up to 48 hours before check-in',
        refundFreeUntilUtc: null,
        mealPlanCode: 'EP',
        mealPlanLabel: 'Room Only',
        isDerived: false,
        guestQuote: null,
      },
      {
        id: 302,
        listingId: 10,
        name: 'OTA-NR-10',
        publicTitle: 'Monsoon Retreat with Breakfast',
        publicDescription: 'Includes freshly brewed filter coffee and home-style breakfast.',
        benefitHighlights: ['Complimentary breakfast for all guests', 'Late checkout till 1 PM', 'Free high-speed Wi-Fi', 'Dropped 4th highlight'],
        isDefault: false,
        sortOrder: 1,
        baseNightlyRate: 5000,
        effectiveNightlyRate: 4500,
        totalStayAmount: 9000,
        guests: 2,
        cancellationPolicy: 'NonRefundable',
        cancellationSummary: 'Non-refundable',
        refundFreeUntilUtc: null,
        mealPlanCode: 'CP',
        mealPlanLabel: 'Breakfast included',
        isDerived: true,
        guestQuote: null,
      },
    ]);

    await act(async () => {
      render(
        <MemoryRouter>
          <BookingProvider>
            <UnitBookingWidget listingId={10} propertyId={1} listingName="Villa" propertySlug="villa" unitSlug="10" />
          </BookingProvider>
        </MemoryRouter>,
      );
    });
    await settle();
    await settle();

    // Internal SKU code never leaks on Plan 301 or Plan 302
    expect(screen.queryByTestId('rate-plan-public-title-301')).toBeNull();
    expect(screen.getByTestId('bw-rate-plan-selector').textContent).not.toContain('CORP-BAR-01');
    expect(screen.getByTestId('bw-rate-plan-selector').textContent).not.toContain('OTA-NR-10');

    // Plan 302 renders guest-facing publicTitle, description, and max 3 benefit highlights
    expect(screen.getByTestId('rate-plan-public-title-302')).toHaveTextContent('Monsoon Retreat with Breakfast');
    expect(screen.getByTestId('rate-plan-public-description-302')).toHaveTextContent('freshly brewed filter coffee');
    const hlList = screen.getByTestId('rate-plan-benefit-highlights-302');
    const items = hlList.querySelectorAll('li');
    expect(items).toHaveLength(3);
    expect(hlList.textContent).toContain('Complimentary breakfast for all guests');
    expect(hlList.textContent).toContain('Late checkout till 1 PM');
    expect(hlList.textContent).toContain('Free high-speed Wi-Fi');
    expect(hlList.textContent).not.toContain('Dropped 4th highlight');
  });
});
