/**
 * GCP-028: the infants a guest picked in search are shown at checkout and sent with the order; with none, nothing is sent.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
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

function show(search: string) {
  window.sessionStorage.setItem(
    'atlas_guest_checkout_hold',
    JSON.stringify({
      savedAt: Date.now(),
      holdListingId: 12,
      holdPropertySlug: 'misty-hills',
      holdUnitSlug: '12',
      holdTenantSlug: 'misty-hills',
      holdListingName: 'Cedar Room',
      checkIn: istInstantFromCalendarDate(new Date(2027, 5, 8)).toISOString(),
      checkOut: istInstantFromCalendarDate(new Date(2027, 5, 10)).toISOString(),
      guests: 2,
      holdPriceBreakdown: { baseAmount: 6000, discountAmount: 0, convenienceFeeAmount: 0, finalAmount: 6000, nights: 2, currency: 'INR' },
    }),
  );
  return render(
    <MemoryRouter initialEntries={[`/book/misty-hills/12/details${search}`]}>
      <BookingProvider>
        <Routes>
          <Route path="/book/:propertySlug/:unitSlug/details" element={<GuestDetailsPage />} />
        </Routes>
      </BookingProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({}), { status: 200 })));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('GCP-028 - infants at checkout', () => {
  it.each([
    ['one infant', '?checkIn=2027-06-08&checkOut=2027-06-10&guests=2&infants=1', 1],
    ['no infant', '?checkIn=2027-06-08&checkOut=2027-06-10&guests=2', undefined],
  ])('%s: the order body carries the number only when there is one', async (_name, search, infants) => {
    const post = vi.spyOn(axios, 'post').mockResolvedValue({ data: {} });
    show(search as string);
    await settle();

    if (infants) expect(screen.getByTestId('gd-infants-line').textContent).toContain('1 infant');
    else expect(screen.queryByTestId('gd-infants-line')).toBeNull();

    fireEvent.change(screen.getByTestId('guest-booking-name'), { target: { value: 'Asha Rao' } });
    fireEvent.change(screen.getByTestId('guest-booking-email'), { target: { value: 'asha@example.com' } });
    fireEvent.change(screen.getByTestId('guest-booking-phone'), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByTestId('guest-booking-consent'));
    fireEvent.click(screen.getByTestId('guest-booking-submit'));
    await settle();
    expect(post.mock.calls.some(([url]) => String(url).includes('/api/Razorpay/order'))).toBe(true);
    const bodies = post.mock.calls.filter(([url]) => String(url).includes('/api/Razorpay/order'))
      .map(([, body]) => (body as { bookingDraft: { infants?: number; guests: number } }).bookingDraft);
    for (const draft of bodies) {
      expect(draft.infants).toBe(infants);
      expect(draft.guests ?? 2).toBe(2);
    }
  });
});
