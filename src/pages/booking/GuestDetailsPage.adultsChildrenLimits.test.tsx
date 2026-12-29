/**
 * @vitest-environment jsdom
 *
 * NEW-GCP-114 (Row 11): GuestDetailsPage surfaces room maxAdults/maxChildren limits
 * and renders honest server MAX_ADULTS_EXCEEDED / MAX_CHILDREN_EXCEEDED errors.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios, { AxiosError } from 'axios';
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

function renderCheckout(overrides: Record<string, unknown> = {}) {
  window.sessionStorage.setItem(
    'atlas_guest_checkout_hold',
    JSON.stringify({
      savedAt: Date.now(),
      holdListingId: 12,
      holdPropertySlug: 'misty-hills',
      holdUnitSlug: '12',
      holdTenantSlug: 'misty-hills',
      holdListingName: 'Cedar Room',
      holdMaxAdults: 2,
      holdMaxChildren: 1,
      checkIn: istInstantFromCalendarDate(new Date(2027, 5, 8)).toISOString(),
      checkOut: istInstantFromCalendarDate(new Date(2027, 5, 10)).toISOString(),
      guests: 3,
      holdPriceBreakdown: {
        baseAmount: 6000,
        discountAmount: 0,
        convenienceFeeAmount: 0,
        finalAmount: 6000,
        nights: 2,
        currency: 'INR',
      },
      ...overrides,
    }),
  );
  return render(
    <MemoryRouter initialEntries={['/book/misty-hills/12/details']}>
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

describe('NEW-GCP-114 - GuestDetailsPage adult/child limits and server error surfacing', () => {
  it('shows room maxAdults/maxChildren limit in checkout recap and surfaces MAX_ADULTS_EXCEEDED honestly', async () => {
    const err = new AxiosError('Bad Request', 'ERR_BAD_REQUEST', undefined, undefined, {
      status: 400,
      statusText: 'Bad Request',
      data: { code: 'MAX_ADULTS_EXCEEDED', message: 'This room holds up to 2 adults. Please reduce the adult count.' },
      headers: {},
      config: {} as never,
    });
    vi.spyOn(axios, 'post').mockRejectedValue(err);

    renderCheckout();
    await settle();

    expect(screen.getByTestId('gd-adults-children-limit')).toHaveTextContent(/Max 2 adults, 1 child/i);

    fireEvent.change(screen.getByTestId('guest-booking-name'), { target: { value: 'Asha Rao' } });
    fireEvent.change(screen.getByTestId('guest-booking-email'), { target: { value: 'asha@example.com' } });
    fireEvent.change(screen.getByTestId('guest-booking-phone'), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByTestId('guest-booking-consent'));
    fireEvent.click(screen.getByTestId('guest-booking-submit'));
    await settle();

    expect(screen.getByRole('alert')).toHaveTextContent('This room holds up to 2 adults. Please reduce the adult count.');
  });

  it('surfaces MAX_CHILDREN_EXCEEDED fallback message when server sends code only', async () => {
    const err = new AxiosError('Bad Request', 'ERR_BAD_REQUEST', undefined, undefined, {
      status: 400,
      statusText: 'Bad Request',
      data: { code: 'MAX_CHILDREN_EXCEEDED' },
      headers: {},
      config: {} as never,
    });
    vi.spyOn(axios, 'post').mockRejectedValue(err);

    renderCheckout({ holdMaxAdults: 2, holdMaxChildren: 0 });
    await settle();

    fireEvent.change(screen.getByTestId('guest-booking-name'), { target: { value: 'Asha Rao' } });
    fireEvent.change(screen.getByTestId('guest-booking-email'), { target: { value: 'asha@example.com' } });
    fireEvent.change(screen.getByTestId('guest-booking-phone'), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByTestId('guest-booking-consent'));
    fireEvent.click(screen.getByTestId('guest-booking-submit'));
    await settle();

    expect(screen.getByRole('alert')).toHaveTextContent(/children/i);
  });
});
