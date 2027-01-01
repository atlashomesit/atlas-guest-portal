/**
 * @vitest-environment jsdom
 *
 * GCP8-P1-R14-01: Legacy `AccommodationType = "Hostel", quantity > 1` sibling dorms must use
 * `isHostelDormType(room.accommodationType, room.quantity, room.isDorm)` so they count toward
 * `dormFreeInHostel` stepper cap and multi-room lower-bunk surcharges in `UnitBookingWidget`,
 * while whole-dorm private rooms (`AccommodationType = "Hostel", quantity = 1`) do NOT.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { addDays, nextFriday } from 'date-fns';
import { toISODate } from '@/utils/dateRange';
import { getIstStartOfDay } from '@/utils/date';
import type { GuestPriceBreakdown } from '@/api/pricingClient';
import type { MultiRoomOption } from '@/api/multiRoomClient';
import { settle } from '../../test/settle';

const mocks = vi.hoisted(() => ({
  fetchCalendarPricing: vi.fn(),
  fetchGuestPriceBreakdown: vi.fn(),
  fetchAvailabilityRatesForMonths: vi.fn(),
  fetchPublicListings: vi.fn(),
  updateBooking: vi.fn(),
  fetchMultiRoomOptions: vi.fn(),
  booking: { checkIn: null as string | null, checkOut: null as string | null, guests: 1 },
  tenant: {
    slug: 'atlas',
    name: 'Atlastays',
    paymentProvider: 'RAZORPAY',
    bookingMode: 'ONLINE',
    allowMultiRoomBooking: true,
  },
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
  fetchPublicListings: mocks.fetchPublicListings,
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
    getListingPricing: () => ({ baseAmount: 2000, actualPrice: 2000, globalDiscountPercent: 0 }),
  }),
}));
vi.mock('@/components/FomoBar', () => ({ default: () => null }));
vi.mock('@/lib/events', () => ({ track: vi.fn() }));
vi.mock('./AtlasBookingCalendar', () => ({ AtlasBookingCalendar: () => null }));

function makeQuote(finalAmount: number): GuestPriceBreakdown {
  return {
    baseAmount: finalAmount,
    discountAmount: 0,
    losDiscountAmount: 0,
    lastMinuteDiscountAmount: 0,
    repeatGuestDiscountAmount: 0,
    longStayDiscountAmount: 0,
    convenienceFeeAmount: 0,
    convenienceFeePercent: 0,
    touristTaxAmount: 0,
    gstPercent: 0,
    gstAmount: 0,
    finalAmount,
  };
}

function makeOptions(rooms: MultiRoomOption[]) {
  return {
    enabled: true,
    maxRoomsPerBooking: 4,
    propertyId: 3,
    propertyName: 'Goa Hostel',
    currency: 'INR',
    rooms,
  };
}

async function renderDormWidget(
  extraProps: Record<string, unknown> = {},
  freePerNight: number[] = [4, 4],
  nights = 2,
) {
  const checkIn = getIstStartOfDay(nextFriday(addDays(new Date(), 7)));
  const checkOut = addDays(checkIn, nights);
  mocks.booking.checkIn = toISODate(checkIn);
  mocks.booking.checkOut = toISODate(checkOut);

  const dateToPrice = new Map<string, number>();
  const days: Array<Record<string, unknown>> = [];
  for (let i = 0; i < 6; i += 1) {
    const iso = toISODate(addDays(checkIn, i));
    if (i < nights) dateToPrice.set(iso, 500);
    days.push({
      date: iso,
      nightlyRate: 500,
      roomsAvailable: freePerNight[i] ?? 4,
      isAvailable: true,
      bookable: true,
      reason: null,
      priceSource: null,
    });
  }
  mocks.fetchCalendarPricing.mockResolvedValue({ dateToPrice, convenienceFeePercent: 0 });
  mocks.fetchAvailabilityRatesForMonths.mockResolvedValue(days);

  const { default: UnitBookingWidget } = await import('./UnitBookingWidget');
  await act(async () => {
    render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={7}
          propertyId={3}
          listingName="4-Bed Dorm"
          propertySlug="goa-hostel"
          unitSlug="4-bed-dorm"
          accommodationType="HostelDorm"
          dormBedCount={4}
          maxGuests={4}
          allowGuestBunkSelection={true}
          lowerBunkSurchargePerNight={100}
          {...extraProps}
        />
      </MemoryRouter>,
    );
  });
  await settle();
  await settle();
}

async function pressPlusUntilItStops() {
  fireEvent.click(document.querySelector('.bw-guests button') as HTMLButtonElement);
  const plus = document.querySelector('.bw-counter button:last-of-type') as HTMLButtonElement;
  for (let i = 0; i < 20; i += 1) fireEvent.click(plus);
  await settle();
  return { plus, count: document.querySelector('.bw-counter-val')?.textContent };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.fetchPublicListings.mockResolvedValue([]);
  mocks.fetchGuestPriceBreakdown.mockResolvedValue(makeQuote(2000));
});

afterEach(() => {
  cleanup();
  mocks.booking.checkIn = null;
  mocks.booking.checkOut = null;
  mocks.booking.guests = 1;
});

describe('GCP8-P1-R14-01 - legacy Hostel quantity-aware dorm handling in UnitBookingWidget', () => {
  it('counts legacy Hostel (quantity=6) sibling dorms toward dormFreeInHostel stepper cap, while excluding whole-dorm private rooms (Hostel, quantity=1)', async () => {
    mocks.booking.guests = 1;
    // Anchor dorm has 4 free beds.
    // Sibling 8: legacy Hostel dorm (quantity=6, 5 free beds) -> MUST count (+5 => cap 9).
    // Sibling 9: whole-dorm private room (Hostel, quantity=1, 4 capacity) -> MUST NOT count (+0).
    mocks.fetchMultiRoomOptions.mockResolvedValue(
      makeOptions([
        {
          listingId: 8,
          name: 'Legacy 6-Bed Dorm',
          accommodationType: 'Hostel',
          quantity: 6,
          maxGuests: 6,
          availableBeds: 5,
          nightlyRate: 500,
          totalStayAmount: 1000,
        },
        {
          listingId: 9,
          name: 'Private Hostel Room',
          accommodationType: 'Hostel',
          quantity: 1,
          maxGuests: 4,
          availableBeds: 4,
          nightlyRate: 1500,
          totalStayAmount: 3000,
        },
      ]),
    );

    await renderDormWidget({}, [4, 4]);
    const { plus, count } = await pressPlusUntilItStops();

    expect(count).toBe('9');
    expect(plus).toBeDisabled();
    expect(screen.getByTestId('dorm-bed-cap-reason')).toHaveTextContent('Only 9 beds are free for these dates.');
  });

  it('does NOT count a whole-dorm private room (Hostel, quantity=1) toward dormFreeInHostel when it is the only sibling', async () => {
    mocks.booking.guests = 1;
    mocks.fetchMultiRoomOptions.mockResolvedValue(
      makeOptions([
        {
          listingId: 9,
          name: 'Private Hostel Room',
          accommodationType: 'Hostel',
          quantity: 1,
          maxGuests: 4,
          availableBeds: 4,
          nightlyRate: 1500,
          totalStayAmount: 3000,
        },
      ]),
    );

    await renderDormWidget({}, [4, 4]);
    const { plus, count } = await pressPlusUntilItStops();

    expect(count).toBe('4');
    expect(plus).toBeDisabled();
    expect(screen.getByTestId('dorm-bed-cap-reason')).toHaveTextContent('Only 4 beds are free for these dates.');
  });

  it('applies lower-bunk surcharge to legacy Hostel (quantity=6) sibling dorms in MultiRoomDrawer, and NOT to whole-dorm private rooms (Hostel, quantity=1)', async () => {
    // Anchor 4-bed dorm (2 nights): start at 4 beds, step up to 6 beds via the stepper so anchor holds 4 and each sibling preview holds 2.
    mocks.booking.guests = 4;
    mocks.fetchMultiRoomOptions.mockResolvedValue(
      makeOptions([
        {
          listingId: 8,
          name: 'Legacy 6-Bed Dorm',
          accommodationType: 'Hostel',
          quantity: 6,
          maxGuests: 6,
          availableBeds: 6,
          nightlyRate: 500,
          totalStayAmount: 1000,
        },
        {
          listingId: 9,
          name: 'Private Hostel Room',
          accommodationType: 'Hostel',
          quantity: 1,
          maxGuests: 4,
          availableBeds: 4,
          nightlyRate: 1500,
          totalStayAmount: 3000,
        },
      ]),
    );
    // Both listings return a configured lowerBunkSurchargePerNight=100; only the dorm (id=8) may apply it.
    mocks.fetchPublicListings.mockResolvedValue([
      { id: 8, name: 'Legacy 6-Bed Dorm', maxGuests: 6, allowGuestBunkSelection: true, lowerBunkSurchargePerNight: 100 },
      { id: 9, name: 'Private Hostel Room', maxGuests: 4, allowGuestBunkSelection: true, lowerBunkSurchargePerNight: 100 },
    ]);
    mocks.fetchGuestPriceBreakdown.mockImplementation(async (listingId: number) => {
      if (listingId === 8) return makeQuote(2000);
      if (listingId === 9) return makeQuote(3000);
      return makeQuote(4000);
    });

    await renderDormWidget({}, [4, 4], 2);

    // Raise bed count from 4 -> 6 via the guest stepper so dormOverBeds activates the group-split CTA.
    fireEvent.click(document.querySelector('.bw-guests button') as HTMLButtonElement);
    const plus = document.querySelector('.bw-counter button:last-of-type') as HTMLButtonElement;
    fireEvent.click(plus);
    fireEvent.click(plus);
    await settle();

    // Choose Lower bunk preference (100/bed/night * 2 beds * 2 nights = Rs 400 surcharge).
    const radios = screen.getByTestId('hsl044-bunk-preference').querySelectorAll('button[role="radio"]');
    fireEvent.click(radios[1]);
    await settle();

    // Open the multi-room drawer from the group-split CTA.
    fireEvent.click(screen.getByTestId('dorm-group-split-btn'));
    await settle();
    await settle();

    // Sibling 8 (Hostel, quantity=6): quote 2,000 + bunk surcharge 400 = ₹2,400 (sold by bed).
    const legacyDormLine = screen.getByTestId('multi-room-line-8');
    expect(legacyDormLine.textContent).toContain('2,400');
    expect(legacyDormLine.textContent).toMatch(/bed/i);

    // Sibling 9 (Hostel, quantity=1): private room -> quote 3,000 + NO bunk surcharge = ₹3,000 (sold as guests).
    const privateRoomLine = screen.getByTestId('multi-room-line-9');
    expect(privateRoomLine.textContent).toContain('3,000');
    expect(privateRoomLine.textContent).not.toContain('3,400');
    expect(privateRoomLine.textContent).toMatch(/guest/i);
  });
});
