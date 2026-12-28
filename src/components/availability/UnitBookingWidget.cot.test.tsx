/**
 * @vitest-environment jsdom
 *
 * NEW-GCP-117-FE (Row 14): Baby cot availability on UnitBookingWidget via PublicListingDto
 * and GET /api/listings/{listingId}/cot-availability?checkIn&checkOut.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { BookingProvider } from '@/contexts/BookingContext';
import { settle } from '../../test/settle';

const mocks = vi.hoisted(() => ({
  fetchCalendarPricing: vi.fn(),
  fetchGuestGstBreakdown: vi.fn(),
  fetchGuestPriceBreakdown: vi.fn(),
  fetchPublicListingRatePlans: vi.fn(),
  fetchMultiRoomOptions: vi.fn(),
}));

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
    allowMultiRoomBooking: false,
  }),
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
vi.mock('@/api/multiRoomClient', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  fetchMultiRoomOptions: mocks.fetchMultiRoomOptions,
}));
vi.mock('@/api/listingClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/listingClient')>()),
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

describe('NEW-GCP-117-FE - UnitBookingWidget baby cot availability', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mocks.fetchCalendarPricing.mockResolvedValue({ dateToPrice: new Map<string, number>(), convenienceFeePercent: 0 });
    mocks.fetchGuestGstBreakdown.mockResolvedValue(null);
    mocks.fetchGuestPriceBreakdown.mockResolvedValue(null);
    mocks.fetchPublicListingRatePlans.mockResolvedValue([]);
    mocks.fetchMultiRoomOptions.mockResolvedValue({ enabled: false, rooms: [] });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
  });

  it('shows "Baby cot available (free)" when cot-availability returns freeForDates > 0 and optionalFeeInr = 0', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/listings/10/cot-availability')) {
        return new Response(
          JSON.stringify({ cotAvailable: true, totalOwned: 2, freeForDates: 2, optionalFeeInr: 0 }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchMock);
    window.history.replaceState({}, '', '/unit?checkIn=2027-07-10&checkOut=2027-07-12&guests=2');

    render(
      <MemoryRouter>
        <BookingProvider>
          <UnitBookingWidget
            listingId={10}
            propertyId={3}
            listingName="Family Room"
            propertySlug="p"
            unitSlug="u"
            maxGuests={4}
            cotAvailable={true}
            cotTotalOwned={2}
            cotOptionalFeeInr={0}
          />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    const badge = screen.getByTestId('bw-cot-availability');
    expect(badge).toHaveTextContent(/Baby cot available \(free\)/i);
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/api/listings/10/cot-availability'))).toBe(true);
  });

  it('shows fee when optionalFeeInr > 0 and freeForDates > 0', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes('/api/listings/10/cot-availability')) {
          return new Response(
            JSON.stringify({ cotAvailable: true, totalOwned: 1, freeForDates: 1, optionalFeeInr: 500 }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } });
      }),
    );

    render(
      <MemoryRouter>
        <BookingProvider>
          <UnitBookingWidget
            listingId={10}
            propertyId={3}
            listingName="Family Room"
            propertySlug="p"
            unitSlug="u"
            maxGuests={4}
            cotAvailable={true}
            cotTotalOwned={1}
            cotOptionalFeeInr={500}
          />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    const badge = screen.getByTestId('bw-cot-availability');
    expect(badge).toHaveTextContent(/Baby cot available \(\+.*500\)/i);
  });

  it('shows "No baby cots free for these dates" when freeForDates === 0', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes('/api/listings/10/cot-availability')) {
          return new Response(
            JSON.stringify({ cotAvailable: true, totalOwned: 1, freeForDates: 0, optionalFeeInr: 0 }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } });
      }),
    );

    render(
      <MemoryRouter>
        <BookingProvider>
          <UnitBookingWidget
            listingId={10}
            propertyId={3}
            listingName="Family Room"
            propertySlug="p"
            unitSlug="u"
            maxGuests={4}
            cotAvailable={true}
            cotTotalOwned={1}
            cotOptionalFeeInr={0}
          />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    expect(screen.getByTestId('bw-cot-availability')).toHaveTextContent(/No baby cots free for these dates/i);
  });

  it('renders no baby cot notice when cotAvailable is false', async () => {
    render(
      <MemoryRouter>
        <BookingProvider>
          <UnitBookingWidget
            listingId={10}
            propertyId={3}
            listingName="Standard Room"
            propertySlug="p"
            unitSlug="u"
            maxGuests={2}
            cotAvailable={false}
          />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    expect(screen.queryByTestId('bw-cot-availability')).toBeNull();
  });
});
