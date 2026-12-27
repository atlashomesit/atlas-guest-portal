/**
 * GCP-022: the bed stepper stops at the beds the hostel has free across its dorms for the chosen dates, and says why.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { addDays, nextFriday } from 'date-fns';
import { toISODate } from '@/utils/dateRange';
import { getIstStartOfDay } from '@/utils/date';
import type { GuestPriceBreakdown } from '@/api/pricingClient';
import { settle } from '../../test/settle';

const mocks = vi.hoisted(() => ({
  fetchCalendarPricing: vi.fn(),
  fetchGuestPriceBreakdown: vi.fn(),
  fetchAvailabilityRatesForMonths: vi.fn(),
  updateBooking: vi.fn(),
  fetchMultiRoomOptions: vi.fn(),
  booking: { checkIn: null as string | null, checkOut: null as string | null, guests: 3 },
  tenant: { slug: 'atlas', name: 'Atlastays', paymentProvider: 'RAZORPAY', bookingMode: 'ONLINE' },
}));

vi.mock('@/runtime-config', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  hasRuntimeConfig: () => true,
}));
vi.mock('@/tenant/tenantContext', () => ({ getTenantContext: () => ({ ...mocks.tenant }) }));
vi.mock('@/api/multiRoomClient', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  fetchMultiRoomOptions: mocks.fetchMultiRoomOptions,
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
vi.mock('@/api/availabilityRatesClient', () => ({
  fetchAvailabilityRatesForMonths: mocks.fetchAvailabilityRatesForMonths,
}));
vi.mock('@/api/pricingClient', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  fetchCalendarPricing: mocks.fetchCalendarPricing,
  fetchGuestPriceBreakdown: mocks.fetchGuestPriceBreakdown,
}));
vi.mock('@/api/listingClient', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  fetchPublicListings: async () => [],
}));
vi.mock('@/contexts/BookingContext', () => ({
  useBooking: () => ({ booking: mocks.booking, updateBooking: mocks.updateBooking }),
}));
vi.mock('@/contexts/ListingPhotosContext', () => ({
  useListingPhotosFromApi: () => ({ getUrlsForListingId: () => undefined }),
}));
vi.mock('@/hooks/useDailyPricingSummary', () => ({
  useDailyPricingSummary: () => ({
    data: null,
    loading: false,
    error: null,
    getListingPricing: () => ({ baseAmount: 6000, actualPrice: 6000, globalDiscountPercent: 0 }),
  }),
}));
vi.mock('@/components/FomoBar', () => ({ default: () => null }));
vi.mock('@/lib/events', () => ({ track: vi.fn() }));
vi.mock('./AtlasBookingCalendar', () => ({ AtlasBookingCalendar: () => null }));

const quote: GuestPriceBreakdown = {
  baseAmount: 4794,
  discountAmount: 0,
  losDiscountAmount: 0,
  lastMinuteDiscountAmount: 0,
  repeatGuestDiscountAmount: 0,
  longStayDiscountAmount: 0,
  convenienceFeeAmount: 144,
  convenienceFeePercent: 3,
  touristTaxAmount: 0,
  gstPercent: 0,
  gstAmount: 0,
  finalAmount: 4938,
  priceLine: '3 beds x Rs 799 x 2 nights',
};

type DormProps = {
  accommodationType?: string | null;
  dormGenderPolicy?: 'FemaleOnly' | 'MaleOnly' | 'Mixed' | null;
  dormBedCount?: number | null;
};

const dorm = (listingId: number, free: number) => ({ listingId, name: `Dorm ${listingId}`, maxGuests: 6, availableBeds: free, accommodationType: 'HostelDorm', nightlyRate: 799, totalStayAmount: 1598 });
const options = (rooms: ReturnType<typeof dorm>[], enabled = true) => ({ enabled, maxRoomsPerBooking: 4, propertyId: 3, propertyName: 'H', currency: 'INR', rooms });

/** `freePerNight[i]` = beds free on night i of the stay; later nights are wide open. */
async function renderWidget(props: DormProps & { maxGuests?: number }, freePerNight: number[], nights = 2, covered = true) {
  const checkIn = getIstStartOfDay(nextFriday(addDays(new Date(), 7)));
  const checkOut = addDays(checkIn, nights);
  mocks.booking.checkIn = toISODate(checkIn);
  mocks.booking.checkOut = toISODate(checkOut);
  const dateToPrice = new Map<string, number>();
  const days: Array<Record<string, unknown>> = [];
  for (let i = 0; i < 8; i += 1) {
    const iso = toISODate(addDays(checkIn, i));
    if (i < nights) dateToPrice.set(iso, 799);
    days.push({
      date: iso, nightlyRate: 799, roomsAvailable: freePerNight[i] ?? 8, isAvailable: true,
      bookable: true, reason: null, priceSource: null,
    });
  }
  mocks.fetchCalendarPricing.mockResolvedValue({ dateToPrice, convenienceFeePercent: 3 });
  mocks.fetchGuestPriceBreakdown.mockResolvedValue(quote);
  mocks.fetchAvailabilityRatesForMonths.mockResolvedValue(covered ? days : []);

  const { default: UnitBookingWidget } = await import('./UnitBookingWidget');
  await act(async () => {
    render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={7}
          propertyId={3}
          listingName="8-Bed Dorm"
          propertySlug="hostel"
          unitSlug="dorm"
          maxGuests={8}
          {...props}
        />
      </MemoryRouter>,
    );
  });
  await settle();
  await settle();
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  mocks.booking.checkIn = null;
  mocks.booking.checkOut = null;
  mocks.booking.guests = 3;
});

