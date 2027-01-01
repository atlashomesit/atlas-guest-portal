/**
 * @vitest-environment jsdom
 *
 * GCP-080: Multi-room checkout hides Promo, Gift certificate, and Referral panels with one calm inline note,
 * suppresses URL-prefilled promo & cached referral auto-apply, forces promo/referral/GC discounts to 0,
 * and forwards selectedAddOns and infants.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEffect } from 'react';
import { BookingProvider, useBooking } from '@/contexts/BookingContext';
import { istInstantFromCalendarDate } from '@/utils/date';
import GuestDetailsPage from './GuestDetailsPage';
import { settle } from '@/test/settle';

window.HTMLElement.prototype.scrollIntoView = vi.fn();

const createMultiRoomOrderMock = vi.fn();
vi.mock('@/api/multiRoomClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/multiRoomClient')>()),
  createMultiRoomOrder: (...args: unknown[]) => createMultiRoomOrderMock(...args),
  createMultiRoomHold: vi.fn(),
  releaseMultiRoomHold: vi.fn(),
}));
vi.mock('@/tenant/tenantContext', async (importOriginal) => ({ ...(await importOriginal<typeof import("@/tenant/tenantContext")>()),
  getTenantContext: () => ({ slug: 'misty-hills', name: 'Misty Hills', paymentProvider: 'RAZORPAY', bookingMode: 'ONLINE', onlinePaymentsEnabled: true }),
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

const fetchMock = vi.fn();

function seedMultiRoom() {
  window.sessionStorage.setItem(
    'atlas_guest_checkout_hold',
    JSON.stringify({
      savedAt: Date.now(),
      holdId: 91,
      holdToken: 'hold-tok-91',
      holdExpiresAt: new Date(Date.now() + 8 * 60_000).toISOString(),
      holdListingId: 12,
      holdPropertySlug: 'misty-hills',
      holdUnitSlug: '12',
      holdTenantSlug: 'misty-hills',
      holdListingName: 'Cedar Room + Pine Room',
      checkIn: istInstantFromCalendarDate(new Date(2027, 5, 10)).toISOString(),
      checkOut: istInstantFromCalendarDate(new Date(2027, 5, 12)).toISOString(),
      guests: 4,
      infants: 1,
      holdPriceBreakdown: { baseAmount: 5000, discountAmount: 0, convenienceFeeAmount: 0, finalAmount: 5000, nights: 2, currency: 'INR' },
    }),
  );
}

function MultiRoomSeed() {
  const { updateBooking } = useBooking();
  useEffect(() => {
    updateBooking({
      infants: 1,
      holdGroupReference: 'grp-gcp080',
      holdMultiRoomSelections: [
        { listingId: 12, listingName: 'Cedar Room', guests: 2, finalAmount: 2500 },
        { listingId: 13, listingName: 'Pine Room', guests: 2, finalAmount: 2500 },
      ],
    });
  }, [updateBooking]);
  return null;
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  window.localStorage.setItem('atlas_guest_promo_code', 'SUMMER20');
  window.localStorage.setItem('atlas_guest_referral_code', 'FRIEND10');
  seedMultiRoom();
  createMultiRoomOrderMock.mockReset();
  createMultiRoomOrderMock.mockResolvedValue({
    keyId: 'k',
    orderId: 'o',
    bookingId: 91,
    leadBookingId: 91,
    amount: 5500,
    bookingToken: 't',
  });
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
    const url = String(input);
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (url.includes('/add-ons')) return json([{ addOnServiceId: 5, name: 'Extra bed', price: 500, priceType: 'per_booking' }]);
    if (url.includes('/promo') || url.includes('/pricing/breakdown')) {
      return json({ valid: true, discountAmount: 1000, finalAmount: 4000, baseAmount: 5000 });
    }
    return json({});
  });
  vi.stubGlobal('fetch', fetchMock);
  (window as unknown as { Razorpay: unknown }).Razorpay = class {
    open = vi.fn();
    on = vi.fn();
  };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('GCP-080 - multi-room checkout hides codes/gift certs and forwards add-ons & infants', () => {
  it('hides promo, gift cert, and referral panels, shows one calm note, and never auto-applies URL promo', async () => {
    render(
      <MemoryRouter initialEntries={['/book/misty-hills/12/details?promo=SUMMER20']}>
        <BookingProvider>
          <MultiRoomSeed />
          <Routes>
            <Route path="/book/:propertySlug/:unitSlug/details" element={<GuestDetailsPage />} />
          </Routes>
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    expect(screen.queryByTestId('gd-promo-panel')).not.toBeInTheDocument();
    expect(screen.queryByTestId('gd-gift-cert-disclosure')).not.toBeInTheDocument();
    expect(screen.queryByTestId('gd-referral-panel')).not.toBeInTheDocument();
    expect(screen.getByTestId('gd-multi-room-codes-note')).toHaveTextContent(
      'Promo codes, referral codes, and gift certificates apply to single-room bookings.',
    );
    // Total stays 5000 (not discounted by SUMMER20)
    expect(screen.getByTestId('checkout-total-amount')).toHaveTextContent('5,000');
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/promo'))).toBe(false);

    // Tick add-on and submit -> selectedAddOns and infants forwarded
    fireEvent.click(screen.getByRole('button', { name: /add-on/i }));
    fireEvent.click(screen.getByRole('button', { name: /increase extra bed/i }));
    fireEvent.change(screen.getByTestId('guest-booking-name'), { target: { value: 'Asha Rao' } });
    fireEvent.change(screen.getByTestId('guest-booking-email'), { target: { value: 'asha@example.com' } });
    fireEvent.change(screen.getByTestId('guest-booking-phone'), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByTestId('guest-booking-consent'));
    await act(async () => {
      fireEvent.click(screen.getByTestId('guest-booking-submit'));
    });
    await settle();

    expect(createMultiRoomOrderMock).toHaveBeenCalledTimes(1);
    expect(createMultiRoomOrderMock.mock.calls[0][0]).toMatchObject({
      selectedAddOns: [{ addOnServiceId: 5, quantity: 1 }],
      infants: 1,
    });
  });
});
