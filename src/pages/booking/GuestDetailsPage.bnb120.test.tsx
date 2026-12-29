import { settle } from '@/test/settle';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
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

function seedDraft() {
  window.sessionStorage.setItem(
    CHECKOUT_HOLD_KEY,
    JSON.stringify({
      holdListingId: 77,
      holdPropertySlug: 'misty-hills',
      holdUnitSlug: '77',
      holdTenantSlug: 'misty-hills',
      holdListingName: 'Cedar Room',
      holdPriceBreakdown: {
        baseAmount: 4000,
        gstAmount: 0,
        convenienceFeeAmount: 0,
        finalAmount: 4000,
        nights: 2,
      },
      checkIn: '2026-12-20',
      checkOut: '2026-12-22',
      guests: 2,
    }),
  );
}

describe('BNB-120: GuestDetailsPage booking-intent capture & recovery prefill', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    seedDraft();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sends deduplicated keepalive POST /api/booking-intents on valid email blur and abandon departure', async () => {
    const intentCalls: Array<{ url: string; init?: RequestInit }> = [];
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/booking-intents')) {
        intentCalls.push({ url, init });
        return new Response(JSON.stringify({ id: 501 }), { status: 201 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/book/misty-hills/77/details']}>
        <BookingProvider>
          <Routes>
            <Route path="/book/:propertySlug/:unitSlug/details" element={<GuestDetailsPage />} />
          </Routes>
        </BookingProvider>
      </MemoryRouter>,
    );

    const emailInput = (await settle(), (() => {
      const el = document.getElementById('gd-email');
      expect(el).toBeTruthy();
      return el as HTMLInputElement;
    })());
    const phoneInput = document.getElementById('gd-phone') as HTMLInputElement;

    fireEvent.change(emailInput, { target: { value: 'guest.abandon@example.com' } });
    fireEvent.change(phoneInput, { target: { value: '9876543210' } });
    vi.useFakeTimers();
    try {
      fireEvent.blur(emailInput);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(250);
      });
    } finally {
      vi.useRealTimers();
    }
    expect(intentCalls.length).toBe(1);

    const firstCall = intentCalls[0];
    expect(firstCall.init?.method).toBe('POST');
    expect(firstCall.init?.keepalive).toBe(true);
    const body = JSON.parse(String(firstCall.init?.body));
    expect(body).toEqual(
      expect.objectContaining({
        listingId: 77,
        guestEmail: 'guest.abandon@example.com',
      }),
    );

    // Leaving via pagehide / unmount with unchanged email+phone must be deduplicated (no duplicate spam)
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    unmount();
    expect(intentCalls.length).toBe(1);
  });

  it('prefills email, phone, and dates from GET /api/public/listings/{id}/booking-intents/{intentId}/prefill?token=...', async () => {
    const prefillCalls: string[] = [];
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/booking-intents/501/prefill')) {
        prefillCalls.push(url);
        return new Response(
          JSON.stringify({
            checkIn: '2026-12-24',
            checkOut: '2026-12-27',
            guestEmail: 'recovered@example.com',
            guestPhone: '+919876500111',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    render(
      <MemoryRouter initialEntries={['/book/misty-hills/77/details?intentId=501&token=secret-prefill-tok&checkIn=2026-12-24&checkOut=2026-12-27']}>
        <BookingProvider>
          <Routes>
            <Route path="/book/:propertySlug/:unitSlug/details" element={<GuestDetailsPage />} />
          </Routes>
        </BookingProvider>
      </MemoryRouter>,
    );

    await settle();
      expect(prefillCalls.length).toBe(1);
      expect(prefillCalls[0]).toContain('/booking-intents/501/prefill?token=secret-prefill-tok');
      expect((document.getElementById('gd-email') as HTMLInputElement)?.value).toBe('recovered@example.com');
      expect((document.getElementById('gd-phone') as HTMLInputElement)?.value).toBe('9876500111');
    ;
  });

  it('hydrates real CommunicationSender recovery links using ?prefill={id}&prefillToken={token}', async () => {
    const prefillCalls: string[] = [];
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/booking-intents/502/prefill')) {
        prefillCalls.push(url);
        return new Response(
          JSON.stringify({
            checkIn: '2026-12-25',
            checkOut: '2026-12-28',
            guestEmail: 'comm.recovered@example.com',
            guestPhone: '+919876500222',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    render(
      <MemoryRouter initialEntries={['/book/misty-hills/77/details?prefill=502&prefillToken=real-comm-tok&checkIn=2026-12-25&checkOut=2026-12-28']}>
        <BookingProvider>
          <Routes>
            <Route path="/book/:propertySlug/:unitSlug/details" element={<GuestDetailsPage />} />
          </Routes>
        </BookingProvider>
      </MemoryRouter>,
    );

    await settle();
      expect(prefillCalls.length).toBe(1);
      expect(prefillCalls[0]).toContain('/booking-intents/502/prefill?token=real-comm-tok');
      expect((document.getElementById('gd-email') as HTMLInputElement)?.value).toBe('comm.recovered@example.com');
      expect((document.getElementById('gd-phone') as HTMLInputElement)?.value).toBe('9876500222');
    ;
  });
});
