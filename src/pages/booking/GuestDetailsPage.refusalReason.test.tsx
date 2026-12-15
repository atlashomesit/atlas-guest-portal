/**
 * The guest taps Pay and the server refuses: the page says why, wherever the server put the reason (`error` on many answers, `message` on
 * others). A code, a status number or a raw page never reaches the guest, and "someone else got there first" is said only when that is true.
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
  getTenantContext: () => ({ slug: 'grove-and-co', name: 'Grove & Co', paymentProvider: 'RAZORPAY', bookingMode: 'ONLINE' }),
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

const TWO_ROOMS = {
  holdGroupReference: 'MR-1',
  holdMultiRoomSelections: [
    { listingId: 637, guests: 1, listingName: 'Penthouse' },
    { listingId: 638, guests: 1, listingName: 'Studio' },
  ],
};

/** The multi-room cart lives only in the booking context (it is never saved to storage). */
function Cart({ cart }: { cart: Record<string, unknown> | null }) {
  const { updateBooking } = useBooking();
  useEffect(() => {
    if (cart) updateBooking(cart);
  }, [cart, updateBooking]);
  return null;
}

async function openCheckout(cart: Record<string, unknown> | null = null) {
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
}

async function pay() {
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

const refusal = (status: number, data: unknown) =>
  new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_REQUEST', undefined, undefined, {
    status,
    statusText: '',
    data,
    headers: {},
    config: {} as never,
  });

const hold = () => ({ data: { holdId: 7001, holdExpiresAt: new Date(Date.now() + 600_000).toISOString(), prepToken: 'p' } });

const pageText = () => document.body.textContent ?? '';

