/**
 * @vitest-environment jsdom
 *
 * GCP-079: When listing.infantsCountTowardGuestLimit is true, UnitBookingWidget counts infants
 * against maxGuests (preventing over-limit selection and showing a plain limit note) while
 * leaving false 100% unchanged and never charging for infants.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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

describe('GCP-079 - UnitBookingWidget infantsCountTowardGuestLimit', () => {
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
    window.history.replaceState({}, '', '/');
  });

  it('when infantsCountTowardGuestLimit is false (default), 2 guests + 1 infant in a max-2 room stays at 2 guests with no infant-cap note', async () => {
    window.history.replaceState({}, '', '/unit?checkIn=2027-07-10&checkOut=2027-07-12&guests=2&infants=1');

    render(
      <MemoryRouter>
        <BookingProvider>
          <UnitBookingWidget
            listingId={10}
            propertyId={3}
            listingName="Room A"
            propertySlug="p"
            unitSlug="u"
            maxGuests={2}
            infantsCountTowardGuestLimit={false}
          />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    expect(screen.queryByTestId('bw-infants-limit-note')).not.toBeInTheDocument();
    expect(screen.getByText('2 guests')).toBeInTheDocument();
  });

  it('when infantsCountTowardGuestLimit is true, clamps 2 guests + 1 infant in a max-2 room to 1 guest, disables +, shows plain limit note, and quotes for 1 guest (free infant)', async () => {
    window.history.replaceState({}, '', '/unit?checkIn=2027-07-10&checkOut=2027-07-12&guests=2&infants=1');

    render(
      <MemoryRouter>
        <BookingProvider>
          <UnitBookingWidget
            listingId={10}
            propertyId={3}
            listingName="Room A"
            propertySlug="p"
            unitSlug="u"
            maxGuests={2}
            infantsCountTowardGuestLimit={true}
          />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    // Plain limit note visible
    const note = screen.getByTestId('bw-infants-limit-note');
    expect(note.textContent).toMatch(/infants count toward/i);
    expect(note.textContent).toMatch(/free/i);

    // Guest count clamped to 1 (1 guest + 1 infant = 2 max)
    expect(screen.getByText(/1 guest/i)).toBeInTheDocument();

    // Open guest popover and verify '+' is disabled so guest cannot exceed 1 + 1 infant = 2
    fireEvent.click(screen.getByRole('button', { name: /guests/i }));
    const incBtn = screen.getByRole('button', { name: /increase guests/i });
    expect(incBtn).toBeDisabled();

    // Pricing quote was requested for guests=1 (arg index 5; never adding infant to paid guest count)
    const quotedGuestCounts = mocks.fetchGuestPriceBreakdown.mock.calls.map((c) => c[5]);
    expect(quotedGuestCounts.length).toBeGreaterThan(0);
    expect(quotedGuestCounts[quotedGuestCounts.length - 1]).toBe(1);
  });

  it('when infantsCountTowardGuestLimit is true and infants alone meet or exceed maxGuests, blocks Reserve with plain note', async () => {
    window.history.replaceState({}, '', '/unit?checkIn=2027-07-10&checkOut=2027-07-12&guests=1&infants=2');

    render(
      <MemoryRouter>
        <BookingProvider>
          <UnitBookingWidget
            listingId={10}
            propertyId={3}
            listingName="Room A"
            propertySlug="p"
            unitSlug="u"
            maxGuests={2}
            infantsCountTowardGuestLimit={true}
          />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    expect(screen.getByTestId('bw-infants-over-limit')).toBeInTheDocument();
    expect(screen.getByTestId('guest-booking-submit')).toBeDisabled();
  });
});
