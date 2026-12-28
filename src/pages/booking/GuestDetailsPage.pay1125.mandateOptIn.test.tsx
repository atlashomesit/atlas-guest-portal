import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import axios from 'axios';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingProvider } from '@/contexts/BookingContext';
import { BookingPaymentPlanCard } from '@/components/booking/BookingPaymentPlanCard';
import BookingConfirmationPage from '@/pages/BookingConfirmationPage';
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

  it('wires offSessionMandateOptIn into POST /api/Razorpay/order and triggers /api/public/guest-mandates/enroll on confirmed checkout', async () => {
    vi.spyOn(axios, 'get').mockImplementation(async (url: string) => {
      if (url.includes('/api/public/guest-mandates/config')) {
        return { data: { enabled: true } };
      }
      return { data: {} };
    });

    const postCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
    vi.spyOn(axios, 'post').mockImplementation(async (url: string, data?: unknown) => {
      postCalls.push({ url, body: (data ?? {}) as Record<string, unknown> });
      if (url.includes('/api/Razorpay/order')) {
        const payload = (data ?? {}) as Record<string, unknown>;
        if (!payload.guestInfo) {
          // init-hold step
          return { data: { holdId: 9001, prepToken: 'hold_tok_9001', holdExpiresAt: new Date(Date.now() + 600_000).toISOString() } };
        }
        // final-charge step (RNPL zero-deposit confirmedWithoutGateway to test full end-to-end submit + enroll)
        return { data: { confirmedWithoutGateway: true, bookingId: 9001, bookingToken: 'bk_tok_9001' } };
      }
      if (url.includes('/api/public/guest-mandates/enroll')) {
        return { data: { mandateId: 77, status: 'PendingAuth', authorizationOrderId: 'order_mnd_77' } };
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

    fireEvent.change(screen.getByTestId('guest-booking-name'), { target: { value: 'Priya Menon' } });
    fireEvent.change(screen.getByTestId('guest-booking-email'), { target: { value: 'priya@example.com' } });
    fireEvent.change(screen.getByTestId('guest-booking-phone'), { target: { value: '9811122233' } });
    fireEvent.click(screen.getByTestId('guest-mandate-optin-checkbox'));
    fireEvent.click(screen.getByTestId('guest-booking-consent'));

    const submitBtn = screen.getByTestId('guest-booking-submit');
    fireEvent.click(submitBtn);
    await settle();
    await settle();
    await settle();

    const finalOrderCall = postCalls.find((c) => c.url.includes('/api/Razorpay/order') && Boolean(c.body.guestInfo));
    expect(finalOrderCall).toBeDefined();
    expect(finalOrderCall?.body.offSessionMandateOptIn).toBe(true);
    expect(String(finalOrderCall?.body.offSessionMandateConsentText ?? '')).toContain('24-hour');

    const enrollCall = postCalls.find((c) => c.url.includes('/api/public/guest-mandates/enroll'));
    expect(enrollCall).toBeDefined();
    expect(enrollCall?.body.bookingId).toBe(9001);
    expect(enrollCall?.body.bookingToken).toBe('bk_tok_9001');
  });

  it('BookingConfirmationPage probes /api/public/guest-mandates/config, passes offSessionMandateEnabled to BookingPaymentPlanCard, and enrolls on opt-in', async () => {
    const fetchCalls: Array<{ url: string; method: string; body?: string }> = [];
    vi.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      fetchCalls.push({ url, method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? init.body : undefined });
      if (url.includes('/api/guest/bookings/101/summary')) {
        return new Response(
          JSON.stringify({
            bookingId: 101,
            listingId: 777,
            guestId: 3001,
            guestName: 'Aarav',
            propertyName: 'Atlas Stay',
            listingName: 'Garden Villa',
            checkinDate: '2026-12-20',
            checkoutDate: '2026-12-22',
            nights: 2,
            status: 'Confirmed',
            propertyAddress: 'Coorg',
            propertyPhone: '+919999999999',
            checkinInstructions: 'Front desk',
            currency: 'INR',
            totalAmount: 10000,
            amountReceived: 2500,
            balanceDue: 7500,
            paymentPlan: 'DepositNow',
            depositPercent: 25,
            balanceDueAtUtc: '2026-12-17T10:00:00Z',
            payLinkToken: 'pay_tok_101',
            wifiVisible: false,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('/api/public/guest-mandates/config')) {
        return new Response(JSON.stringify({ enabled: true }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (url.includes('/api/public/guest-mandates/enroll')) {
        return new Response(JSON.stringify({ mandateId: 88, status: 'PendingAuth' }), { status: 201, headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } });
    });

    render(
      <MemoryRouter initialEntries={['/booking/101?t=conf-tok-101']}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();
    await settle();
    await settle();

    const optInCheckbox = screen.getByTestId('payment-plan-mandate-optin-checkbox') as HTMLInputElement;
    expect(optInCheckbox).toBeInTheDocument();
    expect(optInCheckbox.checked).toBe(false);
    fireEvent.click(optInCheckbox);
    await settle();

    const enrollReq = fetchCalls.find((c) => c.url.includes('/api/public/guest-mandates/enroll') && c.method === 'POST');
    expect(enrollReq).toBeDefined();
    const parsed = JSON.parse(enrollReq?.body ?? '{}');
    expect(parsed.bookingId).toBe(101);
    expect(parsed.bookingToken).toBe('conf-tok-101');
  });
});
