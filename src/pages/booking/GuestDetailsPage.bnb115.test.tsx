import { settle } from '@/test/settle';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import axios from 'axios';
import { BookingProvider } from '@/contexts/BookingContext';
import GuestDetailsPage from './GuestDetailsPage';

window.HTMLElement.prototype.scrollIntoView = vi.fn();

vi.mock('@/tenant/tenantContext', async (importOriginal) => ({ ...(await importOriginal<typeof import("@/tenant/tenantContext")>()),
  getTenantContext: () => ({
    slug: 'misty-hills',
    name: 'Misty Hills B&B',
    onlinePaymentsEnabled: true,
    paymentProvider: 'RAZORPAY',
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

const CHECKOUT_HOLD_KEY = 'atlas_guest_checkout_hold';

function seedHold(finalAmount = 5000) {
  window.sessionStorage.setItem(
    CHECKOUT_HOLD_KEY,
    JSON.stringify({
      holdId: 91,
      holdToken: 'hold-tok-91',
      holdExpiresAt: new Date(Date.now() + 8 * 60 * 1000).toISOString(),
      holdListingId: 12,
      holdPropertySlug: 'misty-hills',
      holdUnitSlug: '12',
      holdTenantSlug: 'misty-hills',
      holdListingName: 'Cedar Room',
      holdPriceBreakdown: {
        baseAmount: finalAmount,
        gstAmount: 0,
        convenienceFeeAmount: 0,
        finalAmount,
        nights: 2,
      },
      checkIn: '2026-12-20',
      checkOut: '2026-12-22',
      guests: 2,
    }),
  );
}

describe('BNB-115: GuestDetailsPage gift-certificate preview, partial & 100% checkout redemption', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    seedHold(5000);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('previews partial gift certificate, updates displayed Net Payable, and forwards giftCertificateCode on Razorpay order', async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/public/gift-certificates/preview')) {
        return new Response(
          JSON.stringify({
            valid: true,
            code: 'GIFT-PART2000',
            remainingBalanceInr: 2000,
            applicableAmountInr: 2000,
            remainingToPayInr: 3000,
            expiresOn: '2027-12-31',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    const postSpy = vi.spyOn(axios, 'post').mockResolvedValueOnce({
      data: {
        keyId: 'rzp_test_key',
        orderId: 'order_part_1',
        amount: 3000,
        bookingId: 91,
        bookingToken: 'hold-tok-91',
      },
    } as never);

    const openSpy = vi.fn();
    class MockRazorpay {
      open = openSpy;
      on = vi.fn();
    }
    (window as unknown as { Razorpay: unknown }).Razorpay = MockRazorpay;

    render(
      <MemoryRouter initialEntries={['/book/misty-hills/12/details']}>
        <BookingProvider>
          <Routes>
            <Route path="/book/:propertySlug/:unitSlug/details" element={<GuestDetailsPage />} />
          </Routes>
        </BookingProvider>
      </MemoryRouter>,
    );

    const trigger = (await settle(), screen.getByTestId('gd-gift-cert-trigger'));
    fireEvent.click(trigger);

    fireEvent.change(screen.getByTestId('guest-booking-gift-cert'), { target: { value: 'GIFT-PART2000' } });
    fireEvent.click(screen.getByTestId('guest-booking-gift-cert-apply'));

    await settle();
      expect(screen.getByTestId('gift-cert-credit-row')).toHaveTextContent('GIFT-PART2000');
      expect(screen.getByTestId('checkout-total-amount')).toHaveTextContent('3,000');
    ;

    // Fill guest details & accept consent
    fireEvent.change(document.getElementById('gd-name')!, { target: { value: 'Ananya Rao' } });
    fireEvent.change(document.getElementById('gd-email')!, { target: { value: 'ananya@example.com' } });
    fireEvent.change(document.getElementById('gd-phone')!, { target: { value: '9876543210' } });
    const consentCheckbox = screen.getByTestId('guest-booking-consent');
    fireEvent.click(consentCheckbox);

    fireEvent.click(screen.getByTestId('guest-booking-submit'));

    await settle();
      expect(postSpy).toHaveBeenCalledWith(
        expect.stringContaining('/api/Razorpay/order'),
        expect.objectContaining({ giftCertificateCode: 'GIFT-PART2000' }),
        expect.anything(),
      );
      expect(openSpy).toHaveBeenCalledTimes(1);
    ;
    // Regression: partial gift cert reduced server total (3000) matches netPayableAfterGiftCert (3000) -> NO bogus "Total updated" gate!
    expect(screen.queryByTestId('guest-checkout-total-updated')).toBeNull();
  });

  it('switches CTA to Confirm with Gift Certificate on 100% coverage and completes booking without opening Razorpay', async () => {
    const completeCalls: Array<{ url: string; body: unknown }> = [];
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/public/gift-certificates/preview')) {
        return new Response(
          JSON.stringify({
            valid: true,
            code: 'GIFT-FULL5000',
            remainingBalanceInr: 6000,
            applicableAmountInr: 5000,
            remainingToPayInr: 0,
            expiresOn: '2027-12-31',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/public/gift-certificates/complete-booking')) {
        completeCalls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
        return new Response(
          JSON.stringify({
            bookingId: 91,
            bookingToken: 'hold-tok-91',
            bookingReference: 'ATL-91',
            appliedAmount: 5000,
            remainingBalance: 1000,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    const razorpayCtor = vi.fn();
    (window as unknown as { Razorpay: unknown }).Razorpay = razorpayCtor;

    render(
      <MemoryRouter initialEntries={['/book/misty-hills/12/details']}>
        <BookingProvider>
          <Routes>
            <Route path="/book/:propertySlug/:unitSlug/details" element={<GuestDetailsPage />} />
            <Route path="/booking/:bookingId" element={<div data-testid="booking-confirmed-screen">Confirmed</div>} />
          </Routes>
        </BookingProvider>
      </MemoryRouter>,
    );

    fireEvent.click((await settle(), screen.getByTestId('gd-gift-cert-trigger')));
    fireEvent.change(screen.getByTestId('guest-booking-gift-cert'), { target: { value: 'GIFT-FULL5000' } });
    fireEvent.click(screen.getByTestId('guest-booking-gift-cert-apply'));

    await settle();
      expect(screen.getByTestId('guest-booking-submit')).toHaveTextContent(/Confirm with Gift Certificate/i);
    ;

    fireEvent.change(document.getElementById('gd-name')!, { target: { value: 'Ananya Rao' } });
    fireEvent.change(document.getElementById('gd-email')!, { target: { value: 'ananya@example.com' } });
    fireEvent.change(document.getElementById('gd-phone')!, { target: { value: '9876543210' } });
    fireEvent.click(screen.getByTestId('guest-booking-consent'));
    fireEvent.click(screen.getByTestId('guest-booking-submit'));

    await settle();
      expect(completeCalls.length).toBe(1);
      expect(screen.getByTestId('booking-confirmed-screen')).toBeInTheDocument();
    ;
    expect(razorpayCtor).not.toHaveBeenCalled();
  });

  it('does NOT route DepositNow to zero-balance /complete-booking when gift cert covers only the deposit and not the full stay', async () => {
    window.sessionStorage.setItem(
      CHECKOUT_HOLD_KEY,
      JSON.stringify({
        holdId: 92,
        holdToken: 'hold-tok-92',
        holdExpiresAt: new Date(Date.now() + 8 * 60 * 1000).toISOString(),
        holdListingId: 12,
        holdPropertySlug: 'misty-hills',
        holdUnitSlug: '12',
        holdTenantSlug: 'misty-hills',
        holdListingName: 'Cedar Room',
        holdPriceBreakdown: {
          baseAmount: 5000,
          gstAmount: 0,
          convenienceFeeAmount: 0,
          finalAmount: 5000,
          nights: 2,
          paymentPlans: {
            rnplEligible: true,
            reserveDepositPercent: 30,
            depositAmountNow: 1500,
            remainingBalanceAmount: 3500,
            balanceDueAtUtc: '2026-12-18T12:00:00Z',
            allowZeroDepositReserve: false,
            monthlyEligible: false,
            monthlyInstalments: [],
          },
        },
        checkIn: '2026-12-20',
        checkOut: '2026-12-22',
        guests: 2,
      }),
    );

    const completeCalls: string[] = [];
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/public/gift-certificates/preview')) {
        return new Response(
          JSON.stringify({
            valid: true,
            code: 'GIFT-DEP1500',
            remainingBalanceInr: 1500,
            applicableAmountInr: 1500,
            remainingToPayInr: 3500,
            expiresOn: '2027-12-31',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/public/gift-certificates/complete-booking')) {
        completeCalls.push(url);
        return new Response(JSON.stringify({ error: 'gift_certificate_insufficient_balance' }), { status: 409 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    render(
      <MemoryRouter initialEntries={['/book/misty-hills/12/details']}>
        <BookingProvider>
          <Routes>
            <Route path="/book/:propertySlug/:unitSlug/details" element={<GuestDetailsPage />} />
          </Routes>
        </BookingProvider>
      </MemoryRouter>,
    );

    // Choose DepositNow (₹1,500 due now out of ₹5,000 full stay)
    const depositRadio = (await settle(), screen.getByTestId('payment-plan-option-DepositNow'));
    fireEvent.click(depositRadio);

    // Apply ₹1,500 gift cert — covers deposit now, NOT the ₹5,000 full stay!
    fireEvent.click(screen.getByTestId('gd-gift-cert-trigger'));
    fireEvent.change(screen.getByTestId('guest-booking-gift-cert'), { target: { value: 'GIFT-DEP1500' } });
    fireEvent.click(screen.getByTestId('guest-booking-gift-cert-apply'));

    await settle();
      expect(screen.getByTestId('gift-cert-credit-row')).toHaveTextContent('GIFT-DEP1500');
    ;

    // CTA must NOT become "Confirm with Gift Certificate" because full stay still has ₹3,500 remaining!
    expect(screen.getByTestId('guest-booking-submit')).not.toHaveTextContent(/Confirm with Gift Certificate/i);
    expect(completeCalls.length).toBe(0);
  });
});
