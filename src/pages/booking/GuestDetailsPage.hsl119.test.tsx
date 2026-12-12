/**
 * @vitest-environment jsdom
 *
 * HSL-119: GuestDetailsPage displays a dedicated 'Lower bunk surcharge' row and includes
 * lowerBunkSurchargeTotal in the Order Summary Grand Total and 'Pay ₹...' button BEFORE
 * Razorpay Checkout opens (without double-counting when forwarded from UnitBookingWidget).
 */
import { cleanup, render, screen } from '@testing-library/react';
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
vi.mock('@/tenant/tenantContext', () => ({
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
});
