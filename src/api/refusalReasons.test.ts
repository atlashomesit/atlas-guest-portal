/**
 * Every call a guest makes while booking, paying or signing in: when the server refuses, the guest reads the reason wherever the server put it,
 * and never a code, a status number or a raw page.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPayNowOrder } from '@/components/qrmenu/payNow';
import { guestErrorText } from '@/utils/serverReason';
import { api } from './client';
import { createCollectOrder, getCollect, reportCollectUpi, verifyCollect } from './collect';
import { validateAndStoreCustomCheckoutFields } from './customCheckoutFields';
import { _resetDedupedJsonFetchForTests } from './dedupedJsonFetch';
import { guestAuthClient } from './guestAuthClient';
import { updateSignedInGuestProfile } from './guestAuthProfileClient';
import { fetchListingById } from './listingClient';
import { createMultiRoomOrder } from './multiRoomClient';
import { createPayLinkOrder, getPayLink, removeSavedUpi, verifyPayLinkPayment } from './payLink';
import { initiateUpiDeeplink, reportUpiPaid } from './payment';
import { createPublicDepositOrder, verifyPublicDeposit } from './securityDepositClient';
import { submitYourBookingDirectPassOptIn, submitYourBookingMismatchClaim } from './yourBookingClient';

const paid = { razorpay_order_id: 'o', razorpay_payment_id: 'p', razorpay_signature: 's' };
const stay = { rooms: [{ listingId: 1, guests: 2 }], checkinDate: '2026-12-20', checkoutDate: '2026-12-21', currency: 'INR' };

/** What the guest would read after the call was refused. */
const thrown = async (call: () => Promise<unknown>): Promise<string> => {
  try {
    await call();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('the refused call did not fail');
};

const CALLS: Array<[string, () => Promise<string | undefined>]> = [
  ['pay link: open', () => thrown(() => getPayLink('t'))],
  ['pay link: start the payment', () => thrown(() => createPayLinkOrder('t'))],
  ['pay link: confirm the payment', () => thrown(() => verifyPayLinkPayment('t', paid))],
  ['pay link: forget the saved UPI ID', () => thrown(() => removeSavedUpi('t'))],
  ['payment page: open', () => thrown(() => getCollect('collect', 'k'))],
  ['payment page: start the payment', () => thrown(() => createCollectOrder('collect', 'k', {}))],
  ['payment page: confirm the payment', () => thrown(() => verifyCollect('collect', 'k', paid))],
  ['payment page: "I have paid"', () => thrown(() => reportCollectUpi('collect', 'k', 'r'))],
  ['checkout: UPI link', () => thrown(() => initiateUpiDeeplink({ bookingId: 1, bookingToken: 't', amountInr: 500 }))],
  ['checkout: "I have paid"', () => thrown(() => reportUpiPaid(1, 't'))],
  ['checkout: several rooms', () => thrown(() => createMultiRoomOrder(stay as Parameters<typeof createMultiRoomOrder>[0]))],
  ['checkout: the host\'s own questions', async () => {
    const result = await validateAndStoreCustomCheckoutFields('s', 'r', {});
    return result.ok ? undefined : result.error;
  }],
  ['deposit: start the hold', () => thrown(() => createPublicDepositOrder(1, 't'))],
  ['deposit: confirm the hold', () =>
    thrown(() => verifyPublicDeposit(1, 't', { depositHoldId: 1, razorpayOrderId: 'o', razorpayPaymentId: 'p', razorpaySignature: 's' }))],
  ['menu: pay now', () => thrown(() => createPayNowOrder('host', '12'))],
  ['room page', () => thrown(() => fetchListingById(7))],
  ['sign in: send the code', () => thrown(() => guestAuthClient.sendOtp('a@example.com'))],
  ['sign in: check the code', () => thrown(() => guestAuthClient.verifyOtp('a@example.com', '123456'))],
  ['profile: save', () => thrown(() => updateSignedInGuestProfile({}))],
  ['your booking: direct pass', async () =>
    (await submitYourBookingDirectPassOptIn('t', { phone: '9876543210', directRebookConsent: true })).message],
  ['your booking: room not as described', async () => {
    const result = await submitYourBookingMismatchClaim('t', {} as Parameters<typeof submitYourBookingMismatchClaim>[1]);
    return (result as { error?: string }).error;
  }],
];

beforeEach(() => window.localStorage.setItem('atlas_guest_token', 'signed-in'));

const refuse = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })));

describe('a refused call tells the guest why', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    _resetDedupedJsonFetchForTests();
  });

  it.each(CALLS)('%s: the reason sent only under error', async (_name, call) => {
    refuse(409, { error: 'Those dates are not available.' });
    expect(await call()).toBe('Those dates are not available.');
  });

  it.each(CALLS)('%s: the sentence, not the code beside it', async (_name, call) => {
    refuse(409, { error: 'DATES_TAKEN', message: 'Those dates are not available.' });
    expect(await call()).toBe('Those dates are not available.');
  });

  it.each(CALLS)('%s: a bare code, a developer sentence or an error page stays out of sight', async (_name, call) => {
    for (const [status, body] of [
      [409, { error: 'SLOT_TAKEN' }],
      [400, { message: 'SLOT_TAKEN', error: 'BookingId is required.' }],
      [500, '<html><body>502 Bad Gateway</body></html>'],
      [500, { error: 'An error occurred. Please try again later, or contact support@atlaspms.in if this keeps happening.' }],
    ] as const) {
      refuse(status, body);
      _resetDedupedJsonFetchForTests();
      const text = (await call()) ?? '';
      expect(text).not.toMatch(/SLOT_TAKEN|BookingId|<html|Bad Gateway|atlaspms|\b(400|409|500|502)\b|HTTP/i);
    }
  });
});

describe('the shared request helper', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the refused answer on the error, so a page can read the reason', async () => {
    refuse(400, { error: 'Contact details are too long.' });
    const error = await api.post('/lost-items', {}).catch((e: unknown) => e);
    expect((error as { response?: unknown }).response).toEqual({ status: 400, data: { error: 'Contact details are too long.' } });
    expect(guestErrorText(error, 'Could not send the report.')).toBe('Contact details are too long.');
  });

  it('a multi-room refusal carries its answer the same way, for the checkout page to read', async () => {
    refuse(409, { code: 'ROOM_UNAVAILABLE', roomName: 'Penthouse', message: 'Penthouse is no longer available for 20 Dec – 21 Dec.' });
    await expect(createMultiRoomOrder(stay as Parameters<typeof createMultiRoomOrder>[0])).rejects.toMatchObject({
      code: 'ROOM_UNAVAILABLE',
      response: { status: 409, data: { code: 'ROOM_UNAVAILABLE' } },
    });
  });
});