/** Opens the bed stepper and presses + until it stops. */
async function pressPlusUntilItStops() {
  fireEvent.click(document.querySelector('.bw-guests button') as HTMLButtonElement);
  const plus = document.querySelector('.bw-counter button:last-of-type') as HTMLButtonElement;
  for (let i = 0; i < 20; i += 1) fireEvent.click(plus);
  await settle();
  return { plus, count: document.querySelector('.bw-counter-val')?.textContent };
}

describe('GCP-022 - a guest cannot pick more dorm beds than the hostel has free', () => {
  it('one 4-bed dorm stops at 4 and says why', async () => {
    mocks.booking.guests = 1;
    mocks.fetchMultiRoomOptions.mockResolvedValue(options([], false));
    await renderWidget({ accommodationType: 'HostelDorm', dormBedCount: 4, maxGuests: 4 }, [4, 4]);
    const { plus, count } = await pressPlusUntilItStops();
    expect(count).toBe('4');
    expect(plus).toBeDisabled();
    expect(screen.getByTestId('dorm-bed-cap-reason')).toHaveTextContent('Only 4 beds are free for these dates.');
  });

  it('two 6-bed dorms stop at 12, the split offered as today', async () => {
    mocks.booking.guests = 1;
    mocks.fetchMultiRoomOptions.mockResolvedValue(options([dorm(8, 6)]));
    await renderWidget({ accommodationType: 'HostelDorm', dormBedCount: 6, maxGuests: 6 }, [6, 6]);
    const { plus, count } = await pressPlusUntilItStops();
    expect(count).toBe('12');
    expect(plus).toBeDisabled();
    expect(screen.queryByTestId('dorm-bed-cap-reason')).toBeNull();
  });

  it('dates with 2 free beds stop at 2', async () => {
    mocks.booking.guests = 1;
    mocks.fetchMultiRoomOptions.mockResolvedValue(options([], false));
    await renderWidget({ accommodationType: 'HostelDorm', dormBedCount: 8 }, [2, 5]);
    const { count } = await pressPlusUntilItStops();
    expect(count).toBe('2');
    expect(screen.getByTestId('dorm-bed-cap-reason')).toHaveTextContent('Only 2 beds are free for these dates.');
  });

  it('1 guest can always be chosen when one bed is free', async () => {
    mocks.booking.guests = 1;
    mocks.fetchMultiRoomOptions.mockResolvedValue(options([], false));
    await renderWidget({ accommodationType: 'HostelDorm', dormBedCount: 8 }, [1, 1]);
    const { count } = await pressPlusUntilItStops();
    expect(count).toBe('1');
    expect(screen.getByTestId('dorm-bed-cap-reason')).toHaveTextContent('Only 1 bed is free for these dates.');
  });

  it("keeps today's cap while the hostel's other dorms cannot be read", async () => {
    mocks.booking.guests = 1;
    mocks.fetchMultiRoomOptions.mockResolvedValue(null);
    await renderWidget({ accommodationType: 'HostelDorm', dormBedCount: 4, maxGuests: 4 }, [4, 4]);
    const { count } = await pressPlusUntilItStops();
    expect(count).toBe('12');
  });

  it('a private room is unchanged', async () => {
    mocks.booking.guests = 1;
    mocks.fetchMultiRoomOptions.mockResolvedValue(options([]));
    await renderWidget({ accommodationType: 'PrivateRoom', maxGuests: 3 }, [5, 3]);
    const { plus, count } = await pressPlusUntilItStops();
    expect(count).toBe('3');
    expect(plus).toBeDisabled();
    expect(screen.queryByTestId('dorm-bed-cap-reason')).toBeNull();
  });

  it('R11-P22 Row 8: dorm respects infantsCountTowardGuestLimit and blocks when beds + infants > maxGuests', async () => {
    mocks.booking.guests = 3;
    (mocks.booking as { infants?: number }).infants = 2;
    mocks.fetchMultiRoomOptions.mockResolvedValue(options([], false));
    await renderWidget(
      {
        accommodationType: 'HostelDorm',
        dormBedCount: 4,
        maxGuests: 4,
        infantsCountTowardGuestLimit: true,
      } as DormProps & { maxGuests?: number; infantsCountTowardGuestLimit?: boolean },
      [4, 4],
    );
    // Clamped to 4 - 2 infants = 2 beds and '+' stops at 2!
    const { plus, count } = await pressPlusUntilItStops();
    expect(count).toBe('2');
    expect(plus).toBeDisabled();
    expect(screen.getByTestId('bw-infants-limit-note')).toHaveTextContent(/2 infants counted/i);
    delete (mocks.booking as { infants?: number }).infants;
  });

  it('R11-P26 Row 8: dorm optional children + button stops at free beds (dormStop) when free beds < maxGuests', async () => {
    mocks.booking.guests = 1;
    mocks.updateBooking.mockImplementation((patch: Record<string, unknown>) => {
      Object.assign(mocks.booking, patch);
    });
    mocks.fetchMultiRoomOptions.mockResolvedValue(options([], false));
    await renderWidget(
      {
        accommodationType: 'HostelDorm',
        dormBedCount: 6,
        maxGuests: 6,
        maxChildren: 4,
      } as DormProps & { maxGuests?: number; maxChildren?: number },
      [2, 2],
    );
    // Open the beds popover
    fireEvent.click(document.getElementById('unit-booking-guests')!);
    const incChildren = screen.getByTestId('bw-children-increase');
    // 1 bed currently used, dormStop = 2 free beds -> can add 1 child (total = 2 beds), then disabled!
    expect(incChildren).not.toBeDisabled();
    fireEvent.click(incChildren);
    expect(mocks.updateBooking).toHaveBeenCalledWith(expect.objectContaining({ childAges: [6], children: 1 }));
    expect(screen.getByTestId('bw-children-count')).toHaveTextContent('1');
    expect(incChildren).toBeDisabled();
    delete (mocks.booking as { childAges?: number[] }).childAges;
    delete (mocks.booking as { children?: number }).children;
  });

  it('R11-P26 Row 8 delta: dorm with maxAdults=2 keeps Children + enabled at guests=2 and caps at maxNonInfantGuests when dormStopBase > maxGuests', async () => {
    mocks.booking.guests = 2;
    mocks.updateBooking.mockImplementation((patch: Record<string, unknown>) => {
      Object.assign(mocks.booking, patch);
    });
    // Multi-dorm hostel reports 12 free beds across sister dorms (dormStopBase=12 > maxGuests=6),
    // while maxAdults=2 caps adults at 2 — Children + must stay enabled up to maxChildren=2 and never exceed maxNonInfantGuests.
    mocks.fetchMultiRoomOptions.mockResolvedValue(options([dorm(10, 6), dorm(11, 6)], true));
    await renderWidget(
      {
        accommodationType: 'HostelDorm',
        dormBedCount: 6,
        maxGuests: 6,
        maxAdults: 2,
        maxChildren: 2,
      } as DormProps & { maxGuests?: number; maxAdults?: number; maxChildren?: number },
      [6, 6],
    );
    fireEvent.click(document.getElementById('unit-booking-guests')!);
    const incChildren = screen.getByTestId('bw-children-increase');
    // At 2 adults (at maxAdults=2), Children + MUST stay enabled!
    expect(incChildren).not.toBeDisabled();
    fireEvent.click(incChildren);
    expect(screen.getByTestId('bw-children-count')).toHaveTextContent('1');
    expect(incChildren).not.toBeDisabled();
    fireEvent.click(incChildren);
    expect(screen.getByTestId('bw-children-count')).toHaveTextContent('2');
    expect(incChildren).toBeDisabled();

    // Also verify maxNonInfantGuests cap when dormStopBase (12) > maxGuests (3) with maxChildren=3:
    cleanup();
    delete (mocks.booking as { childAges?: number[] }).childAges;
    delete (mocks.booking as { children?: number }).children;
    mocks.booking.guests = 2;
    await renderWidget(
      {
        accommodationType: 'HostelDorm',
        dormBedCount: 3,
        maxGuests: 3,
        maxAdults: 2,
        maxChildren: 3,
      } as DormProps & { maxGuests?: number; maxAdults?: number; maxChildren?: number },
      [3, 3],
    );
    fireEvent.click(document.getElementById('unit-booking-guests')!);
    const incChildrenSmall = screen.getByTestId('bw-children-increase');
    // 2 adults + 1 child = 3 (maxNonInfantGuests=3, even though dormStopBase=12) -> + stops after 1 child!
    expect(incChildrenSmall).not.toBeDisabled();
    fireEvent.click(incChildrenSmall);
    expect(screen.getByTestId('bw-children-count')).toHaveTextContent('1');
    expect(incChildrenSmall).toBeDisabled();

    delete (mocks.booking as { childAges?: number[] }).childAges;
    delete (mocks.booking as { children?: number }).children;
  });
});
