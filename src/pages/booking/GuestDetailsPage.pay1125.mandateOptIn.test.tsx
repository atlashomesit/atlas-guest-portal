import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import axios from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingProvider } from '@/contexts/BookingContext';
import { BookingPaymentPlanCard } from '@/components/booking/BookingPaymentPlanCard';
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
  getTenantContext: () => ({ slug: 'atlas', name: 'Atlas Homes', paymentProvider: 'RAZORPAY', bookingMode: 'ONLINE' }),
}));

vi.mock('@/api/checkoutInfoClient', () => ({
  fetchListingCheckoutInfo: vi.fn(async () => ({
    listingId: 637,
    hostName: 'Grove & Co',
    hasHouseRules: false,
    houseRulesText: null,
    houseRulesPdfUrl: null,
    houseRulesStructuredJson: null,
    hostWhatsAppDigits: '919123456789',
    hostPhoneDigits: '919123456780',
    bookingMode: 'ONLINE',
    onlinePaymentsAvailable: true,
    securityDepositAmount: null,
  })),
}));

const CHECKOUT_HOLD_KEY = 'atlas_guest_checkout_hold';

function seedDraft() {
  window.sessionStorage.setItem(
    CHECKOUT_HOLD_KEY,
    JSON.stringify({
      savedAt: Date.now(),
      holdListingId: 637,
      holdPropertySlug: 'grove-co',
      holdUnitSlug: 'penthouse',
      holdTenantSlug: 'grove-and-co',
      holdListingName: 'Penthouse Suite',
      holdPriceBreakdown: { baseAmount: 5000, discountAmount: 0, convenienceFeeAmount: 150, finalAmount: 5150, nights: 1, currency: 'INR' },
      checkIn: istInstantFromCalendarDate(new Date(2026, 9, 20)).toISOString(),
      checkOut: istInstantFromCalendarDate(new Date(2026, 9, 21)).toISOString(),
      guests: 2,
    }),
  );
}

describe('PAY-1125: GuestDetailsPage & BookingPaymentPlanCard off-session mandate opt-in consent', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  it('hides mandate opt-in consent toggle on GuestDetailsPage when API flag is disabled', async () => {
    vi.spyOn(axios, 'get').mockImplementation(async (url: string) => {
      if (url.includes('/api/public/guest-mandates/config')) {
        return { data: { enabled: false } };
      }
      return { data: {} };
    });

    seedDraft();
    render(
      <MemoryRouter initialEntries={['/book/grove-co/penthouse/details?tenant=grove-and-co']}>
        <BookingProvider>
          <GuestDetailsPage />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    expect(screen.queryByTestId('guest-mandate-optin-checkbox')).toBeNull();
  });

  it('shows RBI 24-hour mandate opt-in consent toggle on GuestDetailsPage and BookingPaymentPlanCard when enabled by API', async () => {
    vi.spyOn(axios, 'get').mockImplementation(async (url: string) => {
      if (url.includes('/api/public/guest-mandates/config')) {
        return { data: { enabled: true } };
      }
      return { data: {} };
    });

    seedDraft();
    render(
      <MemoryRouter initialEntries={['/book/grove-co/penthouse/details?tenant=grove-and-co']}>
        <BookingProvider>
          <GuestDetailsPage />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    const checkbox = screen.getByTestId('guest-mandate-optin-checkbox') as HTMLInputElement;
    expect(checkbox).toBeInTheDocument();
    expect(checkbox.checked).toBe(false);
    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(true);

    // BookingPaymentPlanCard also renders optional RBI mandate opt-in toggle when enabled
    const onToggle = vi.fn();
    render(
      <MemoryRouter>
        <BookingPaymentPlanCard
          paymentPlan="DepositNow"
          depositPercent={25}
          amountReceived={2500}
          balanceDue={7500}
          balanceDueAtUtc="2026-12-10T10:00:00Z"
          payLinkToken="tok_1125"
          isCancelled={false}
          offSessionMandateEnabled
          mandateOptInAccepted={false}
          onMandateOptInChange={onToggle}
        />
      </MemoryRouter>,
    );

    const cardCheckbox = screen.getByTestId('payment-plan-mandate-optin-checkbox') as HTMLInputElement;
    expect(cardCheckbox).toBeInTheDocument();
    fireEvent.click(cardCheckbox);
    expect(onToggle).toHaveBeenCalledWith(true);
  });
});
