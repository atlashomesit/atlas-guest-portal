/**
 * GCP-066: an extra bed (or any add-on) a guest ticks is sent on the several-rooms order and on the gift-certificate completion.
 * Both used to send none, so no booking recorded it and nobody was charged for it.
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
const completeBodies: Array<Record<string, unknown>> = [];
let extraBedLeft: number | null = null;

function seed() {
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
      holdListingName: 'Cedar Room',
      checkIn: istInstantFromCalendarDate(new Date(2027, 5, 10)).toISOString(),
      checkOut: istInstantFromCalendarDate(new Date(2027, 5, 12)).toISOString(),
      guests: 2,
      holdPriceBreakdown: { baseAmount: 5000, discountAmount: 0, convenienceFeeAmount: 0, finalAmount: 5000, nights: 2, currency: 'INR' },
    }),
  );
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  seed();
  completeBodies.length = 0;
  extraBedLeft = null;
  createMultiRoomOrderMock.mockReset();
  createMultiRoomOrderMock.mockResolvedValue({ keyId: 'k', orderId: 'o', bookingId: 91, leadBookingId: 91, amount: 6000, bookingToken: 't' });
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (url.includes('/add-ons')) return json([{ addOnServiceId: 5, name: 'Extra bed', price: 500, priceType: 'per_booking', maxQuantity: extraBedLeft }]);
    if (url.includes('/gift-certificates/preview')) {
      return json({ valid: true, code: 'GIFT-FULL', remainingBalanceInr: 9000, applicableAmountInr: 6000, remainingToPayInr: 0, expiresOn: '2029-12-31' });
    }
    if (url.includes('/gift-certificates/complete-booking')) {
      completeBodies.push(JSON.parse(String(init?.body)));
      return json({ bookingId: 91, bookingToken: 'hold-tok-91', bookingReference: 'ATL-91', appliedAmount: 6000, remainingBalance: 3000 });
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

function SeveralRooms() {
  const { updateBooking } = useBooking();
  useEffect(() => {
    updateBooking({
      holdGroupReference: 'grp-abc',
      holdMultiRoomSelections: [
        { listingId: 12, listingName: 'Cedar Room', guests: 1, finalAmount: 2500 },
        { listingId: 13, listingName: 'Pine Room', guests: 1, finalAmount: 2500 },
      ],
    });
  }, [updateBooking]);
  return null;
}

async function tickTwoExtraBedsAndPay(severalRooms: boolean, giftCode?: string) {
  render(
    <MemoryRouter initialEntries={['/book/misty-hills/12/details']}>
      <BookingProvider>
        {severalRooms && <SeveralRooms />}
        <Routes>
          <Route path="/book/:propertySlug/:unitSlug/details" element={<GuestDetailsPage />} />
          <Route path="/booking/:bookingId" element={<div>Confirmed</div>} />
        </Routes>
      </BookingProvider>
    </MemoryRouter>,
  );
  await settle();
  await settle();
  fireEvent.click(screen.getByRole('button', { name: /add-on/i }));
  const plus = screen.getByRole('button', { name: /increase extra bed/i });
  fireEvent.click(plus);
  fireEvent.click(plus);
  if (giftCode) {
    fireEvent.click(screen.getByTestId('gd-gift-cert-trigger'));
    fireEvent.change(screen.getByTestId('guest-booking-gift-cert'), { target: { value: giftCode } });
    fireEvent.click(screen.getByTestId('guest-booking-gift-cert-apply'));
    await settle();
  }
  fireEvent.change(screen.getByTestId('guest-booking-name'), { target: { value: 'Asha Rao' } });
  fireEvent.change(screen.getByTestId('guest-booking-email'), { target: { value: 'asha@example.com' } });
  fireEvent.change(screen.getByTestId('guest-booking-phone'), { target: { value: '9876543210' } });
  fireEvent.click(screen.getByTestId('guest-booking-consent'));
  await act(async () => {
    fireEvent.click(screen.getByTestId('guest-booking-submit'));
  });
  await settle();
  await settle();
}

describe('GCP-066 - add-ons are carried on both checkout paths that dropped them', () => {
  it('sends the ticked add-on and its quantity on the several-rooms order', async () => {
    await tickTwoExtraBedsAndPay(true);
    expect(createMultiRoomOrderMock).toHaveBeenCalledTimes(1);
    expect(createMultiRoomOrderMock.mock.calls[0][0]).toMatchObject({ selectedAddOns: [{ addOnServiceId: 5, quantity: 2 }] });
  });

  it('sends the ticked add-on and its quantity on the gift-certificate completion', async () => {
    await tickTwoExtraBedsAndPay(false, 'GIFT-FULL');
    expect(completeBodies).toHaveLength(1);
    expect(completeBodies[0]).toMatchObject({ selectedAddOns: [{ addOnServiceId: 5, quantity: 2 }] });
  });
});

describe('GCP-078 - a host who owns a number of an add-on never has the guest tick more', () => {
  async function openAddOns() {
    render(
      <MemoryRouter initialEntries={['/book/misty-hills/12/details']}>
        <BookingProvider>
          <Routes>
            <Route path="/book/:propertySlug/:unitSlug/details" element={<GuestDetailsPage />} />
          </Routes>
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /add-on/i }));
    return screen.getByRole('button', { name: /increase extra bed/i }) as HTMLButtonElement;
  }

  it('asks for the stay dates, stops + at what is left, and says so', async () => {
    extraBedLeft = 1;
    const plus = await openAddOns();
    expect(screen.getByTestId('addon-left-5')).toHaveTextContent('1 left for your dates');
    fireEvent.click(plus);
    expect(plus).toBeDisabled();
    expect(fetchMock.mock.calls.map((c) => String(c[0])).join(' ')).toContain('/listings/12/add-ons?checkIn=2027-06-10&checkOut=2027-06-12&holdId=91');
  });

  it('says so when none are left', async () => {
    extraBedLeft = 0;
    const plus = await openAddOns();
    expect(plus).toBeDisabled();
    expect(screen.getByTestId('addon-left-5')).toHaveTextContent('Not available for your dates');
  });

  it('keeps the ceiling of five when the host set no number', async () => {
    const plus = await openAddOns();
    for (let i = 0; i < 6; i++) fireEvent.click(plus);
    expect(plus).toBeDisabled();
    expect(plus.parentElement).toHaveTextContent('5');
    expect(screen.queryByTestId('addon-left-5')).toBeNull();
  });
});
