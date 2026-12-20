import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { addDays } from 'date-fns';
import { toISODate } from '@/utils/dateRange';
import { getIstStartOfDay } from '@/utils/date';
import { BookingProvider } from '@/contexts/BookingContext';
import CancellationMilestoneTimeline, { RatePlanCancellationTimeline } from './CancellationMilestoneTimeline';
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
vi.mock('@/components/availability/AtlasBookingCalendar', () => ({ AtlasBookingCalendar: () => null }));

import UnitBookingWidget from '@/components/availability/UnitBookingWidget';

describe('MRP-121 — Multi-step tiered cancellation milestone timeline on rate plan cards and checkout', () => {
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

  it('renders ordered multi-step refund milestones in RatePlanCancellationTimeline and CancellationMilestoneTimeline', () => {
    const tiers = [
      { daysBeforeCheckIn: 7, refundPercent: 50 },
      { daysBeforeCheckIn: 14, refundPercent: 100 },
      { daysBeforeCheckIn: 0, refundPercent: 0 },
    ];

    const { unmount } = render(
      <CancellationMilestoneTimeline
        checkInDate="2027-03-20T14:00:00Z"
        cancellationTier="Moderate"
        cancellationTiers={tiers}
      />,
    );

    const timeline = screen.getByTestId('cancellation-milestone-timeline');
    expect(timeline.textContent).toContain('Cancellation refund schedule');
    // Ordered descending: 14+ days (100%), 7+ days (50%), <1 day (0%)
    expect(screen.getByTestId('cancellation-milestone-timeline-step-0').textContent).toContain('14+ days before check-in');
    expect(screen.getByTestId('cancellation-milestone-timeline-step-0').textContent).toContain('100% refund');
    expect(screen.getByTestId('cancellation-milestone-timeline-step-1').textContent).toContain('7+ days before check-in');
    expect(screen.getByTestId('cancellation-milestone-timeline-step-1').textContent).toContain('50% refund');
    expect(screen.getByTestId('cancellation-milestone-timeline-step-2').textContent).toContain('Less than 1 day before check-in');
    expect(screen.getByTestId('cancellation-milestone-timeline-step-2').textContent).toContain('No refund (0%)');
    unmount();

    render(<RatePlanCancellationTimeline tiers={tiers} compact testId="compact-tiers" />);
    expect(screen.getByTestId('compact-tiers-step-0').textContent).toContain('100% refund');
    expect(screen.getByTestId('compact-tiers-step-2').textContent).toContain('No refund (0%)');
  });

  it('maps cancellationTiers and cancellationTimelineSummary in fetchPublicListingRatePlans', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([
      {
        id: 401,
        listingId: 10,
        name: 'Peak Stepped Plan',
        isDefault: false,
        sortOrder: 0,
        baseNightlyRate: 6000,
        effectiveNightlyRate: 6000,
        totalStayAmount: 12000,
        guests: 2,
        cancellationPolicy: 'Moderate',
        cancellationSummary: '14+ days before check-in: 100% refund · 7+ days before check-in: 50% refund',
        cancellationTimelineSummary: '14+ days before check-in: 100% refund · 7+ days before check-in: 50% refund',
        cancellationTiers: [
          { daysBeforeCheckIn: 7, refundPercent: 50 },
          { daysBeforeCheckIn: 14, refundPercent: 100 },
        ],
        mealPlanCode: 'EP',
        mealPlanLabel: 'Room Only',
        isDerived: false,
      },
    ]), { status: 200, headers: { 'content-type': 'application/json' } })));

    const actualPricing = await vi.importActual<typeof import('@/api/pricingClient')>('@/api/pricingClient');
    const plans = await actualPricing.fetchPublicListingRatePlans(10);
    expect(plans[0].cancellationTiers).toEqual([
      { daysBeforeCheckIn: 14, refundPercent: 100 },
      { daysBeforeCheckIn: 7, refundPercent: 50 },
    ]);
    expect(plans[0].cancellationTimelineSummary).toContain('14+ days before check-in: 100% refund');
  });

  it('renders the visual stepped cancellation timeline directly on UnitBookingWidget rate plan cards', async () => {
    const start = addDays(getIstStartOfDay(new Date()), 20);
    const end = addDays(start, 2);
    window.localStorage.setItem(
      'atlasHeroSearch',
      JSON.stringify({ checkIn: toISODate(start), checkOut: toISODate(end), guests: 2, datesChosen: true }),
    );

    mocks.fetchPublicListingRatePlans.mockResolvedValue([
      {
        id: 501,
        listingId: 10,
        name: 'Standard BAR',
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
        id: 502,
        listingId: 10,
        name: 'Peak Protection',
        isDefault: false,
        sortOrder: 1,
        baseNightlyRate: 5000,
        effectiveNightlyRate: 5000,
        totalStayAmount: 10000,
        guests: 2,
        cancellationPolicy: 'Moderate',
        cancellationSummary: '14+ days before check-in: 100% refund · 7+ days before check-in: 50% refund · Less than 1 day before check-in: 0% refund',
        cancellationTimelineSummary: '14+ days before check-in: 100% refund · 7+ days before check-in: 50% refund · Less than 1 day before check-in: 0% refund',
        cancellationTiers: [
          { daysBeforeCheckIn: 14, refundPercent: 100 },
          { daysBeforeCheckIn: 7, refundPercent: 50 },
          { daysBeforeCheckIn: 0, refundPercent: 0 },
        ],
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

    const tiersEl = screen.getByTestId('rate-plan-cancel-tiers-502');
    expect(tiersEl.textContent).toContain('14+ days before check-in');
    expect(tiersEl.textContent).toContain('100% refund');
    expect(tiersEl.textContent).toContain('7+ days before check-in');
    expect(tiersEl.textContent).toContain('50% refund');
    expect(tiersEl.textContent).toContain('No refund (0%)');
  });
});
