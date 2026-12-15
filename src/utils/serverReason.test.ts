/**
 * The reason a guest reads when the server refuses something. On 12 Dec 2026 a host saw only "Failed to create booking." four times because
 * the screen read `message` while the server had put the reason under `error`; the guest site had the same gap.
 * Every text below is one atlas-api really sends on a page a guest uses.
 */
import { describe, expect, it, vi } from 'vitest';
import { guestErrorText, guestSentence, serverReason, serverReasonFrom } from './serverReason';

const SENTENCES = [
  'Check-out must be after check-in.',
  'Booking is already Cancelled.',
  'Requested guest count (5) exceeds listing capacity (4).',
  'Instant reschedule is only available for Flexible bookings.',
  'The selected dates are not available for this stay.',
  'Those dates are not available.',
  'Those extra nights are already booked for this room.',
  'Minimum partial payment is ₹500.',
  'Amount cannot exceed remaining balance of ₹2,450.50.',
  'Left to pay ₹1200.00. Please settle your remaining balance before checking out.',
  'Tip amount must be between ₹10 and ₹25,000.',
  'This group link has ended.',
  'Someone just booked this room. Pick another',
  'Invalid or expired OTP.',
  'Damage waiver must be signed before check-in can be completed.',
  'DigiLocker verification is currently unavailable.',
  'Enter a valid mobile number for WhatsApp alerts.',
  'Use JPEG, PNG, WebP, or PDF files only.',
  'Please enter a valid 15-character Indian GSTIN.',
  'Please enter your own email address, for example name@example.com.',
  'Penthouse is no longer available for 20 Dec – 21 Dec. Those dates are no longer available.',
  "We can't complete this booking online. Please contact the property directly. No payment was taken.",
  "The host's UPI id is not set up.",
  'Bed 3 is not part of this booking (it has 2).',
  'Please paste a valid public Airbnb listing link (airbnb.com/rooms/<id>).',
  // A host's or a room's own name is never mistaken for a technical word.
  'ExoticStays LakeView is not available for these dates.',
  'BlueSky Cottage 404 is not available for these dates.',
  'deluxe room 2 is not available for these dates.',
  'Online payment is not available at Atlas Homes right now.',
  // plain sentences that start like the ASP.NET ones, or name a person's own id proof
  'The room is no longer available for these dates.',
  'The Penthouse is closed on 25 Dec.',
  'The host needs your ID proof before check-in.',
];

const TECHNICAL = [
  // codes
  'PAY_LINK_INVALID',
  'MAX_GUEST_CAPACITY_EXCEEDED',
  'page_unavailable',
  'REFUSED',
  // field names
  'BookingId is required.',
  'RequestedTime is required.',
  'ParkingNeed must be none, car, two_wheeler, or ev_charging.',
  'checkoutDate must be after checkinDate.',
  'Valid listingId, checkIn, and checkOut are required.',
  'file is required.',
  'date must be yyyy-MM-dd',
  "Direction must be 'drop_off' or 'pick_up'.",
  // developer wording
  'Tenant context could not be resolved. Send an X-Tenant-Slug header.',
  'Tenant payment provider is RAZORPAY, not UPI_DEEPLINK. Use the appropriate checkout endpoint.',
  'Idempotency-Key was already used with a different payload.',
  'Valid booking token is required.',
  'Request body is required.',
  'Property context could not be resolved.',
  'Could not confirm payment capture with Razorpay.',
  'Rate limit exceeded. Please retry after 30 seconds.',
  // ASP.NET's own validation sentences
  'The GuestInfo field is required.',
  'The field GuestInfo.Email must be a valid email address.',
  // an id label or number
  'Booking ID 48213 not found.',
  'Order ID does not match the payment record.',
  // a field name, with the figures
  'DepositAmount (4,500) cannot exceed remaining balance due (3).',
  // the vendors behind the host's own site
  'Could not create Razorpay customer for guest mandate.',
  'Channex rejected the update for this room.',
  'Interakt could not deliver the message.',
  'Stripe declined the card.',
  'Cloudflare blocked this request.',
  // more of what .NET says by itself
  'Nullable object must have a value.',
  'Timeout expired. The timeout period elapsed prior to completion of the operation.',
  'Index was out of range. Must be non-negative and less than the size of the collection.',
  // raw exceptions
  "Value cannot be null. (Parameter 'source')",
  'Specified argument was out of the range of valid values.',
  'The given key was not present in the dictionary.',
  'Input string was not in a correct format.',
  'Sequence contains no elements',
  'Object reference not set to an instance of an object.',
  'A database validation error occurred.',
  'System.InvalidOperationException: boom',
  'boom at Atlas.Api.Controllers.RazorpayController.CreateOrder()',
  // status codes and standard titles
  'Request failed (HTTP 500)',
  'Request failed with status code 409',
  'UPI checkout initiation failed with status 502',
  'API POST /lost-items failed with 500',
  'Could not load (404)',
  'Not Found',
  'Bad Request',
  'One or more validation errors occurred.',
  'Internal server error',
  // pages and data
  '<!DOCTYPE html><html><body><h1>502 Bad Gateway</h1></body></html>',
  '{"code":"X","error":"y z"}',
  // the platform behind the host's own site
  'An error occurred. Please try again later, or contact support@atlaspms.in if this keeps happening.',
  'A valid invite code is required for Atlas Free signup.',
  // nothing to say
  '',
  '   ',
  'x '.repeat(200),
];

