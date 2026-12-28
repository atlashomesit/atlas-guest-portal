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
vi.mock('@/tenant/tenantContext', async (importOriginal) => ({ ...(await importOriginal<typeof import("@/tenant/tenantContext")>()),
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

  it('the dates went to another guest: the ruled sentence stays', async () => {
    await oneRoomRefused(409, { code: 'AVAILABILITY_CONFLICT', message: 'Those dates were just taken. Please choose different dates.' });
    expect(pageText()).toMatch(/someone else got there first.*No payment was taken\./);
  });

  // Founder ruling 2026-10-19: for ONE room every coded 409 that dev answered with the "someone else got there first" sentence still does.
  it.each([
    ['AVAILABILITY_CONFLICT', 'Those dates were just taken. Please choose different dates.'],
    ['RATE_PLAN_SELLING_LIMIT_REACHED', 'This rate has sold out for those dates.'],
    ['BUNK_PREFERENCE_UNAVAILABLE', 'No lower bunk is free in the dorm for these dates.'],
    ['ROOM_UNAVAILABLE', 'Penthouse is no longer available for 20 Dec – 21 Dec.'],
    ['PAYMENT_ALREADY_INITIATED', 'Payment is already in progress for this booking. Please check your confirmation or refresh.'],
  ])('one room, %s: the founder-ruled sentence, word for word', async (code, message) => {
    await oneRoomRefused(409, { code, message });
    expect(pageText()).toContain(
      'Sorry, these dates were just booked. We couldn\'t hold Sun, 20 Dec, 2026 – Mon, 21 Dec, 2026 — someone else got there first. Pick different dates to continue. No payment was taken.',
    );
    expect(pageText()).not.toContain(message);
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

  // Multi-room checkout now reaches the same status branches as one room. Each was read and judged:
  const LIVE_HOLD = { holdId: 7001, holdToken: 'tok-1', holdExpiresAt: new Date(Date.now() + 600_000).toISOString() };
  const orderBodies: Array<Record<string, unknown>> = [];
  async function twoRoomsRefusedWithHold(status: number, data: unknown) {
    orderBodies.length = 0;
    vi.spyOn(axios, 'post').mockImplementation((async (url: string) => {
      if (url.includes('phone-otp/send')) return { data: { sent: true, maskedPhone: '+91******3210' } };
      return hold();
    }) as never);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (!String(input).includes('/api/Razorpay/multi-room-order')) throw new TypeError('Failed to fetch');
        orderBodies.push(JSON.parse(String(init?.body ?? '{}')));
        return new Response(JSON.stringify(data), { status });
      }),
    );
    const saved = JSON.parse(window.sessionStorage.getItem('atlas_guest_checkout_hold') ?? '{}');
    window.sessionStorage.setItem('atlas_guest_checkout_hold', JSON.stringify({ ...saved, ...LIVE_HOLD, holdGroupReference: 'MR-1' }));
    await openCheckout({ ...TWO_ROOMS, ...LIVE_HOLD });
    await pay();
  }

  it('two rooms, the host has no payments set up: online payment is switched off and the fallback shows', async () => {
    await twoRoomsRefusedWithHold(503, { code: 'PAYMENT_PROVIDER_NOT_CONFIGURED_TENANT', message: 'Online payment is not set up for this property.' });
    expect(screen.getByTestId('guest-booking-offline-notice')).toBeInTheDocument();
    expect(opened).not.toHaveBeenCalled();
  });

  it('two rooms, the 10 minutes ended: the lapsed hold is dropped, so Pay again asks afresh and no payment was taken', async () => {
    await twoRoomsRefusedWithHold(409, { code: 'CHECKOUT_HOLD_EXPIRED', message: 'Your hold has expired.' });
    expect(pageText()).toContain('Your 10 minutes ended');
    expect(orderBodies[0]).toMatchObject({ holdToken: 'tok-1', holdGroupReference: 'MR-1' });
    await act(async () => {
      fireEvent.click(screen.getByTestId('guest-booking-submit'));
    });
    await settle();
    expect(orderBodies).toHaveLength(2);
    expect(orderBodies[1].holdToken).toBeUndefined();
    expect(orderBodies[1].holdGroupReference).toBeUndefined();
  });

  it('two rooms, a room or bed taken: says which, and does not tell the guest to "pick any room" (that is a one-room step)', async () => {
    await twoRoomsRefusedWithHold(409, { code: 'UNIT_UNAVAILABLE', message: 'Room 4 in Penthouse is no longer available for 20 Dec – 21 Dec.' });
    expect(pageText()).toContain('Room 4 in Penthouse is no longer available for 20 Dec – 21 Dec.');
    expect(pageText()).toContain('No payment was taken.');
    expect(pageText()).not.toContain('we will pick a room for you');
  });

  it('two rooms, a payment step needing a phone code: the code panel opens instead of a dead end', async () => {
    await twoRoomsRefusedWithHold(428, { code: 'PHONE_VERIFICATION_REQUIRED', phone: '+919876543210' });
    expect(screen.getByTestId('checkout-phone-otp-panel')).toBeInTheDocument();
  });

  it('two rooms, house rules not accepted: asks for them', async () => {
    await twoRoomsRefusedWithHold(422, { code: 'HOUSE_RULES_NOT_ACCEPTED', message: 'Please accept the house rules to continue.' });
    expect(pageText()).toContain('Please accept the house rules to continue. No payment was taken.');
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
