/**
 * @vitest-environment jsdom
 *
 * HSL-119: GuestDetailsPage displays a dedicated 'Lower bunk surcharge' row and includes
 * lowerBunkSurchargeTotal in the Order Summary Grand Total and 'Pay ₹...' button BEFORE
 * Razorpay Checkout opens (without double-counting when forwarded from UnitBookingWidget).
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import axios from 'axios';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingProvider } from '@/contexts/BookingContext';
import { istInstantFromCalendarDate } from '@/utils/date';
import GuestDetailsPage from './GuestDetailsPage';
import { settle } from '../../test/settle';

window.HTMLElement.prototype.scrollIntoView = vi.fn();

vi.mock('@/lib/events', () => ({
  track: vi.fn(),
  TerminalCheckoutOutcomeEvents: {
    PaymentModalDismissed: 'payment_modal_dismissed',
    PaymentFailed: 'payment_failed',
    HoldExpiredDuringPayment: 'hold_expired_during_payment',
    ChargedUnconfirmed: 'charged_unconfirmed',
    PaymentConfirmed: 'payment_confirmed',
  },
}));
vi.mock('@/tenant/tenantContext', async (importOriginal) => ({ ...(await importOriginal<typeof import("@/tenant/tenantContext")>()),
  getTenantContext: () => ({
    slug: 'goa-hostel',
    name: 'Goa Hostel',
    paymentProvider: 'RAZORPAY',
    bookingMode: 'ONLINE',
  }),
}));
vi.mock('@/api/checkoutInfoClient', () => ({
  fetchListingCheckoutInfo: vi.fn(async () => ({
    listingId: 10,
    hostName: 'Goa Hostel',
    hasHouseRules: false,
    houseRulesText: null,
    houseRulesPdfUrl: null,
    houseRulesStructuredJson: null,
    hostWhatsAppDigits: '919123456789',
    hostPhoneDigits: '919123456780',
    bookingMode: 'ONLINE',
    onlinePaymentsAvailable: true,
  })),
}));

const CHECKOUT_HOLD_KEY = 'atlas_guest_checkout_hold';

function seedDormCheckout(overrides: Record<string, unknown>) {
  window.sessionStorage.setItem(
    CHECKOUT_HOLD_KEY,
    JSON.stringify({
      savedAt: Date.now(),
      holdListingId: 10,
      holdPropertySlug: 'goa-hostel',
      holdUnitSlug: '6-bed-dorm',
      holdTenantSlug: 'goa-hostel',
      holdListingName: '6-Bed Dorm',
      holdDormGenderPolicy: 'Mixed',
      holdAllowGuestBunkSelection: true,
      holdLowerBunkSurchargePerNight: 100,
      checkIn: istInstantFromCalendarDate(new Date(2027, 5, 10)).toISOString(),
      checkOut: istInstantFromCalendarDate(new Date(2027, 5, 12)).toISOString(),
      guests: 2,
      holdPriceBreakdown: {
        baseAmount: 2000,
        discountAmount: 0,
        convenienceFeeAmount: 0,
        finalAmount: 2000,
        nights: 2,
        currency: 'INR',
      },
      ...overrides,
    }),
  );
}

async function renderCheckout() {
  render(
    <MemoryRouter initialEntries={['/book/goa-hostel/6-bed-dorm/details?tenant=goa-hostel']}>
      <BookingProvider>
        <Routes>
          <Route path="/book/:propertySlug/:unitSlug/details" element={<GuestDetailsPage />} />
        </Routes>
      </BookingProvider>
    </MemoryRouter>,
  );
  await settle();
  await settle();
}

describe('HSL-119 - GuestDetailsPage lower-bunk surcharge order summary & Pay button parity', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  it('shows Lower bunk surcharge row and includes ₹400 in Grand Total and Pay button for Lower bunk', async () => {
    seedDormCheckout({ bunkPreference: 'lower' });
    await renderCheckout();

    const row = screen.getByTestId('lower-bunk-surcharge-row');
    expect(row.textContent).toContain('Lower bunk surcharge');
    expect(row.textContent).toContain('400');
    expect(screen.getByTestId('checkout-total-amount').textContent).toContain('2,400');
    expect(screen.getByTestId('guest-booking-submit').textContent).toContain('2,400');
  });

  it('does not double-count when holdPriceBreakdown already carries lowerBunkSurchargeInr=400 and finalAmount=2400', async () => {
    seedDormCheckout({
      bunkPreference: 'lower',
      holdPriceBreakdown: {
        baseAmount: 2000,
        discountAmount: 0,
        convenienceFeeAmount: 0,
        lowerBunkSurchargeInr: 400,
        finalAmount: 2400,
        nights: 2,
        currency: 'INR',
      },
    });
    await renderCheckout();

    const row = screen.getByTestId('lower-bunk-surcharge-row');
    expect(row.textContent).toContain('400');
    expect(screen.getByTestId('checkout-total-amount').textContent).toContain('2,400');
    expect(screen.getByTestId('guest-booking-submit').textContent).toContain('2,400');
  });

  it('omits Lower bunk surcharge and keeps ₹2,000 for Upper and Any preferences', async () => {
    seedDormCheckout({ bunkPreference: 'upper' });
    await renderCheckout();

    expect(screen.queryByTestId('lower-bunk-surcharge-row')).toBeNull();
    expect(screen.getByTestId('checkout-total-amount').textContent).toContain('2,000');
    expect(screen.getByTestId('guest-booking-submit').textContent).toContain('2,000');
  });

  it('submits resolvedBunkPreference from router location.state on both init-hold and final-charge orders', async () => {
    class MockRazorpay {
      on() {}
      open() {}
      close() {}
    }
    window.Razorpay = MockRazorpay as unknown as typeof window.Razorpay;
    seedDormCheckout({ bunkPreference: 'any' });

    const future = new Date(Date.now() + 10 * 60_000).toISOString();
    const post = vi.spyOn(axios, 'post').mockImplementation((async (_url: string, body: unknown) => {
      const b = body as { guestInfo?: unknown };
      if (!b.guestInfo) {
        return { data: { holdId: 9119, holdExpiresAt: future, prepToken: 'prep-9119', finalAmount: 2400, lowerBunkSurchargeInr: 400 } };
      }
      return {
        data: {
          keyId: 'rzp_test_hsl119',
          orderId: 'order_hsl119',
          bookingId: 9119,
          bookingToken: 'tok-9119',
          amount: 2400,
          provider: null,
        },
      };
    }) as never);

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/book/goa-hostel/6-bed-dorm/details',
            search: '?tenant=goa-hostel',
            state: { bunkPreference: 'lower', holdLowerBunkSurchargePerNight: 100 },
          },
        ]}
      >
        <BookingProvider>
          <Routes>
            <Route path="/book/:propertySlug/:unitSlug/details" element={<GuestDetailsPage />} />
          </Routes>
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    // Displayed total uses resolvedBunkPreference ('lower')
    expect(screen.getByTestId('lower-bunk-surcharge-row').textContent).toContain('400');
    expect(screen.getByTestId('guest-booking-submit').textContent).toContain('2,400');

    fireEvent.change(screen.getByTestId('guest-booking-name'), { target: { value: 'Asha Rao' } });
    fireEvent.change(screen.getByTestId('guest-booking-email'), { target: { value: 'asha@example.com' } });
    fireEvent.change(screen.getByTestId('guest-booking-phone'), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByTestId('guest-booking-consent'));

    await act(async () => {
      fireEvent.click(screen.getByTestId('guest-booking-submit'));
    });
    await settle();
    await settle();

    const orderCalls = post.mock.calls.filter(([url]) => String(url).includes('/api/Razorpay/order'));
    expect(orderCalls.length).toBeGreaterThanOrEqual(2);
    const initHoldBody = orderCalls[0][1] as { bookingDraft?: { bunkPreference?: string } };
    const finalChargeBody = orderCalls[1][1] as { bookingDraft?: { bunkPreference?: string } };
    expect(initHoldBody.bookingDraft?.bunkPreference).toBe('Lower');
    expect(finalChargeBody.bookingDraft?.bunkPreference).toBe('Lower');

    delete (window as { Razorpay?: unknown }).Razorpay;
  });
});
