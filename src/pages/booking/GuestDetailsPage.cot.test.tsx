/**
 * @vitest-environment jsdom
 *
 * NEW-GCP-117-FE (Row 14): GuestDetailsPage fetches GET /api/listings/{listingId}/cot-availability
 * with stay dates, shows honest cot status (free / +fee / none free), and wires cotRequested
 * into the checkout init-hold and order BookingDraftDto payload.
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
vi.mock('@/tenant/tenantContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/tenant/tenantContext')>()),
  getTenantContext: () => ({
    slug: 'misty-hills',
    name: 'Misty Hills',
    paymentProvider: 'RAZORPAY',
    bookingMode: 'ONLINE',
    onlinePaymentsEnabled: true,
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

function renderCheckout() {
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
      holdPriceBreakdown: {
        baseAmount: 6000,
        discountAmount: 0,
        convenienceFeeAmount: 0,
        finalAmount: 6000,
        nights: 2,
        currency: 'INR',
      },
    }),
  );
  return render(
    <MemoryRouter initialEntries={['/book/misty-hills/12/details?checkIn=2027-06-08&checkOut=2027-06-10&guests=2&infants=1']}>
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
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('NEW-GCP-117-FE - GuestDetailsPage baby cot availability & cotRequested draft field', () => {
  it('queries cot-availability with stay dates, shows free status, and sends cotRequested: true in init-hold BookingDraftDto when ticked', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/listings/12/cot-availability')) {
        return new Response(
          JSON.stringify({ cotAvailable: true, totalOwned: 2, freeForDates: 1, optionalFeeInr: 0 }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchMock);
    const post = vi.spyOn(axios, 'post').mockResolvedValue({
      data: { holdId: 501, holdExpiresAt: new Date(Date.now() + 600_000).toISOString(), prepToken: 'tok-501' },
    });

    renderCheckout();
    await settle();
    await settle();

    expect(
      fetchMock.mock.calls.some(([u]) =>
        String(u).includes('/api/listings/12/cot-availability?checkIn=2027-06-08&checkOut=2027-06-10'),
      ),
    ).toBe(true);

    expect(screen.getByTestId('gd-cot-availability')).toHaveTextContent(/Baby cot available \(free\)/i);
    const checkbox = screen.getByTestId('gd-cot-request-checkbox') as HTMLInputElement;
    expect(checkbox).not.toBeDisabled();
    expect(checkbox.checked).toBe(false);
    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(true);

    fireEvent.change(screen.getByTestId('guest-booking-name'), { target: { value: 'Asha Rao' } });
    fireEvent.change(screen.getByTestId('guest-booking-email'), { target: { value: 'asha@example.com' } });
    fireEvent.change(screen.getByTestId('guest-booking-phone'), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByTestId('guest-booking-consent'));
    fireEvent.click(screen.getByTestId('guest-booking-submit'));
    await settle();

    const orderCalls = post.mock.calls.filter(([url]) => String(url).includes('/api/Razorpay/order'));
    expect(orderCalls.length).toBeGreaterThanOrEqual(1);
    const drafts = orderCalls.map(([, body]) => (body as { bookingDraft?: { cotRequested?: boolean } }).bookingDraft);
    for (const draft of drafts) {
      expect(draft?.cotRequested).toBe(true);
    }
  });

  it('shows "No baby cots free for these dates" and disables checkbox when freeForDates === 0', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes('/api/listings/12/cot-availability')) {
          return new Response(
            JSON.stringify({ cotAvailable: true, totalOwned: 1, freeForDates: 0, optionalFeeInr: 400 }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } });
      }),
    );

    renderCheckout();
    await settle();
    await settle();

    expect(screen.getByTestId('gd-cot-availability')).toHaveTextContent(/No baby cots free for these dates/i);
    const checkbox = screen.getByTestId('gd-cot-request-checkbox') as HTMLInputElement;
    expect(checkbox).toBeDisabled();
    expect(checkbox.checked).toBe(false);
  });
});
