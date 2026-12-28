/**
 * BNB-048: the API refuses to take a new direct booking from this guest (403 GUEST_BOOKING_NOT_PERMITTED). The page shows the
 * API's own neutral sentence, on the single-room and the multi-room checkout, never "couldn't reach our servers", and opens no
 * payment window.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import axios, { AxiosError } from 'axios';
import { useEffect } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingProvider, useBooking } from '@/contexts/BookingContext';
import { istInstantFromCalendarDate } from '@/utils/date';
import GuestDetailsPage from './GuestDetailsPage';
import { settle } from '../../test/settle';

window.HTMLElement.prototype.scrollIntoView = vi.fn();

const SENTENCE = "We can't complete this booking online. Please contact the property directly. No payment was taken.";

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
    hostWhatsAppDigits: null,
    hostPhoneDigits: null,
    bookingMode: 'ONLINE',
    onlinePaymentsAvailable: true,
  })),
}));

function seedDraft() {
  window.sessionStorage.setItem(
    'atlas_guest_checkout_hold',
    JSON.stringify({
      savedAt: Date.now(),
      holdListingId: 637,
      holdPropertySlug: 'grove-co',
      holdUnitSlug: 'penthouse',
      holdTenantSlug: 'grove-and-co',
      holdListingName: 'Penthouse',
      holdPriceBreakdown: { baseAmount: 4350, discountAmount: 0, convenienceFeeAmount: 129, finalAmount: 4479, nights: 1, currency: 'INR' },
      checkIn: istInstantFromCalendarDate(new Date(2026, 11, 20)).toISOString(),
      checkOut: istInstantFromCalendarDate(new Date(2026, 11, 21)).toISOString(),
      guests: 2,
    }),
  );
}

/** The multi-room cart lives only in the booking context (it is never saved to storage). */
function Cart({ cart }: { cart: Record<string, unknown> | null }) {
  const { updateBooking } = useBooking();
  useEffect(() => {
    if (cart) updateBooking(cart);
  }, [cart, updateBooking]);
  return null;
}

async function payAsGuest(cart: Record<string, unknown> | null = null) {
  render(
    <MemoryRouter initialEntries={['/book/grove-co/penthouse/details?tenant=grove-and-co']}>
      <BookingProvider>
        <Cart cart={cart} />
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

const hold = () => ({ data: { holdId: 7001, holdExpiresAt: new Date(Date.now() + 600_000).toISOString(), prepToken: 'p' } });

describe('GuestDetailsPage - BNB-048: the host will not take this booking online', () => {
  const opened = vi.fn();

  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    opened.mockClear();
    window.Razorpay = class {
      on() {}
      open() { opened(); }
      close() {}
    } as unknown as typeof window.Razorpay;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    delete (window as { Razorpay?: unknown }).Razorpay;
  });

  it('single room: shows the API sentence as it is, and no payment window opens', async () => {
    seedDraft();
    vi.spyOn(axios, 'post').mockImplementation((async (_url: string, body: unknown) => {
      if (!(body as { guestInfo?: unknown }).guestInfo) return hold();
      throw new AxiosError('forbidden', 'ERR_BAD_REQUEST', undefined, undefined, {
        status: 403,
        statusText: 'Forbidden',
        data: { code: 'GUEST_BOOKING_NOT_PERMITTED', message: SENTENCE },
        headers: {},
        config: {} as never,
      });
    }) as never);

    await payAsGuest();

    expect(screen.getAllByText(SENTENCE).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/Couldn't|reach our servers|just booked|Something went wrong/i);
    expect(opened).not.toHaveBeenCalled();
  });

  it('multi-room: shows the API sentence, never "couldn\'t reach our servers"', async () => {
    seedDraft();
    vi.spyOn(axios, 'post').mockImplementation((async () => hold()) as never);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((async (input: RequestInfo | URL) => {
      if (String(input).includes('/api/Razorpay/multi-room-order')) {
        return new Response(JSON.stringify({ code: 'GUEST_BOOKING_NOT_PERMITTED', message: SENTENCE }), { status: 403 });
      }
      // Anything else fails like the suite's default fetch. (Calling the "real" fetch here is this very spy and recursed without end.)
      throw new TypeError('Failed to fetch');
    }) as typeof fetch);

    await payAsGuest({
      holdGroupReference: 'MR-1',
      holdMultiRoomSelections: [
        { listingId: 637, guests: 1, listingName: 'Penthouse' },
        { listingId: 638, guests: 1, listingName: 'Studio' },
      ],
    });

    expect(fetchSpy.mock.calls.some((c) => String(c[0]).includes('multi-room-order'))).toBe(true);
    expect(screen.getAllByText(SENTENCE).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/Couldn't reach our servers|Something went wrong/i);
    expect(opened).not.toHaveBeenCalled();
  });
});
