/**
 * @vitest-environment jsdom
 *
 * GCP-088: Dorm "book child rooms" (parent cluster booking child dorms directly) allocates all party beds
 * across the picked child rooms instead of passing the whole party as an absent anchor room's beds.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEffect } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { BookingProvider, useBooking } from '@/contexts/BookingContext';
import { settle } from '../../test/settle';

const mocks = vi.hoisted(() => ({
  fetchCalendarPricing: vi.fn(),
  fetchGuestGstBreakdown: vi.fn(),
  fetchGuestPriceBreakdown: vi.fn(),
  fetchPublicListingRatePlans: vi.fn(),
  fetchMultiRoomOptions: vi.fn(),
  createMultiRoomOrder: vi.fn(),
  fetchClusterChildrenAvailability: vi.fn(),
}));

vi.mock('@/runtime-config', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  hasRuntimeConfig: () => true,
}));
vi.mock('@/tenant/tenantContext', () => ({
  getTenantContext: () => ({
    slug: 'hostel-one',
    name: 'Hostel One',
    paymentProvider: 'RAZORPAY',
    bookingMode: 'ONLINE',
    allowMultiRoomBooking: true,
  }),
}));
vi.mock('@/api/client', () => ({
  buildApiUrl: (path: string) => `http://localhost:5120${path}`,
  getApiHeaders: () => ({ 'X-Tenant-Slug': 'hostel-one' }),
  getOrderRequestHeaders: () => ({}),
}));
vi.mock('@/api/availabilityCalendarClient', () => ({
  dedupedAvailabilityCalendarFetch: async () =>
    new Response(
      JSON.stringify([
        { date: '2027-07-10', status: 'Blocked' },
        { date: '2027-07-11', status: 'Blocked' },
      ]),
      { status: 200, headers: { 'content-type': 'application/json' } },
    ),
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
  createMultiRoomOrder: mocks.createMultiRoomOrder,
}));
vi.mock('@/api/clusterChildrenClient', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  fetchClusterChildrenAvailability: mocks.fetchClusterChildrenAvailability,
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

describe('GCP-088 - dorm parent booking child rooms allocates all party beds', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState({}, '', '/unit?checkIn=2027-07-10&checkOut=2027-07-12&guests=4');
    mocks.fetchCalendarPricing.mockResolvedValue({ dateToPrice: new Map<string, number>(), convenienceFeePercent: 0 });
    mocks.fetchGuestGstBreakdown.mockResolvedValue(null);
    mocks.fetchGuestPriceBreakdown.mockResolvedValue(null);
    mocks.fetchPublicListingRatePlans.mockResolvedValue([]);
    mocks.fetchMultiRoomOptions.mockResolvedValue({ enabled: true, maxRoomsPerBooking: 4, propertyId: 3, propertyName: 'Hostel', currency: 'INR', rooms: [] });
    mocks.fetchClusterChildrenAvailability.mockResolvedValue({
      parentListingId: 100,
      cause: 'ChildrenBooked',
      totalChildren: 3,
      unavailableChildren: 1,
      freeChildren: [
        { listingId: 101, name: 'Dorm A', maxGuests: 2, nightlyRate: 500 },
        { listingId: 102, name: 'Dorm B', maxGuests: 2, nightlyRate: 500 },
      ],
    });
    mocks.createMultiRoomOrder.mockResolvedValue({
      isHoldOnly: true,
      groupReference: 'GRP-1',
      holdToken: 'tok-1',
      holdExpiresAtUtc: new Date(Date.now() + 600_000).toISOString(),
      amount: 4000,
      currency: 'INR',
      leadBookingId: 501,
      bookingIds: [501, 502],
      rooms: [
        { bookingId: 501, listingId: 101, listingName: 'Dorm A', guests: 2, baseAmount: 2000, convenienceFeeAmount: 0, finalAmount: 2000 },
        { bookingId: 502, listingId: 102, listingName: 'Dorm B', guests: 2, baseAmount: 2000, convenienceFeeAmount: 0, finalAmount: 2000 },
      ],
    });
  });

  afterEach(() => {
    cleanup();
    window.history.replaceState({}, '', '/');
  });

  it('books 4 beds (2 + 2) across two child dorm rooms instead of 2 beds (1 + 1)', async () => {
    function SeedPartyOfFour() {
      const { updateBooking } = useBooking();
      useEffect(() => {
        updateBooking({ guests: 4 });
      }, [updateBooking]);
      return null;
    }

    render(
      <MemoryRouter>
        <BookingProvider>
          <SeedPartyOfFour />
          <UnitBookingWidget
            listingId={100}
            propertyId={3}
            listingName="Whole Dorm Wing"
            propertySlug="hostel-one"
            unitSlug="100"
            maxGuests={6}
            accommodationType="HostelDorm"
            clusterRole="PARENT"
          />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    // Select both child rooms from the cross-sell banner and book together
    fireEvent.click(screen.getByTestId('add-child-room-101'));
    fireEvent.click(screen.getByTestId('add-child-room-102'));
    await settle();

    fireEvent.click(screen.getByTestId('cluster-book-rooms-together'));
    await settle();

    expect(mocks.createMultiRoomOrder).toHaveBeenCalledTimes(1);
    const payload = mocks.createMultiRoomOrder.mock.calls[0][0];
    expect(payload.rooms).toEqual([
      expect.objectContaining({ listingId: 101, guests: 2 }),
      expect.objectContaining({ listingId: 102, guests: 2 }),
    ]);
  });
});
