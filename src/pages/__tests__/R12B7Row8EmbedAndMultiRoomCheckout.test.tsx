/**
 * @vitest-environment jsdom
 *
 * R12-B7 Final Surgical Builder proving tests (atlas-guest-portal) — guest-count-prices Row 8:
 * 1. EmbedPage GuestDetailsForm POST body to /api/Razorpay/order sends canonical `children` and `infants`
 *    (NOT `childrenCount` / `infantsCount`), forwards `children` to fetchGuestPriceBreakdown, and disables
 *    checkout + shows restrictionReason when pricing.isBookable === false.
 * 2. pricingClient.fetchGuestPriceBreakdown appends `children=` query param and preserves isBookable/restrictionReason.
 * 3. UnitBookingWidget & GuestDetailsPage multi-room createMultiRoomOrder payloads preserve per-room childAges/children
 *    and top-level infants.
 * 4. CoTravellersCard allows 0 co-travellers when maxCoTravellers === 0 (maxGuests === 1).
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { addDays } from 'date-fns';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingProvider, useBooking } from '@/contexts/BookingContext';
import { CoTravellersCard } from '@/components/booking/CoTravellersCard';
import { getIstCalendarDate, istInstantFromCalendarDate } from '@/utils/date';
import { settle } from '@/test/settle';

const mocks = vi.hoisted(() => ({
  fetchGuestPriceBreakdown: vi.fn(),
  fetchCalendarPricing: vi.fn(),
  fetchGuestGstBreakdown: vi.fn(),
  fetchPublicListingRatePlans: vi.fn(),
  fetchMultiRoomOptions: vi.fn(),
  createMultiRoomOrder: vi.fn(),
}));

vi.mock('@/runtime-config', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  hasRuntimeConfig: () => true,
  getApiBaseUrl: () => 'https://api.example.test',
  getGlobalDiscountPercent: () => 0,
}));
vi.mock('@/tenant/tenantContext', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getTenantContext: () => ({
    slug: 'coastal-demo',
    name: 'Coastal Demo',
    paymentProvider: 'RAZORPAY',
    bookingMode: 'ONLINE',
    onlinePaymentsEnabled: true,
    allowMultiRoomBooking: true,
  }),
}));
vi.mock('@/tenant/paymentRail', () => ({
  hasOnlinePaymentRail: () => true,
  hasRazorpayRail: () => true,
  hasDirectUpiQrRail: () => false,
  isTenantNotTakingBookings: () => false,
  isTenantTrialPayAtPropertyOnly: () => false,
  NOT_TAKING_BOOKINGS_COPY: '',
  TRIAL_PAY_AT_PROPERTY_COPY: '',
}));
vi.mock('@/api/client', () => ({
  buildApiUrl: (path: string) => `https://api.example.test${path}`,
  getApiHeaders: () => ({}),
  getOrderRequestHeaders: () => ({ 'Content-Type': 'application/json' }),
  getStorefrontPricingHeaders: () => ({}),
}));
vi.mock('@/api/availabilityCalendarClient', () => ({
  dedupedAvailabilityCalendarFetch: async () =>
    new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } }),
}));
vi.mock('@/api/pricingClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/pricingClient')>();
  return {
    ...actual,
    fetchGuestPriceBreakdown: mocks.fetchGuestPriceBreakdown,
    fetchCalendarPricing: mocks.fetchCalendarPricing,
    fetchGuestGstBreakdown: mocks.fetchGuestGstBreakdown,
    fetchPublicListingRatePlans: mocks.fetchPublicListingRatePlans,
    netChargeableRoomFare: () => 6000,
  };
});
vi.mock('@/api/multiRoomClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/multiRoomClient')>();
  return {
    ...actual,
    fetchMultiRoomOptions: mocks.fetchMultiRoomOptions,
    createMultiRoomOrder: mocks.createMultiRoomOrder,
  };
});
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

import { useEffect } from 'react';
import { GuestDetailsForm } from '../EmbedPage';
import { allocateChildrenAcrossMultiRooms } from '@/api/multiRoomClient';
import { mapGuestPriceBreakdown } from '@/api/pricingClient';
import UnitBookingWidget from '@/components/availability/UnitBookingWidget';
import GuestDetailsPage from '../booking/GuestDetailsPage';

window.HTMLElement.prototype.scrollIntoView = vi.fn();

describe('R12-B7 Row 8 EmbedPage, Multi-Room Checkout, & CoTravellersCard parity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState({}, '', '/');
    mocks.fetchCalendarPricing.mockResolvedValue({ dateToPrice: new Map<string, number>(), convenienceFeePercent: 0 });
    mocks.fetchGuestGstBreakdown.mockResolvedValue(null);
    mocks.fetchPublicListingRatePlans.mockResolvedValue([]);
    mocks.fetchMultiRoomOptions.mockResolvedValue({ enabled: false, rooms: [] });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('EmbedPage GuestDetailsForm forwards children & infants to fetchGuestPriceBreakdown and posts canonical children/infants keys to /api/Razorpay/order', async () => {
    mocks.fetchGuestPriceBreakdown.mockResolvedValue({
      baseAmount: 6000,
      discountAmount: 0,
      convenienceFeeAmount: 0,
      touristTaxAmount: 0,
      gstAmount: 0,
      gstPercent: 0,
      finalAmount: 6000,
      isBookable: true,
    });

    const capturedOrderBodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('/api/Razorpay/order')) {
        capturedOrderBodies.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
        return new Response(JSON.stringify({ error: 'stop-after-init-hold' }), { status: 400 });
      }
      return new Response(JSON.stringify({ onlinePaymentsAvailable: true, hasHouseRules: false }), { status: 200 });
    }));

    const today = getIstCalendarDate();
    render(
      <MemoryRouter>
        <GuestDetailsForm
          listing={{
            id: 701,
            name: 'Family Loft',
            propertyId: 10,
            propertyName: 'Coastal Demo',
            maxGuests: 4,
            maxAdults: 2,
            maxChildren: 2,
            infantsCountTowardGuestLimit: false,
            baseNightlyRate: 3000,
            coverPhotoUrl: null,
            checkInTime: null,
            checkOutTime: null,
            timezoneId: null,
            securityDepositAmount: null,
          }}
          tenantName="Coastal Demo"
          tenantSlug="coastal-demo"
          checkIn={addDays(today, 3)}
          checkOut={addDays(today, 5)}
          guests={4}
          party={{ adults: 2, children: 2, infants: 1, childAges: [6, 9] }}
          onBook={vi.fn()}
          onBack={vi.fn()}
          brand="#0f766e"
        />
      </MemoryRouter>,
    );
    await settle();

    expect(mocks.fetchGuestPriceBreakdown).toHaveBeenCalledWith(
      701,
      expect.any(String),
      expect.any(String),
      undefined,
      undefined,
      4,
      undefined,
      undefined,
      undefined,
      [6, 9],
      { infants: 1, children: 2 },
    );

    fireEvent.change(screen.getByLabelText(/Full name/i), { target: { value: 'Neha Sharma' } });
    fireEvent.change(screen.getByLabelText(/Email address/i), { target: { value: 'neha@example.com' } });
    fireEvent.change(screen.getByLabelText(/Phone number/i), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByTestId('embed-dpdp-consent'));
    fireEvent.click(screen.getByRole('button', { name: 'Pay & book' }));
    await settle();

    expect(capturedOrderBodies.length).toBeGreaterThanOrEqual(1);
    const draft = capturedOrderBodies[0].bookingDraft as Record<string, unknown>;
    expect(draft.guests).toBe(4);
    expect(draft.children).toBe(2);
    expect(draft.infants).toBe(1);
    expect(draft.childAges).toEqual([6, 9]);
    expect(draft).not.toHaveProperty('childrenCount');
    expect(draft).not.toHaveProperty('infantsCount');
  });

  it('EmbedPage GuestDetailsForm disables checkout and shows restrictionReason when pricing.isBookable === false', async () => {
    mocks.fetchGuestPriceBreakdown.mockResolvedValue({
      baseAmount: 6000,
      discountAmount: 0,
      convenienceFeeAmount: 0,
      touristTaxAmount: 0,
      gstAmount: 0,
      gstPercent: 0,
      finalAmount: 6000,
      isBookable: false,
      restrictionReason: 'This room holds up to 2 adults. Please reduce the adult count.',
    });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ onlinePaymentsAvailable: true, hasHouseRules: false }), { status: 200 })));

    const today = getIstCalendarDate();
    render(
      <MemoryRouter>
        <GuestDetailsForm
          listing={{
            id: 702,
            name: 'Couple Loft',
            propertyId: 10,
            propertyName: 'Coastal Demo',
            maxGuests: 4,
            maxAdults: 2,
            maxChildren: 2,
            baseNightlyRate: 3000,
            coverPhotoUrl: null,
            checkInTime: null,
            checkOutTime: null,
            timezoneId: null,
            securityDepositAmount: null,
          }}
          tenantName="Coastal Demo"
          tenantSlug="coastal-demo"
          checkIn={addDays(today, 3)}
          checkOut={addDays(today, 5)}
          guests={3}
          onBook={vi.fn()}
          onBack={vi.fn()}
          brand="#0f766e"
        />
      </MemoryRouter>,
    );
    await settle();

    expect(screen.getByTestId('embed-pricing-unbookable')).toHaveTextContent(
      'This room holds up to 2 adults. Please reduce the adult count.',
    );

    fireEvent.change(screen.getByLabelText(/Full name/i), { target: { value: 'Neha Sharma' } });
    fireEvent.change(screen.getByLabelText(/Email address/i), { target: { value: 'neha@example.com' } });
    fireEvent.change(screen.getByLabelText(/Phone number/i), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByTestId('embed-dpdp-consent'));

    expect(screen.getByRole('button', { name: 'Pay & book' })).toBeDisabled();
  });

  it('fetchGuestPriceBreakdown sends children query param and mapGuestPriceBreakdown preserves isBookable/restrictionReason/capacityErrorCode', async () => {
    const actualPricing = await vi.importActual<typeof import('@/api/pricingClient')>('@/api/pricingClient');
    actualPricing.clearGuestPriceBreakdownCache();
    const seenUrls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      seenUrls.push(String(url));
      return new Response(
        JSON.stringify({
          baseAmount: 3000,
          finalAmount: 3000,
          isBookable: false,
          restrictionReason: 'This room is adults-only and does not allow children.',
          capacityErrorCode: 'CHILD_COUNT_EXCEEDS_CAPACITY',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }));

    const mapped = await actualPricing.fetchGuestPriceBreakdown(
      703,
      '2027-07-10',
      '2027-07-12',
      undefined,
      null,
      4,
      null,
      false,
      null,
      null,
      { bypassCache: true, children: 2, infants: 1 },
    );
    expect(seenUrls[0]).toContain('children=2');
    expect(seenUrls[0]).toContain('infants=1');
    expect(mapped.isBookable).toBe(false);
    expect(mapped.restrictionReason).toBe('This room is adults-only and does not allow children.');
    expect(mapped.capacityErrorCode).toBe('CHILD_COUNT_EXCEEDS_CAPACITY');
    expect(mapGuestPriceBreakdown({ baseAmount: 1000, finalAmount: 1000, isBookable: true }).isBookable).toBe(true);
  });

  it('UnitBookingWidget multi-room init-hold forwards top-level infants and allocateChildrenAcrossMultiRooms splits childAges per room', async () => {
    expect(allocateChildrenAcrossMultiRooms([2, 2], [6, 9], 2)).toEqual([
      { childAges: [6], children: 1 },
      { childAges: [9], children: 1 },
    ]);

    window.history.replaceState({}, '', '/unit?checkIn=2027-07-10&checkOut=2027-07-12&guests=3&infants=1');
    mocks.fetchGuestPriceBreakdown.mockResolvedValue({
      baseAmount: 4000,
      discountAmount: 0,
      convenienceFeeAmount: 0,
      touristTaxAmount: 0,
      gstAmount: 0,
      gstPercent: 0,
      finalAmount: 4000,
      isBookable: true,
    });
    mocks.fetchMultiRoomOptions.mockResolvedValue({
      enabled: true,
      maxRoomsPerBooking: 4,
      propertyId: 3,
      propertyName: 'Coastal Demo',
      currency: 'INR',
      rooms: [
        { listingId: 12, name: 'Room B', maxGuests: 2, nightlyRate: 2000, totalStayAmount: 4000 },
      ],
    });
    mocks.createMultiRoomOrder.mockResolvedValue({
      isHoldOnly: true,
      groupReference: 'GRP-TEST-1',
      holdToken: 'tok-mr-1',
      holdExpiresAtUtc: new Date(Date.now() + 600_000).toISOString(),
      amount: 8000,
      currency: 'INR',
      leadBookingId: 901,
      bookingIds: [901, 902],
      rooms: [
        { bookingId: 901, listingId: 11, listingName: 'Room A', guests: 2, baseAmount: 4000, convenienceFeeAmount: 0, finalAmount: 4000 },
        { bookingId: 902, listingId: 12, listingName: 'Room B', guests: 1, baseAmount: 4000, convenienceFeeAmount: 0, finalAmount: 4000 },
      ],
    });

    render(
      <MemoryRouter>
        <BookingProvider>
          <UnitBookingWidget
            listingId={11}
            propertyId={3}
            listingName="Room A"
            propertySlug="coastal-demo"
            unitSlug="11"
            maxGuests={2}
          />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    // Open multi-room drawer ("Book another room" / multi-room button)
    const multiRoomBtn = screen.getByTestId('multi-room-open-btn');
    fireEvent.click(multiRoomBtn);
    await settle();
    await settle();

    const roomToggle = screen.getByTestId('multi-room-add-12');
    fireEvent.click(roomToggle);
    await settle();

    const bookTogetherBtn = screen.getByTestId('multi-room-book-together');
    fireEvent.click(bookTogetherBtn);
    await settle();

    expect(mocks.createMultiRoomOrder).toHaveBeenCalledTimes(1);
    const [payload] = mocks.createMultiRoomOrder.mock.calls[0];
    expect(payload.infants).toBe(1);
    expect(payload.rooms).toHaveLength(2);
  });

  it('GuestDetailsPage multi-room final-charge preserves per-room childAges, children, and top-level infants', async () => {
    mocks.createMultiRoomOrder.mockRejectedValue(new Error('stop-after-capture'));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({}), { status: 200 })));

    function MultiRoomContextSeeder() {
      const { updateBooking } = useBooking();
      useEffect(() => {
        updateBooking({
          holdId: 901,
          holdToken: 'tok-mr-901',
          holdExpiresAt: new Date(Date.now() + 600_000).toISOString(),
          holdListingId: 11,
          holdPropertySlug: 'coastal-demo',
          holdUnitSlug: '11',
          holdTenantSlug: 'coastal-demo',
          holdListingName: 'Room A + Room B',
          holdGroupReference: 'GRP-901',
          holdMultiRoomSelections: [
            { listingId: 11, listingName: 'Room A', guests: 3, finalAmount: 4000, childAges: [6], children: 1 },
            { listingId: 12, listingName: 'Room B', guests: 3, finalAmount: 4000, childAges: [9], children: 1 },
          ],
          checkIn: istInstantFromCalendarDate(new Date(2027, 6, 10)).toISOString(),
          checkOut: istInstantFromCalendarDate(new Date(2027, 6, 12)).toISOString(),
          guests: 6,
          infants: 1,
          holdPriceBreakdown: {
            baseAmount: 8000,
            discountAmount: 0,
            convenienceFeeAmount: 0,
            finalAmount: 8000,
            nights: 2,
            currency: 'INR',
          },
        });
      }, [updateBooking]);
      return null;
    }

    render(
      <MemoryRouter initialEntries={['/book/coastal-demo/11/details']}>
        <BookingProvider>
          <MultiRoomContextSeeder />
          <Routes>
            <Route path="/book/:propertySlug/:unitSlug/details" element={<GuestDetailsPage />} />
          </Routes>
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    fireEvent.change(screen.getByTestId('guest-booking-name'), { target: { value: 'Asha Rao' } });
    fireEvent.change(screen.getByTestId('guest-booking-email'), { target: { value: 'asha@example.com' } });
    fireEvent.change(screen.getByTestId('guest-booking-phone'), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByTestId('guest-booking-consent'));
    fireEvent.click(screen.getByTestId('guest-booking-submit'));
    await settle();

    expect(mocks.createMultiRoomOrder).toHaveBeenCalledTimes(1);
    const [payload] = mocks.createMultiRoomOrder.mock.calls[0];
    expect(payload.infants).toBe(1);
    expect(payload.rooms).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ listingId: 11, guests: 3, childAges: [6], children: 1 }),
        expect.objectContaining({ listingId: 12, guests: 3, childAges: [9], children: 1 }),
      ]),
    );
  });

  it('CoTravellersCard allows 0 co-travellers when maxCoTravellers === 0 (single-occupancy maxGuests === 1)', () => {
    render(<CoTravellersCard bookingId={77} token="tok77" propertyName="Solo Pod" maxCoTravellers={0} />);

    expect(screen.getByTestId('co-travellers-card')).toHaveTextContent('0/0');
    expect(screen.queryByTestId('co-traveller-add-form')).toBeNull();
    expect(screen.queryByTestId('co-traveller-add-btn')).toBeNull();
  });
});
