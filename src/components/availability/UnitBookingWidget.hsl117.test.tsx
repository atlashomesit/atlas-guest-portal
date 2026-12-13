/**
 * @vitest-environment jsdom
 *
 * HSL-117: UnitBookingWidget renders Mixed vs Female-Only dorm selector for flexible dorms,
 * disables closed kinds with clear helper copy, auto-switches to the open kind, and forwards
 * dormGenderKind into BookingContext on Reserve.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { addDays } from 'date-fns';
import { toISODate } from '@/utils/dateRange';
import { getIstStartOfDay } from '@/utils/date';
import { BookingProvider, useBooking } from '@/contexts/BookingContext';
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

function BookingProbe() {
  const { booking } = useBooking();
  return <div data-testid="booking-dorm-gender-probe">{booking.dormGenderKind ?? ''}</div>;
}

describe('HSL-117 - UnitBookingWidget flexible dorm gender selector', () => {
  const start = addDays(getIstStartOfDay(new Date()), 14);
  const end = addDays(start, 2);
  const startIso = toISODate(start);
  const night2Iso = toISODate(addDays(start, 1));
  const endIso = toISODate(end);

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.history.replaceState({}, '', `/homes/goa-hostel/10?checkIn=${startIso}&checkOut=${endIso}&guests=1`);
    mocks.fetchCalendarPricing.mockResolvedValue({
      dateToPrice: new Map<string, number>([[startIso, 600], [night2Iso, 600]]),
      convenienceFeePercent: 0,
    });
    mocks.fetchGuestGstBreakdown.mockResolvedValue(null);
    mocks.fetchPublicListingRatePlans.mockResolvedValue([]);
    mocks.fetchGuestPriceBreakdown.mockResolvedValue({
      baseAmount: 1200,
      discountAmount: 0,
      convenienceFeeAmount: 0,
      convenienceFeePercent: 0,
      touristTaxAmount: 0,
      gstPercent: 0,
      gstAmount: 0,
      finalAmount: 1200,
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
  });

  it('disables Female-Only when any night is locked to Mixed and shows clear helper copy', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/public/dorms/10/flexible-gender-nights')) {
        return new Response(
          JSON.stringify({
            listingId: 10,
            flexibleGenderEnabled: true,
            nights: [
              { night: startIso, lockedKind: 'Mixed', openKinds: ['Mixed'], closedKinds: ['FemaleOnly'] },
              { night: night2Iso, lockedKind: null, openKinds: ['Mixed', 'FemaleOnly'], closedKinds: [] },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
    }));

    render(
      <MemoryRouter>
        <BookingProvider>
          <UnitBookingWidget
            listingId={10}
            propertyId={5}
            propertySlug="goa-hostel"
            unitSlug="6-bed-flex-dorm"
            listingName="6-Bed Flex Dorm"
            accommodationType="HostelDorm"
            dormGenderPolicy="Mixed"
            dormBedCount={6}
            maxGuests={6}
            flexibleGenderEnabled={true}
          />
          <BookingProbe />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    expect(screen.getByTestId('flexible-dorm-gender-selector')).toBeTruthy();
    const mixedBtn = screen.getByTestId('flexible-dorm-kind-mixed') as HTMLButtonElement;
    const femaleBtn = screen.getByTestId('flexible-dorm-kind-femaleonly') as HTMLButtonElement;

    expect(mixedBtn.disabled).toBe(false);
    expect(femaleBtn.disabled).toBe(true);
    expect(screen.getByTestId('flexible-dorm-gender-selector').textContent).toContain('Female-only closed for selected dates');

    fireEvent.click(screen.getByTestId('guest-booking-submit'));
    await settle();
    expect(screen.getByTestId('booking-dorm-gender-probe').textContent).toBe('Mixed');
  });

  it('auto-selects Female-Only and disables Mixed when any night is locked to FemaleOnly', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/public/dorms/10/flexible-gender-nights')) {
        return new Response(
          JSON.stringify({
            listingId: 10,
            flexibleGenderEnabled: true,
            nights: [
              { night: startIso, lockedKind: 'FemaleOnly', openKinds: ['FemaleOnly'], closedKinds: ['Mixed'] },
              { night: night2Iso, lockedKind: null, openKinds: ['Mixed', 'FemaleOnly'], closedKinds: [] },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
    }));

    render(
      <MemoryRouter>
        <BookingProvider>
          <UnitBookingWidget
            listingId={10}
            propertyId={5}
            propertySlug="goa-hostel"
            unitSlug="6-bed-flex-dorm"
            listingName="6-Bed Flex Dorm"
            accommodationType="HostelDorm"
            dormGenderPolicy="Mixed"
            dormBedCount={6}
            maxGuests={6}
            flexibleGenderEnabled={true}
          />
          <BookingProbe />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    const mixedBtn = screen.getByTestId('flexible-dorm-kind-mixed') as HTMLButtonElement;
    const femaleBtn = screen.getByTestId('flexible-dorm-kind-femaleonly') as HTMLButtonElement;

    expect(mixedBtn.disabled).toBe(true);
    expect(femaleBtn.disabled).toBe(false);
    expect(femaleBtn.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByTestId('flexible-dorm-gender-selector').textContent).toContain('Mixed closed for selected dates');

    fireEvent.click(screen.getByTestId('guest-booking-submit'));
    await settle();
    expect(screen.getByTestId('booking-dorm-gender-probe').textContent).toBe('FemaleOnly');
  });

  it('allows choosing Female-Only when all nights are unlocked and forwards selection', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/public/dorms/10/flexible-gender-nights')) {
        return new Response(
          JSON.stringify({
            listingId: 10,
            flexibleGenderEnabled: true,
            nights: [
              { night: startIso, lockedKind: null, openKinds: ['Mixed', 'FemaleOnly'], closedKinds: [] },
              { night: night2Iso, lockedKind: null, openKinds: ['Mixed', 'FemaleOnly'], closedKinds: [] },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
    }));

    render(
      <MemoryRouter>
        <BookingProvider>
          <UnitBookingWidget
            listingId={10}
            propertyId={5}
            propertySlug="goa-hostel"
            unitSlug="6-bed-flex-dorm"
            listingName="6-Bed Flex Dorm"
            accommodationType="HostelDorm"
            dormGenderPolicy="Mixed"
            dormBedCount={6}
            maxGuests={6}
            flexibleGenderEnabled={true}
          />
          <BookingProbe />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    const mixedBtn = screen.getByTestId('flexible-dorm-kind-mixed') as HTMLButtonElement;
    const femaleBtn = screen.getByTestId('flexible-dorm-kind-femaleonly') as HTMLButtonElement;
    expect(mixedBtn.disabled).toBe(false);
    expect(femaleBtn.disabled).toBe(false);

    fireEvent.click(femaleBtn);
    fireEvent.click(screen.getByTestId('guest-booking-submit'));
    await settle();
    expect(screen.getByTestId('booking-dorm-gender-probe').textContent).toBe('FemaleOnly');
  });
});