describe('GuestDetailsPage: the server refuses at Pay', () => {
  const opened = vi.fn();
  let refuse: (url: string) => Response | null;

  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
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
    opened.mockClear();
    window.Razorpay = class {
      on() {}
      open() {
        opened();
      }
      close() {}
    } as unknown as typeof window.Razorpay;
    refuse = () => null;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const answer = refuse(String(input));
        if (!answer) throw new TypeError('Failed to fetch');
        return answer;
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete (window as { Razorpay?: unknown }).Razorpay;
  });

  /** One room: the dates are held, then the order is refused. */
  async function oneRoomRefused(status: number, data: unknown) {
    vi.spyOn(axios, 'post').mockImplementation((async (_url: string, body: unknown) => {
      if (!(body as { guestInfo?: unknown }).guestInfo) return hold();
      throw refusal(status, data);
    }) as never);
    await openCheckout();
    await pay();
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
    expect(opened).not.toHaveBeenCalled();
    expect(pageText()).not.toMatch(/Validation error|Server error|status code|couldn't reach our servers/i);
  }

  async function twoRoomsRefused(status: number, data: unknown) {
    vi.spyOn(axios, 'post').mockImplementation((async () => hold()) as never);
    refuse = (url) => (url.includes('/api/Razorpay/multi-room-order') ? new Response(JSON.stringify(data), { status }) : null);
    await openCheckout(TWO_ROOMS);
    await pay();
    expect(opened).not.toHaveBeenCalled();
    expect(pageText()).not.toMatch(/Couldn't reach our servers|Validation error|Server error/i);
  }

  it('shows the reason sent only under error', async () => {
    await oneRoomRefused(400, { error: 'Requested guest count (5) exceeds listing capacity (4).' });
    expect(pageText()).toContain('Requested guest count (5) exceeds listing capacity (4).');
  });

  it.each([
    ['a bare code', 400, { error: 'PAYMENT_VALIDATION_ERROR' }],
    ['raw internal text', 500, { code: 'INTERNAL_ERROR', message: 'Object reference not set to an instance of an object.', details: 'Null tenant' }],
    ['a raw page', 502, '<html><body>502 Bad Gateway</body></html>'],
  ])('%s: says what to do instead', async (_what, status, data) => {
    await oneRoomRefused(status, data);
    expect(pageText()).toMatch(/Please (check your details and try again|try again in a few moments)\./);
    expect(pageText()).not.toMatch(/PAYMENT_VALIDATION_ERROR|INTERNAL_ERROR|Object reference|tenant|Bad Gateway|<html/);
  });

  it('too many tries: passes on what the server asks', async () => {
    await oneRoomRefused(429, 'Too many requests. Please try again later.');
    expect(pageText()).toContain('Please try again later.');
  });

  it('a dorm closed to this choice: the sentence without the code glued to it', async () => {
    await oneRoomRefused(409, { code: 'FLEXIBLE_DORM_GENDER_LOCKED', message: 'FLEXIBLE_DORM_GENDER_LOCKED: This dorm is set to women only on 20 Dec.' });
    expect(pageText()).toContain('This dorm is set to women only on 20 Dec.');
    expect(pageText()).not.toContain('FLEXIBLE_DORM_GENDER_LOCKED');
  });

  it('the guest\'s own payment is already running: never says someone else took the dates, nor that no payment was taken', async () => {
    const running = 'Payment is already in progress for this booking. Please check your confirmation or refresh.';
    await oneRoomRefused(409, { code: 'PAYMENT_ALREADY_INITIATED', message: running, details: 'Duplicate Razorpay order detected.' });
    expect(pageText()).toContain(running);
    expect(pageText()).not.toMatch(/just booked|got there first|No payment was taken|Duplicate Razorpay/i);
  });

  it('the dates went to another guest: the ruled sentence stays', async () => {
    await oneRoomRefused(409, { code: 'AVAILABILITY_CONFLICT', message: 'Those dates were just taken. Please choose different dates.' });
    expect(pageText()).toMatch(/someone else got there first.*No payment was taken\./);
  });

  it('two rooms, one of them gone: names the room', async () => {
    await twoRoomsRefused(409, {
      code: 'ROOM_UNAVAILABLE',
      listingId: 637,
      roomName: 'Penthouse',
      message: 'Penthouse is no longer available for 20 Dec – 21 Dec. Those dates are no longer available.',
    });
    expect(pageText()).toContain('Penthouse is no longer available for 20 Dec – 21 Dec.');
    expect(pageText()).toContain('No payment was taken.');
    expect(pageText()).not.toContain('ROOM_UNAVAILABLE');
  });

  it('two rooms: the sentence without the code glued to it', async () => {
    await twoRoomsRefused(400, { code: 'MAX_ROOMS_EXCEEDED', message: 'MAX_ROOMS_EXCEEDED: At most 4 rooms can be booked together.' });
    expect(pageText()).toContain('At most 4 rooms can be booked together.');
    expect(pageText()).not.toContain('MAX_ROOMS_EXCEEDED');
  });

  it('a gift certificate: the reason, and never the code', async () => {
    const apply = async (code: string) => {
      fireEvent.change(screen.getByTestId('guest-booking-gift-cert'), { target: { value: code } });
      fireEvent.click(screen.getByTestId('guest-booking-gift-cert-apply'));
      await settle();
    };
    await openCheckout();
    fireEvent.click(screen.getByTestId('gd-gift-cert-trigger'));

    refuse = (url) =>
      url.includes('/gift-certificates/preview')
        ? new Response(JSON.stringify({ error: 'This gift certificate expired on 1 Dec 2026.' }), { status: 400 })
        : null;
    await apply('GIFT-OLD');
    expect(pageText()).toContain('This gift certificate expired on 1 Dec 2026.');

    refuse = (url) =>
      url.includes('/gift-certificates/preview') ? new Response(JSON.stringify({ message: 'gift_certificate_expired' }), { status: 400 }) : null;
    await apply('GIFT-OLDER');
    expect(pageText()).not.toContain('gift_certificate_expired');
    expect(pageText()).toContain('Gift certificate could not be applied.');
  });

  it('the phone code: the reason sent only under error', async () => {
    const reason = 'That code has expired. Ask for a new one.';
    vi.spyOn(axios, 'post').mockImplementation((async (url: string, body: unknown) => {
      if (url.includes('phone-otp/send')) return { data: { sent: true, maskedPhone: '+91******3210' } };
      if (url.includes('phone-otp/verify')) throw refusal(400, { error: reason });
      if (!(body as { guestInfo?: unknown }).guestInfo) return hold();
      throw refusal(428, { code: 'PHONE_VERIFICATION_REQUIRED', phone: '+919876543210' });
    }) as never);
    await openCheckout();
    await pay();
    fireEvent.change(screen.getByTestId('checkout-phone-otp-input'), { target: { value: '482910' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('checkout-phone-otp-verify-btn'));
    });
    await settle();
    expect(screen.getByTestId('checkout-phone-otp-panel')).toHaveTextContent(reason);
  });
});
