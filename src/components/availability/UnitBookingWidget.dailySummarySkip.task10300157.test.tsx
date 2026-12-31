/**
 * TASK-10300157: UnitBookingWidget must not request catalog-wide
 * GET /api/pricing/daily-summary (without listingId) while listingId is
 * missing or invalid. Once listingId resolves, it fires exactly one
 * listing-scoped request and renders the home's nightly price.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, renderHook, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { settle } from '../../test/settle';
import {
  invalidateDailyPricingCache,
  useDailyPricingSummary,
} from '@/hooks/useDailyPricingSummary';

vi.mock('@/runtime-config', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  hasRuntimeConfig: () => true,
}));
vi.mock('@/tenant/tenantContext', () => ({
  getTenantContext: () => ({
    slug: 'atlas',
    name: 'Atlastays',
    paymentProvider: 'RAZORPAY',
    bookingMode: 'ONLINE',
  }),
}));
vi.mock('@/api/client', () => ({
  buildApiUrl: (path: string) => `http://localhost:5120${path}`,
  getApiHeaders: () => ({}),
  getStorefrontPricingHeaders: () => ({}),
  getOrderRequestHeaders: () => ({}),
}));
vi.mock('@/api/availabilityCalendarClient', () => ({
  dedupedAvailabilityCalendarFetch: async () =>
    new Response(JSON.stringify([]), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
}));
vi.mock('@/api/pricingClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/pricingClient')>()),
  fetchCalendarPricing: vi.fn(async () => ({
    dateToPrice: new Map<string, number>(),
    convenienceFeePercent: 0,
  })),
  fetchGuestPriceBreakdown: vi.fn(async () => null),
  fetchPublicListingRatePlans: vi.fn(async () => []),
}));
vi.mock('@/api/listingClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/listingClient')>()),
  fetchPublicListings: vi.fn(async () => []),
  fetchListingCotAvailability: vi.fn(async () => null),
}));
vi.mock('@/contexts/BookingContext', () => ({
  useBooking: () => ({
    booking: { checkIn: null, checkOut: null, guests: 2 },
    updateBooking: vi.fn(),
  }),
}));
vi.mock('@/contexts/ListingPhotosContext', () => ({
  useListingPhotosFromApi: () => ({ getUrlsForListingId: () => undefined }),
}));
vi.mock('@/components/FomoBar', () => ({ default: () => null }));
vi.mock('@/lib/events', () => ({ track: vi.fn() }));

import UnitBookingWidget from './UnitBookingWidget';

const DAILY_SUMMARY_BODY = {
  date: '2026-12-31',
  listings: [
    {
      listingId: 42,
      listingName: 'Villa 42',
      baseAmount: 5000,
      discountAmount: 500,
      convenienceFeePercent: 0,
      finalAmount: 4500,
      globalDiscountPercent: 10,
    },
  ],
};

describe('UnitBookingWidget daily-summary skip (TASK-10300157)', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  const dailySummaryUrls = () =>
    fetchMock.mock.calls
      .map(([input]) => String(input))
      .filter((url) => url.includes('/api/pricing/daily-summary'));

  beforeEach(() => {
    invalidateDailyPricingCache();
    fetchMock = vi.fn(async (input: unknown) => {
      const url = String(input);
      if (url.includes('/api/pricing/daily-summary')) {
        return new Response(JSON.stringify(DAILY_SUMMARY_BODY), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response('[]', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    invalidateDailyPricingCache();
    vi.unstubAllGlobals();
  });

  it('fires zero daily-summary requests while listingId is missing or invalid, then fires exactly one scoped request and renders the price once listingId resolves', async () => {
    const { rerender } = render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={undefined}
          propertyId={3}
          listingName="Villa 42"
          propertySlug="villa-42"
          unitSlug="42"
        />
      </MemoryRouter>,
    );
    await settle();
    expect(dailySummaryUrls()).toHaveLength(0);

    for (const invalidId of [0, -7, '', '   ', 'abc'] as Array<string | number>) {
      rerender(
        <MemoryRouter>
          <UnitBookingWidget
            listingId={invalidId}
            propertyId={3}
            listingName="Villa 42"
            propertySlug="villa-42"
            unitSlug="42"
          />
        </MemoryRouter>,
      );
      await settle();
      expect(dailySummaryUrls()).toHaveLength(0);
    }

    rerender(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={42}
          propertyId={3}
          listingName="Villa 42"
          propertySlug="villa-42"
          unitSlug="42"
        />
      </MemoryRouter>,
    );
    await settle();

    const urls = dailySummaryUrls();
    expect(urls).toHaveLength(1);
    expect(new URL(urls[0]).searchParams.get('listingId')).toBe('42');
    expect(screen.getByTestId('bw-per-night-price')).toHaveTextContent(/4,500/);
  });

  it('handles string numeric listingId once resolved without firing a catalog-wide request', async () => {
    const { rerender } = render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={undefined}
          propertyId={3}
          listingName="Villa 42"
          propertySlug="villa-42"
          unitSlug="42"
        />
      </MemoryRouter>,
    );
    await settle();
    expect(dailySummaryUrls()).toHaveLength(0);

    rerender(
      <MemoryRouter>
        <UnitBookingWidget
          listingId="42"
          propertyId={3}
          listingName="Villa 42"
          propertySlug="villa-42"
          unitSlug="42"
        />
      </MemoryRouter>,
    );
    await settle();

    const urls = dailySummaryUrls();
    expect(urls).toHaveLength(1);
    expect(new URL(urls[0]).searchParams.get('listingId')).toBe('42');
    expect(screen.getByTestId('bw-per-night-price')).toHaveTextContent(/4,500/);
  });

  it('fetches immediately with listingId on mount when listingId is already known', async () => {
    render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={42}
          propertyId={3}
          listingName="Villa 42"
          propertySlug="villa-42"
          unitSlug="42"
        />
      </MemoryRouter>,
    );
    await settle();

    const urls = dailySummaryUrls();
    expect(urls).toHaveLength(1);
    expect(new URL(urls[0]).searchParams.get('listingId')).toBe('42');
    expect(screen.getByTestId('bw-per-night-price')).toHaveTextContent(/4,500/);
  });

  it('preserves catalog-wide daily-summary fetch when useDailyPricingSummary() is called without skip (SearchPage / FavoritesPage)', async () => {
    const { result } = renderHook(() => useDailyPricingSummary());
    await settle();

    const urls = dailySummaryUrls();
    expect(urls).toHaveLength(1);
    expect(new URL(urls[0]).searchParams.has('listingId')).toBe(false);
    expect(result.current.getListingPricing(42)?.actualPrice).toBe(4500);
  });
});
