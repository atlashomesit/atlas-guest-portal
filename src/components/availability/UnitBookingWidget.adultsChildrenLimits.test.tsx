/**
 * @vitest-environment jsdom
 *
 * NEW-GCP-114 (Row 11): Per-room maxAdults & maxChildren steppers, labels, adults-only guard,
 * and server MAX_ADULTS_EXCEEDED / MAX_CHILDREN_EXCEEDED error surfacing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useState } from 'react';
import { AxiosError } from 'axios';
import { BookingProvider } from '@/contexts/BookingContext';
import { GuestTypeSelector, type GuestCounts } from '@/components/ui/GuestTypeSelector';
import { getOrderCreationGuestErrorMessage } from './unitBookingPaymentOrderErrors';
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

function SelectorHarness({
  maxCapacity = 4,
  maxAdults,
  maxChildren,
}: {
  maxCapacity?: number;
  maxAdults?: number | null;
  maxChildren?: number | null;
}) {
  const [value, setValue] = useState<GuestCounts>({ adults: 1, children: 0, infants: 0, pets: 0 });
  const [open, setOpen] = useState(true);
  return (
    <GuestTypeSelector
      value={value}
      onChange={setValue}
      maxCapacity={maxCapacity}
      maxAdults={maxAdults}
      maxChildren={maxChildren}
      isOpen={open}
      onToggle={() => setOpen((v) => !v)}
      onClose={() => setOpen(false)}
    />
  );
}

describe('NEW-GCP-114 - UnitBookingWidget & GuestTypeSelector maxAdults / maxChildren limits', () => {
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

  it('caps Adults stepper at maxAdults and Children stepper at maxChildren while showing clear limit label', async () => {
    window.history.replaceState({}, '', '/unit?checkIn=2027-07-10&checkOut=2027-07-12&guests=1');

    render(
      <MemoryRouter>
        <BookingProvider>
          <UnitBookingWidget
            listingId={10}
            propertyId={3}
            listingName="Family Suite"
            propertySlug="p"
            unitSlug="u"
            maxGuests={4}
            maxAdults={2}
            maxChildren={2}
          />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    // Limit label visible immediately
    expect(screen.getByTestId('bw-adults-children-limit')).toHaveTextContent(/Max 2 adults, 2 children/i);

    // Open guest popover
    fireEvent.click(screen.getByRole('button', { name: /guests/i }));
    const decAdults = screen.getByRole('button', { name: /decrease guests/i });
    const incAdults = screen.getByRole('button', { name: /increase guests/i });
    const incChildren = screen.getByTestId('bw-children-increase');

    // Starts at default 2 adults -> already capped at maxAdults=2 even though maxGuests=4
    expect(incAdults).toBeDisabled();
    // Decrement to 1 adult -> '+' re-enables, then disables again at maxAdults=2
    fireEvent.click(decAdults);
    expect(incAdults).not.toBeDisabled();
    fireEvent.click(incAdults);
    expect(incAdults).toBeDisabled();

    // Children can still increment up to maxChildren=2 (total = 4)
    expect(incChildren).not.toBeDisabled();
    fireEvent.click(incChildren);
    expect(screen.getByTestId('bw-children-count')).toHaveTextContent('1');
    fireEvent.click(incChildren);
    expect(screen.getByTestId('bw-children-count')).toHaveTextContent('2');
    expect(incChildren).toBeDisabled();
  });

  it('treats maxChildren === 0 as adults-only, disables adding children, and ignores URL ?children=1', async () => {
    window.history.replaceState({}, '', '/unit?checkIn=2027-07-10&checkOut=2027-07-12&guests=2&children=1');

    render(
      <MemoryRouter>
        <BookingProvider>
          <UnitBookingWidget
            listingId={11}
            propertyId={3}
            listingName="Couples Retreat"
            propertySlug="p"
            unitSlug="u"
            maxGuests={2}
            maxAdults={2}
            maxChildren={0}
          />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    expect(screen.getByTestId('bw-adults-children-limit')).toHaveTextContent(/adults-only|no children/i);

    fireEvent.click(screen.getByRole('button', { name: /guests/i }));
    expect(screen.getByTestId('bw-adults-only-note')).toHaveTextContent(/adults only/i);
    expect(screen.queryByTestId('bw-children-increase')).toBeNull();
  });

  it('GuestTypeSelector caps adults at maxAdults and children at maxChildren (including adults-only 0)', () => {
    const { rerender } = render(<SelectorHarness maxCapacity={4} maxAdults={2} maxChildren={1} />);

    expect(screen.getByTestId('guest-selector-adults-children-limit')).toHaveTextContent(/Max 2 adults, 1 child/i);

    const incAdults = screen.getByRole('button', { name: /increase adults/i });
    const incChildren = screen.getByRole('button', { name: /increase children/i });

    fireEvent.click(incAdults); // 2 adults
    expect(incAdults).toBeDisabled();

    fireEvent.click(incChildren); // 1 child
    expect(incChildren).toBeDisabled();

    rerender(<SelectorHarness maxCapacity={4} maxAdults={2} maxChildren={0} />);
    expect(screen.getByRole('button', { name: /increase children/i })).toBeDisabled();
    expect(screen.getByTestId('guest-selector-adults-children-limit')).toHaveTextContent(/adults-only|no children/i);
  });

  it('surfaces MAX_ADULTS_EXCEEDED and MAX_CHILDREN_EXCEEDED errors honestly even without body message', () => {
    const makeErr = (data: unknown) =>
      new AxiosError('Bad Request', 'ERR_BAD_REQUEST', undefined, undefined, {
        status: 400,
        statusText: 'Bad Request',
        data,
        headers: {},
        config: {} as never,
      });

    expect(getOrderCreationGuestErrorMessage(makeErr({ code: 'MAX_ADULTS_EXCEEDED' }), 'fallback')).toMatch(/adults/i);
    expect(getOrderCreationGuestErrorMessage(makeErr({ code: 'ADULT_COUNT_EXCEEDS_CAPACITY' }), 'fallback')).toMatch(/adults/i);
    expect(getOrderCreationGuestErrorMessage(makeErr({ code: 'MAX_CHILDREN_EXCEEDED' }), 'fallback')).toMatch(/children/i);
    expect(getOrderCreationGuestErrorMessage(makeErr({ code: 'CHILD_COUNT_EXCEEDS_CAPACITY' }), 'fallback')).toMatch(/children/i);
    expect(
      getOrderCreationGuestErrorMessage(
        makeErr({ code: 'MAX_CHILDREN_EXCEEDED', message: 'This room is adults-only and does not allow children.' }),
        'fallback',
      ),
    ).toBe('This room is adults-only and does not allow children.');
  });

  it('R11-P22 Row 8: allows >6 children on a 10-guest villa without any hardcoded 6-child cap', async () => {
    window.history.replaceState({}, '', '/unit?checkIn=2027-07-10&checkOut=2027-07-12&guests=1');

    render(
      <MemoryRouter>
        <BookingProvider>
          <UnitBookingWidget
            listingId={12}
            propertyId={3}
            listingName="10-Guest Pool Villa"
            propertySlug="p"
            unitSlug="u"
            maxGuests={10}
            maxChildren={8}
          />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    fireEvent.click(screen.getByRole('button', { name: /guests/i }));
    // Drop default 2 adults to 1 adult so we can add 8 children (total = 9 <= 10)
    fireEvent.click(screen.getByRole('button', { name: /decrease guests/i }));
    const incChildren = screen.getByTestId('bw-children-increase');
    for (let i = 0; i < 8; i += 1) {
      expect(incChildren).not.toBeDisabled();
      fireEvent.click(incChildren);
    }
    expect(screen.getByTestId('bw-children-count')).toHaveTextContent('8');
    expect(incChildren).toBeDisabled();
  });

  it('R11-P22 Row 8: enforces maxAdults, maxChildren, and infantsCountTowardGuestLimit on HostelDorm listings', async () => {
    window.history.replaceState({}, '', '/unit?checkIn=2027-07-10&checkOut=2027-07-12&guests=2&infants=2');

    render(
      <MemoryRouter>
        <BookingProvider>
          <UnitBookingWidget
            listingId={13}
            propertyId={3}
            listingName="Family Bunk Dorm"
            propertySlug="p"
            unitSlug="u"
            accommodationType="HostelDorm"
            dormBedCount={6}
            maxGuests={6}
            maxAdults={3}
            maxChildren={0}
            infantsCountTowardGuestLimit={true}
          />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    // Limit label and infants-counted note are visible on dorms too
    expect(screen.getByTestId('bw-adults-children-limit')).toHaveTextContent(/Max 3 adults/i);
    expect(screen.getByTestId('bw-infants-limit-note')).toHaveTextContent(/2 infants counted/i);

    fireEvent.click(screen.getByRole('button', { name: /2 beds/i }));
    // Adults-only (maxChildren=0) shows note and no child stepper
    expect(screen.getByTestId('bw-adults-only-note')).toHaveTextContent(/adults only/i);
    expect(screen.queryByTestId('bw-children-increase')).toBeNull();

    // Beds/adults '+' stops at maxAdults=3 (and cannot exceed 6 - 2 infants = 4 either)
    const incBeds = screen.getByRole('button', { name: /increase beds/i });
    fireEvent.click(incBeds);
    expect(document.querySelector('.bw-counter-val')).toHaveTextContent('3');
    expect(incBeds).toBeDisabled();
  });
});
