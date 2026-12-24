/**
 * @vitest-environment jsdom
 *
 * GCP-021: children picked in search (?children=1) arrive on the room page as children with an age to pick, not as adults.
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

describe('GCP-021 - children from search stay children', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.history.replaceState({}, '', '/unit?guests=3&adults=2&children=1');
    mocks.fetchCalendarPricing.mockResolvedValue({ dateToPrice: new Map<string, number>(), convenienceFeePercent: 0 });
    mocks.fetchGuestGstBreakdown.mockResolvedValue(null);
    mocks.fetchGuestPriceBreakdown.mockResolvedValue(null);
    mocks.fetchPublicListingRatePlans.mockResolvedValue([]);
  });
  afterEach(() => {
    cleanup();
    window.history.replaceState({}, '', '/');
  });

  it('shows 2 adults and 1 child with an age to pick', async () => {
    render(
      <MemoryRouter>
        <BookingProvider>
          <UnitBookingWidget listingId={10} propertyId={3} listingName="Villa" propertySlug="p" unitSlug="u" maxGuests={6} />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();

    fireEvent.click(document.querySelector('.bw-guests button') as HTMLButtonElement);

    expect(screen.getByTestId('bw-children-count')).toHaveTextContent('1');
    expect(screen.getByTestId('bw-child-age-0')).toBeInTheDocument();
    expect(document.querySelector('.bw-counter-val')).toHaveTextContent('2');
  });
});
