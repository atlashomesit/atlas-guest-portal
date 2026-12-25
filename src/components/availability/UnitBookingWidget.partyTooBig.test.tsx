/**
 * GCP-027: a party bigger than the room is told to book another room or message the host. Nothing above the limit can be booked.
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
  fetchPublicListings: vi.fn(),
  whatsapp: '',
  booking: { checkIn: null as string | null, checkOut: null as string | null, guests: 1 },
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
  fetchPublicListings: mocks.fetchPublicListings,
}));
vi.mock('@/config/contact', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  hasHostContact: () => mocks.whatsapp !== '',
  getWhatsAppLink: () => mocks.whatsapp,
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

async function renderWidget(guests: number, maxGuests = 4) {
  mocks.booking.guests = guests;
  mocks.fetchCalendarPricing.mockResolvedValue({ dateToPrice: new Map(), convenienceFeePercent: 3 });
  mocks.fetchAvailabilityRatesForMonths.mockResolvedValue([]);
  const { default: UnitBookingWidget } = await import('./UnitBookingWidget');
  await act(async () => {
    render(
      <MemoryRouter>
        <UnitBookingWidget listingId={7} propertyId={3} listingName="Family room" propertySlug="house" unitSlug="7" maxGuests={maxGuests} accommodationType="PrivateRoom" />
      </MemoryRouter>,
    );
  });
  await settle();
  await settle();
}

const sibling = { id: 8, propertyId: 3, name: 'Second room', maxGuests: 4 };
const otherPropertys = { id: 9, propertyId: 4, name: 'Elsewhere', maxGuests: 4 };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.whatsapp = '';
  mocks.fetchPublicListings.mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
});

describe('GCP-027 - a party bigger than the room is told what to do next', () => {
  it('says nothing for 1 guest in a room for 4', async () => {
    mocks.whatsapp = 'https://wa.me/910000000000';
    await renderWidget(1);
    expect(screen.queryByTestId('party-too-big')).toBeNull();
  });

  it('at the limit, with another room in the house and a host number: book another room or message the host', async () => {
    mocks.whatsapp = 'https://wa.me/910000000000';
    mocks.fetchPublicListings.mockResolvedValue([sibling, otherPropertys]);
    await renderWidget(4);
    expect(screen.getByTestId('party-too-big')).toHaveTextContent('For more than 4 guests, book another room or message the host.');
    expect(screen.getByTestId('party-too-big-add-room')).toHaveAttribute('href', '/homes/house/8');
    expect(screen.getByTestId('party-too-big-message')).toHaveAttribute('href', 'https://wa.me/910000000000');
  });

  it('asked for more than the room takes, with no other room: message the host', async () => {
    mocks.whatsapp = 'https://wa.me/910000000000';
    mocks.fetchPublicListings.mockResolvedValue([otherPropertys]);
    await renderWidget(7);
    expect(screen.getByTestId('party-too-big')).toHaveTextContent('For more than 4 guests, message the host.');
    expect(screen.queryByTestId('party-too-big-add-room')).toBeNull();
  });

  it('with another room and no host number: book another room, no message link', async () => {
    mocks.fetchPublicListings.mockResolvedValue([sibling]);
    await renderWidget(4);
    expect(screen.getByTestId('party-too-big')).toHaveTextContent('For more than 4 guests, book another room.');
    expect(screen.queryByTestId('party-too-big-message')).toBeNull();
  });

  it('with no other room and no host number: says how many the home takes', async () => {
    await renderWidget(4);
    expect(screen.getByTestId('party-too-big')).toHaveTextContent('This home takes up to 4 guests.');
  });
});
