/**
 * PAY-099: When POST /api/Razorpay/order responds HTTP 428 PHONE_VERIFICATION_REQUIRED,
 * GuestDetailsPage requests an OTP via /api/Razorpay/checkout/phone-otp/send, verifies the code via
 * /api/Razorpay/checkout/phone-otp/verify, and forwards phoneVerificationToken on the retry order.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import axios from 'axios';
import { MemoryRouter } from 'react-router-dom';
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

vi.mock('@/tenant/displayBrand', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getGuestDataProcessingEntityName: () => 'Grove & Co',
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

function seedHighValueDraft() {
  window.sessionStorage.setItem(
    CHECKOUT_HOLD_KEY,
    JSON.stringify({
      savedAt: Date.now(),
      holdListingId: 637,
      holdPropertySlug: 'grove-co',
      holdUnitSlug: 'penthouse',
      holdTenantSlug: 'grove-and-co',
      holdListingName: 'Penthouse Suite',
      holdPriceBreakdown: { baseAmount: 60000, discountAmount: 0, convenienceFeeAmount: 0, finalAmount: 60000, nights: 3, currency: 'INR' },
      checkIn: istInstantFromCalendarDate(new Date(2026, 9, 20)).toISOString(),
      checkOut: istInstantFromCalendarDate(new Date(2026, 9, 23)).toISOString(),
      guests: 2,
    }),
  );
}

describe('GuestDetailsPage — PAY-099 phone OTP step-up on HTTP 428', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    seedHighValueDraft();
    class MockRazorpay {
      on() {}
      open() {}
      close() {}
    }
    window.Razorpay = MockRazorpay as unknown as typeof window.Razorpay;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('opens phone OTP panel on 428 PHONE_VERIFICATION_REQUIRED, verifies OTP, and sends phoneVerificationToken on retry', async () => {
    const orderBodies: Record<string, unknown>[] = [];
    const postSpy = vi.spyOn(axios, 'post').mockImplementation((async (url: string, body: unknown) => {
      const payload = (body ?? {}) as Record<string, unknown>;
      if (url.includes('/api/Razorpay/checkout/phone-otp/send')) {
        return { data: { sent: true, maskedPhone: '+91******3210', expiresInSeconds: 300, devOtpHint: '482910' } };
      }
      if (url.includes('/api/Razorpay/checkout/phone-otp/verify')) {
        return { data: { verified: true, verificationToken: 'ok-1', expiresInSeconds: 900 } };
      }
      if (url.includes('/api/Razorpay/order') && !payload.guestInfo) {
        return {
          data: {
            holdId: 9101,
            holdExpiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
            prepToken: 'prep-9101',
            finalAmount: 60000,
          },
        };
      }
      if (url.includes('/api/Razorpay/order') && payload.guestInfo) {
        orderBodies.push(payload);
        if (!payload.phoneVerificationToken) {
          const err = new Error('Precondition Required') as Error & { response?: unknown };
          err.response = {
            status: 428,
            data: { code: 'PHONE_VERIFICATION_REQUIRED', message: 'Please verify your phone number via OTP.', phone: '+919876543210' },
          };
          throw err;
        }
        return { data: { keyId: 'k1', orderId: 'order_ok_99', bookingId: 9101, bookingToken: 'tok-99', amount: 60000 } };
      }
      return { data: {} };
    }) as never);

    render(
      <MemoryRouter initialEntries={['/book/grove-co/penthouse/details?tenant=grove-and-co']}>
        <BookingProvider>
          <GuestDetailsPage />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    fireEvent.change(screen.getByTestId('guest-booking-name'), { target: { value: 'Rohan Sharma' } });
    fireEvent.change(screen.getByTestId('guest-booking-email'), { target: { value: 'rohan@example.com' } });
    fireEvent.change(screen.getByTestId('guest-booking-phone'), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByTestId('guest-booking-consent'));

    await act(async () => {
      fireEvent.click(screen.getByTestId('guest-booking-submit'));
    });
    await settle();

    // OTP panel opens and displays dev hint / masked phone
    expect((await settle(), screen.getByTestId('checkout-phone-otp-panel'))).toBeInTheDocument();
    await settle();
      expect(postSpy).toHaveBeenCalledWith(
        expect.stringContaining('/api/Razorpay/checkout/phone-otp/send'),
        expect.objectContaining({ phone: '+919876543210' }),
        expect.any(Object),
      );
    ;

    fireEvent.change(screen.getByTestId('checkout-phone-otp-input'), { target: { value: '482910' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('checkout-phone-otp-verify-btn'));
    });
    await settle();

    expect((await settle(), screen.getByTestId('checkout-phone-verified-banner'))).toBeInTheDocument();

    // Re-tap Pay -> order now carries phoneVerificationToken
    await act(async () => {
      fireEvent.click(screen.getByTestId('guest-booking-submit'));
    });
    await settle();

    expect(orderBodies.length).toBe(2);
    expect(orderBodies[0].phoneVerificationToken).toBeUndefined();
    expect(orderBodies[1].phoneVerificationToken).toBe('ok-1');
  });
});