describe('guestSentence', () => {
  it.each(SENTENCES)('a guest may read: %s', (text) => {
    expect(guestSentence(text)).toBe(text);
  });

  it.each(TECHNICAL)('a guest never reads: %s', (text) => {
    expect(guestSentence(text)).toBeNull();
  });

  it.each([null, undefined, 404, true, {}, []])('something that is not text is no reason: %s', (value) => {
    expect(guestSentence(value)).toBeNull();
  });

  it('drops the code the server puts in front of a sentence, and the parameter name behind it', () => {
    expect(guestSentence('MAX_ROOMS_EXCEEDED: At most 4 rooms can be booked together.')).toBe('At most 4 rooms can be booked together.');
    expect(guestSentence("Check-out must be after check-in. (Parameter 'checkOut')")).toBe('Check-out must be after check-in.');
  });
});

describe('serverReason', () => {
  const sentence = 'The selected dates are not available for this stay.';

  it.each([
    ['message', { message: sentence }],
    ['only error (the 12 Dec gap)', { error: sentence }],
    ['an error code next to a message', { error: 'DATES_TAKEN', message: sentence }],
    ['a code next to an error sentence', { code: 'DATES_TAKEN', error: sentence }],
    ['a code in message and the sentence in error', { message: 'DATES_TAKEN', error: sentence }],
    ['detail', { title: 'Conflict', status: 409, detail: sentence }],
    ['reason', { available: false, reason: sentence }],
    ['an error object', { error: { code: 'DATES_TAKEN', message: sentence } }],
    ['capitalised names', { Code: 'DATES_TAKEN', Error: sentence }],
    ['a bare sentence', sentence],
  ])('reads the reason from %s', (_where, body) => {
    expect(serverReason(body)).toBe(sentence);
  });

  it('joins field errors, leaving out the ones written for developers', () => {
    expect(
      serverReason({
        title: 'One or more validation errors occurred.',
        status: 400,
        errors: { Email: ['Please enter a valid email address.'], GuestCount: ['GuestCount must be at least 1.'], Phone: ['Enter a valid mobile number.'] },
      }),
    ).toBe('Please enter a valid email address. Enter a valid mobile number.');
  });

  it('never shows the internal details, the title or the code', () => {
    expect(serverReason({ code: 'CHECKOUT_FAILED', details: 'Gateway rejected the order for this account.', title: 'Payment problem today' })).toBeNull();
  });

  it.each([null, undefined, 42, [], {}, { error: null }, { error: { code: 'X' } }, { errors: null }])('no reason in %j', (body) => {
    expect(serverReason(body)).toBeNull();
  });
});

describe('serverReasonFrom', () => {
  it('reads a refused answer and leaves it readable for the caller', async () => {
    const res = new Response(JSON.stringify({ error: 'Booking is already Cancelled.' }), { status: 400 });
    expect(await serverReasonFrom(res)).toBe('Booking is already Cancelled.');
    expect(await res.json()).toEqual({ error: 'Booking is already Cancelled.' });
  });

  it('an error page gives no reason', async () => {
    expect(await serverReasonFrom(new Response('<html><body>502 Bad Gateway</body></html>', { status: 502 }))).toBeNull();
    expect(await serverReasonFrom(new Response('', { status: 500 }))).toBeNull();
  });
});

describe('guestErrorText', () => {
  const fallback = 'Could not cancel right now. Please try again.';

  it('keeps a sentence the code threw for the guest', () => {
    expect(guestErrorText(new Error('Booking is already Cancelled.'), fallback)).toBe('Booking is already Cancelled.');
  });

  it('reads the server reason out of a refused axios call, not its status text', () => {
    const refused = Object.assign(new Error('Request failed with status code 409'), {
      response: { status: 409, data: { error: 'Those dates are not available.' } },
    });
    expect(guestErrorText(refused, fallback)).toBe('Those dates are not available.');
    expect(guestErrorText({ ...refused, response: { status: 409, data: { error: 'SLOT_TAKEN' } } }, fallback)).toBe(fallback);
  });

  it.each([
    new TypeError('Failed to fetch'),
    new TypeError("Cannot read properties of undefined (reading 'id')"),
    new TypeError('NetworkError when attempting to fetch resource.'),
    new TypeError('Load failed'),
    new Error('Failed to fetch'),
    new Error('Network Error'),
    new Error('timeout of 15000ms exceeded'),
    new SyntaxError('Unexpected token < in JSON at position 0'),
    new DOMException('The user aborted a request.', 'AbortError'),
    new Error('HTTP 500'),
    'nope',
    null,
    undefined,
  ])('a fault the browser raised becomes our own wording: %s', (error) => {
    expect(guestErrorText(error, fallback)).toBe(fallback);
  });

  it('nor does a timed-out call or a refused permission, which a real browser (unlike this test page) raises as a kind of Error', () => {
    vi.stubGlobal('DOMException', class extends Error {});
    expect(guestErrorText(new DOMException('signal timed out'), fallback)).toBe(fallback);
    expect(guestErrorText(new DOMException('Registration failed - push service error'), fallback)).toBe(fallback);
    vi.unstubAllGlobals();
  });
});
