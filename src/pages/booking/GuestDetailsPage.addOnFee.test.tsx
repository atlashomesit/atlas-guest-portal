/**
 * GCP-066: on a host who passes the payment fee to guests, a gift certificate is charged the fee on add-ons too. The page shows
 * that same total. The server takes 5,665 for this case (Gcp066GiftAddOnTransactionTests).
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingProvider } from '@/contexts/BookingContext';
import { istInstantFromCalendarDate } from '@/utils/date';
import GuestDetailsPage from './GuestDetailsPage';
import { settle } from '@/test/settle';

window.HTMLElement.prototype.scrollIntoView = vi.fn();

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
const previewTotals: number[] = [];
let completed = 0;

function seed(fee: { percent: number; amount: number }) {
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
      holdPriceBreakdown: {
        baseAmount: 5000, discountAmount: 0, convenienceFeeAmount: fee.amount, convenienceFeePercent: fee.percent,
        finalAmount: 5000 + fee.amount, nights: 2, currency: 'INR',
      },
    }),
  );
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  previewTotals.length = 0;
  completed = 0;
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (url.includes('/add-ons')) return json([{ addOnServiceId: 5, name: 'Extra bed', price: 500, priceType: 'per_booking' }]);
    if (url.includes('/gift-certificates/preview')) {
      const total = JSON.parse(String(init?.body)).stayTotalInr as number;
      previewTotals.push(total);
      return json({ valid: true, code: 'GIFT-FULL', remainingBalanceInr: 9000, applicableAmountInr: Math.min(9000, total), remainingToPayInr: 0, expiresOn: '2029-12-31' });
    }
    if (url.includes('/gift-certificates/complete-booking')) {
      completed += 1;
      return json({ bookingId: 91, bookingToken: 'hold-tok-91', bookingReference: 'ATL-91', appliedAmount: 5665, remainingBalance: 3335 });
    }
    return json({});
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function open() {
  render(
    <MemoryRouter initialEntries={['/book/misty-hills/12/details']}>
      <BookingProvider>
        <Routes>
          <Route path="/book/:propertySlug/:unitSlug/details" element={<GuestDetailsPage />} />
          <Route path="/booking/:bookingId" element={<div>Confirmed</div>} />
        </Routes>
      </BookingProvider>
    </MemoryRouter>,
  );
  await settle();
  await settle();
}

async function tickExtraBed() {
  fireEvent.click(screen.getByRole('button', { name: /add-on/i }));
  fireEvent.click(screen.getByRole('button', { name: /increase extra bed/i }));
  await settle();
}

async function applyGiftCertificate() {
  fireEvent.click(screen.getByTestId('gd-gift-cert-trigger'));
  fireEvent.change(screen.getByTestId('guest-booking-gift-cert'), { target: { value: 'GIFT-FULL' } });
  fireEvent.click(screen.getByTestId('guest-booking-gift-cert-apply'));
  await settle();
}

const amountOf = (testId: string) => Number((screen.getByTestId(testId).textContent ?? '').split(':').pop()!.replace(/[^0-9]/g, ''));
const rowAmount = (testId: string) => Number((screen.getByTestId(testId).querySelector('.num')!.textContent ?? '').replace(/[^0-9]/g, ''));

describe('GCP-066 - the gift checkout shows the fee on add-ons that the certificate is charged', () => {
  it('stay 5,150 + extra bed 500 on a 3% fee host: the page shows 5,665, the amount taken', async () => {
    seed({ percent: 3, amount: 150 });
    await open();
    await tickExtraBed();
    await applyGiftCertificate();

    expect(previewTotals).toEqual([5665]);
    expect(rowAmount('gift-cert-credit-row')).toBe(5665);
    expect(rowAmount('checkout-payment-processing-row')).toBe(165);
    expect(amountOf('checkout-total-amount')).toBe(0);
  });

  it('an extra bed ticked after the certificate is applied is still covered in full, fee included', async () => {
    seed({ percent: 3, amount: 150 });
    await open();
    await applyGiftCertificate();
    await tickExtraBed();

    expect(rowAmount('gift-cert-credit-row')).toBe(5665);
    expect(amountOf('checkout-total-amount')).toBe(0);
    fireEvent.change(screen.getByTestId('guest-booking-name'), { target: { value: 'Asha Rao' } });
    fireEvent.change(screen.getByTestId('guest-booking-email'), { target: { value: 'asha@example.com' } });
    fireEvent.change(screen.getByTestId('guest-booking-phone'), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByTestId('guest-booking-consent'));
    await act(async () => {
      fireEvent.click(screen.getByTestId('guest-booking-submit'));
    });
    await settle();
    expect(completed).toBe(1);
  });

  it('a host who keeps the fee: no fee on the extra bed, the certificate is charged 5,500', async () => {
    seed({ percent: 0, amount: 0 });
    await open();
    await tickExtraBed();
    await applyGiftCertificate();

    expect(rowAmount('gift-cert-credit-row')).toBe(5500);
    expect(screen.queryByTestId('checkout-payment-processing-row')).toBeNull();
  });
});
