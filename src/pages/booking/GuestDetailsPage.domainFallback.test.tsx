/**
 * @vitest-environment jsdom
 * PAY-1168 + PAY-1171: When Razorpay blocks in-page Checkout for a merchant/domain mismatch
 * (`source: 'business'`, `reason: 'payment_risk_check_failed'`, website mismatch description),
 * GuestDetailsPage:
 *   1. Shows honest copy (never "Your bank or UPI app declined this attempt"),
 *   2. Requests a hosted Razorpay fallback link (`POST /api/Razorpay/hosted-fallback`),
 *   3. Renders `payment-failed-hosted-fallback` ("Continue on Secure Razorpay Page") ONLY for
 *      strictly validated `https://rzp.io` / `https://*.razorpay.com` URLs,
 *   4. Preserves the live hold countdown, `[Try again]`, and `[Message the host on WhatsApp]`,
 *   5. Suppresses departure `abandon-checkout` once the guest clicks the hosted Razorpay link.
 */
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import axios from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingProvider } from '@/contexts/BookingContext';
import { istInstantFromCalendarDate } from '@/utils/date';
import type { ListingCheckoutInfo } from '@/api/checkoutInfoClient';
import GuestDetailsPage from './GuestDetailsPage';
import { settle } from '../../test/settle';

window.HTMLElement.prototype.scrollIntoView = vi.fn();

const ctx = vi.hoisted(() => ({
  info: null as null | ListingCheckoutInfo,
  tenant: {
    slug: 'atlas',
    name: 'Atlas Homes',
    paymentProvider: 'RAZORPAY',
    bookingMode: 'ONLINE' as const,
    whatsappBookingPhone: '917032493290',
  },
}));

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
vi.mock('@/tenant/tenantContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/tenant/tenantContext')>()),
  getTenantContext: () => ctx.tenant,
}));
vi.mock('@/api/checkoutInfoClient', () => ({
  fetchListingCheckoutInfo: vi.fn(async () => ctx.info),
}));

const CHECKOUT_HOLD_KEY = 'atlas_guest_checkout_hold';

const rzp = {
  handlers: {} as Record<string, (r: unknown) => void>,
  opened: 0,
};

function seedDraft() {
  window.sessionStorage.setItem(
    CHECKOUT_HOLD_KEY,
    JSON.stringify({
      savedAt: Date.now(),
      holdListingId: 637,
      holdPropertySlug: 'grove-co',
      holdUnitSlug: 'penthouse',
      holdTenantSlug: 'grove-and-co',
      holdListingName: 'Penthouse',
      holdPriceBreakdown: {
        baseAmount: 4350,
        discountAmount: 0,
        convenienceFeeAmount: 129,
        finalAmount: 4479,
        nights: 1,
        currency: 'INR',
      },
      checkIn: istInstantFromCalendarDate(new Date(2026, 9, 20)).toISOString(),
      checkOut: istInstantFromCalendarDate(new Date(2026, 9, 21)).toISOString(),
      guests: 2,
    }),
  );
}

const FUTURE = () => new Date(Date.now() + 10 * 60_000).toISOString();

function mockOrderApi(post: ReturnType<typeof vi.spyOn>) {
  post.mockImplementation((async (_url: string, body: unknown) => {
    const b = body as { guestInfo?: unknown };
    if (!b.guestInfo) {
      return { data: { holdId: 7001, holdExpiresAt: FUTURE(), prepToken: 'prep-7001', finalAmount: 4479 } };
    }
    return { data: { keyId: 'rzp_test_x', orderId: 'order_domain_1', bookingId: 7001, bookingToken: 'tok-7001', amount: 4479 } };
  }) as never);
}

async function openCheckoutOnPage() {
  render(
    <MemoryRouter initialEntries={['/book/grove-co/penthouse/details?tenant=grove-and-co']}>
      <BookingProvider>
        <GuestDetailsPage />
      </BookingProvider>
    </MemoryRouter>,
  );
  await settle();
  await settle();
  fireEvent.change(screen.getByTestId('guest-booking-name'), { target: { value: 'Asha Rao' } });
  fireEvent.change(screen.getByTestId('guest-booking-email'), { target: { value: 'asha@example.com' } });
  fireEvent.change(screen.getByTestId('guest-booking-phone'), { target: { value: '9876543210' } });
  fireEvent.click(screen.getByTestId('guest-booking-consent'));
  await act(async () => {
    fireEvent.click(screen.getByTestId('guest-booking-submit'));
  });
  await settle();
  await settle();
}

const DOMAIN_MISMATCH_EVENT = {
  error: {
    code: 'BAD_REQUEST_ERROR',
    source: 'business',
    reason: 'payment_risk_check_failed',
    description: 'Payment blocked as website does not match registered website(s)',
    metadata: { order_id: 'order_domain_1' },
  },
};

