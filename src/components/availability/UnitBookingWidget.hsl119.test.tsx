/**
 * @vitest-environment jsdom
 *
 * HSL-119: Selecting Lower bunk in UnitBookingWidget adds lowerBunkSurchargePerNight * nights * beds
 * to the price breakdown and total; switching to Upper or Any removes it immediately.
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

function BreakdownProbe() {
  const { booking } = useBooking();
  return (
    <div data-testid="booking-hsl119-probe">
      {JSON.stringify({
        bunkPreference: booking.bunkPreference ?? null,
        finalAmount: booking.holdPriceBreakdown?.finalAmount ?? null,
        lowerBunkSurchargeInr: booking.holdPriceBreakdown?.lowerBunkSurchargeInr ?? null,
      })}
    </div>
  );
}

describe('HSL-119 - UnitBookingWidget lower-bunk surcharge parity', () => {
  const start = addDays(getIstStartOfDay(new Date()), 14);
  const end = addDays(start, 2);
  const startIso = toISODate(start);
  const night2Iso = toISODate(addDays(start, 1));
  const endIso = toISODate(end);

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    // 2 beds x 2 nights = 4 bed-nights; base = 2000; lower bunk surcharge = 100 * 2 * 2 = 400 => 2400
    window.history.replaceState({}, '', `/homes/goa-hostel/10?checkIn=${startIso}&checkOut=${endIso}&guests=2`);
    mocks.fetchCalendarPricing.mockResolvedValue({
      dateToPrice: new Map<string, number>([[startIso, 1000], [night2Iso, 1000]]),
      convenienceFeePercent: 0,
    });
    mocks.fetchGuestGstBreakdown.mockResolvedValue(null);
    mocks.fetchPublicListingRatePlans.mockResolvedValue([]);
    mocks.fetchGuestPriceBreakdown.mockResolvedValue({
      baseAmount: 2000,
      discountAmount: 0,
      convenienceFeeAmount: 0,
      convenienceFeePercent: 0,
      touristTaxAmount: 0,
      gstPercent: 0,
      gstAmount: 0,
      finalAmount: 2000,
    });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } })));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
  });

  it('adds lower-bunk surcharge to breakdown and total on Lower, and removes it on Upper/Any', async () => {
    const { container } = render(
      <MemoryRouter>
        <BookingProvider>
          <UnitBookingWidget
            listingId={10}
            propertyId={5}
            propertySlug="goa-hostel"
            unitSlug="6-bed-dorm"
            listingName="6-Bed Dorm"
            accommodationType="HostelDorm"
            dormGenderPolicy="Mixed"
            dormBedCount={6}
            maxGuests={6}
            allowGuestBunkSelection={true}
            lowerBunkSurchargePerNight={100}
          />
          <BreakdownProbe />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    // Default ("Any"): no surcharge row, headline + breakdown total = ₹2,000
    expect(screen.queryByTestId('bw-bd-lower-bunk-row')).toBeNull();
    expect(screen.getByTestId('bw-per-night-price').textContent).toContain('2,000');
    expect(container.querySelector('.lv-total')?.textContent).toContain('2,000');

    // Select Lower bunk: surcharge row shows ₹400, headline + breakdown total become ₹2,400
    const radios = screen.getByTestId('hsl044-bunk-preference').querySelectorAll('button[role="radio"]');
    const anyBtn = radios[0];
    const lowerBtn = radios[1];
    const upperBtn = radios[2];

    fireEvent.click(lowerBtn);
    await settle();

    const surchargeRow = screen.getByTestId('bw-bd-lower-bunk-row');
    expect(surchargeRow.textContent).toContain('Lower bunk preference');
    expect(surchargeRow.textContent).toContain('400');
    expect(screen.getByTestId('bw-per-night-price').textContent).toContain('2,400');
    expect(container.querySelector('.lv-total')?.textContent).toContain('2,400');

    // Switch to Upper bunk: surcharge disappears, total resets to ₹2,000
    fireEvent.click(upperBtn);
    await settle();
    expect(screen.queryByTestId('bw-bd-lower-bunk-row')).toBeNull();
    expect(screen.getByTestId('bw-per-night-price').textContent).toContain('2,000');
    expect(container.querySelector('.lv-total')?.textContent).toContain('2,000');

    // Switch to Any: still no surcharge
    fireEvent.click(anyBtn);
    await settle();
    expect(screen.queryByTestId('bw-bd-lower-bunk-row')).toBeNull();

    // Select Lower again and Reserve -> context carries 2400 and lowerBunkSurchargeInr=400
    fireEvent.click(lowerBtn);
    await settle();
    fireEvent.click(screen.getByTestId('guest-booking-submit'));
    await settle();

    const probe = JSON.parse(screen.getByTestId('booking-hsl119-probe').textContent || '{}');
    expect(probe.bunkPreference).toBe('lower');
    expect(probe.lowerBunkSurchargeInr).toBe(400);
    expect(probe.finalAmount).toBe(2400);
  });
});