describe('GuestDetailsPage — PAY-1168 domain-mismatch honest copy & hosted Razorpay fallback', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    ctx.info = {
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
    };
    rzp.handlers = {};
    rzp.opened = 0;
    class MockRazorpay {
      on(evt: string, h: (r: unknown) => void) {
        rzp.handlers[evt] = h;
      }
      open() {
        rzp.opened += 1;
      }
      close() {}
    }
    window.Razorpay = MockRazorpay as unknown as typeof window.Razorpay;
    fetchMock = vi.fn(async () => new Response(JSON.stringify({}), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    seedDraft();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.sessionStorage.clear();
    window.localStorage.clear();
    delete (window as { Razorpay?: unknown }).Razorpay;
  });

  it('shows honest copy, calls POST /api/Razorpay/hosted-fallback, renders safe rzp.io CTA, and keeps hold timer + WhatsApp', async () => {
    const post = vi.spyOn(axios, 'post');
    mockOrderApi(post);
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/Razorpay/hosted-fallback')) {
        return new Response(
          JSON.stringify({ paymentUrl: 'https://rzp.io/i/fallback123', paymentLinkId: 'plink_123' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    await openCheckoutOnPage();
    expect(rzp.opened).toBe(1);

    await act(async () => {
      rzp.handlers['payment.failed'](DOMAIN_MISMATCH_EVENT);
    });
    await settle();
    await settle();

    // Honest copy — NEVER blames the guest's bank or UPI app
    const panel = screen.getByTestId('payment-failed-panel');
    expect(panel).toHaveTextContent(/quick payment pop-up is temporarily unavailable/i);
    expect(panel).not.toHaveTextContent(/bank or UPI app declined/i);

    // Hosted fallback endpoint was called with booking, hold, and Razorpay refusal metadata
    const fallbackCall = fetchMock.mock.calls.find((c) => String(c[0]).includes('/api/Razorpay/hosted-fallback'));
    expect(fallbackCall).toBeDefined();
    expect(String(fallbackCall![0])).toContain('t=tok-7001');
    const fallbackBody = JSON.parse(String((fallbackCall![1] as RequestInit).body));
    expect(fallbackBody).toMatchObject({
      bookingId: 7001,
      bookingToken: 'tok-7001',
      holdToken: 'prep-7001',
      errorCode: 'BAD_REQUEST_ERROR',
      errorReason: 'payment_risk_check_failed',
      errorDescription: 'Payment blocked as website does not match registered website(s)',
    });

    // Safe rzp.io primary CTA is rendered alongside Try again, WhatsApp, and live hold countdown
    const cta = screen.getByTestId('payment-failed-hosted-fallback') as HTMLAnchorElement;
    expect(cta).toHaveTextContent('Continue on Secure Razorpay Page');
    expect(cta.href).toBe('https://rzp.io/i/fallback123');
    expect(cta).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByTestId('payment-failed-hold-line')).toHaveTextContent(/still held for/i);
    expect(screen.getByTestId('payment-failed-try-again')).toBeInTheDocument();
    expect(screen.getByTestId('payment-failed-whatsapp-host')).toBeInTheDocument();

    // Clicking the hosted fallback link prevents pagehide from abandoning the held booking
    fireEvent.click(cta);
    window.dispatchEvent(new Event('pagehide'));
    await settle();
    const abandonCalls = fetchMock.mock.calls.filter((c) => String(c[0]).includes('/abandon-checkout'));
    expect(abandonCalls).toHaveLength(0);
  });

  it('accepts pages.razorpay.com hosted fallback URLs', async () => {
    const post = vi.spyOn(axios, 'post');
    mockOrderApi(post);
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      if (String(input).includes('/api/Razorpay/hosted-fallback')) {
        return new Response(JSON.stringify({ paymentUrl: 'https://pages.razorpay.com/pl_safe999' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    await openCheckoutOnPage();
    await act(async () => {
      rzp.handlers['payment.failed'](DOMAIN_MISMATCH_EVENT);
    });
    await settle();
    await settle();

    const cta = screen.getByTestId('payment-failed-hosted-fallback') as HTMLAnchorElement;
    expect(cta.href).toBe('https://pages.razorpay.com/pl_safe999');
  });

  it('rejects non-rzp.io / non-razorpay.com fallback URLs (blocks open redirects) while keeping hold timer + WhatsApp', async () => {
    const post = vi.spyOn(axios, 'post');
    mockOrderApi(post);
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      if (String(input).includes('/api/Razorpay/hosted-fallback')) {
        return new Response(JSON.stringify({ paymentUrl: 'https://evil.example.com/steal' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    await openCheckoutOnPage();
    await act(async () => {
      rzp.handlers['payment.failed'](DOMAIN_MISMATCH_EVENT);
    });
    await settle();
    await settle();

    expect(screen.queryByTestId('payment-failed-hosted-fallback')).toBeNull();
    expect(screen.getByTestId('payment-failed-hold-line')).toHaveTextContent(/still held for/i);
    expect(screen.getByTestId('payment-failed-whatsapp-host')).toBeInTheDocument();
  });

  it('does NOT call /api/Razorpay/hosted-fallback on a regular bank/UPI decline', async () => {
    const post = vi.spyOn(axios, 'post');
    mockOrderApi(post);

    await openCheckoutOnPage();
    await act(async () => {
      rzp.handlers['payment.failed']({
        error: {
          code: 'BAD_REQUEST_ERROR',
          source: 'bank',
          reason: 'payment_failed',
          description: 'Card declined by bank',
        },
      });
    });
    await settle();
    await settle();

    expect(screen.getByTestId('payment-failed-panel')).toHaveTextContent(/Your bank or UPI app declined/i);
    expect(screen.queryByTestId('payment-failed-hosted-fallback')).toBeNull();
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes('/api/Razorpay/hosted-fallback'))).toBe(false);
  });
});
