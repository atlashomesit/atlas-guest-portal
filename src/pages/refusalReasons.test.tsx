/**
 * The pages a guest pays, cancels, checks in or asks on: when the server refuses, the page shows the reason wherever the server put it. A code, a
 * status number, a raw page or the browser's own "Failed to fetch" never reaches the guest. (The checkout page has its own file beside it.)
 */
import type { ReactElement } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { addDays, format } from 'date-fns';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getIstCalendarDate } from '@/utils/date';
import { settle } from '../test/settle';
import BookingConfirmationPage from './BookingConfirmationPage';
import ChainSearchPage from './ChainSearchPage';
import CleanerRoomListPage from './CleanerRoomListPage';
import ClusterQuotePage from './ClusterQuotePage';
import CollectPage from './CollectPage';
import EmbedPage from './EmbedPage';
import GiftCertificatesPage from './GiftCertificatesPage';
import GroupHoldBookingPage from './GroupHoldBookingPage';
import GroupPickupPage from './GroupPickupPage';
import GuestLoginPage from './GuestLoginPage';
import MarketplaceInquiryThreadPage from './MarketplaceInquiryThreadPage';
import MyBookingsPage from './MyBookingsPage';
import MyDataPage from './MyDataPage';
import PayBatchPage from './PayBatchPage';
import PayLinkPage from './PayLinkPage';
import PreArrivalFormPage from './PreArrivalFormPage';
import PrivacyPage from './PrivacyPage';
import QrMenuPage from './QrMenuPage';
import QuickPayPage from './QuickPayPage';
import RebookingAssistPage from './RebookingAssistPage';
import SelfCheckIn from './SelfCheckIn';
import StayExtensionPage from './StayExtensionPage';
import ContactUs from './contactus/ContactUs';

vi.mock('../components/SEO', () => ({ default: () => null }));
vi.mock('../components/WeatherWidget', () => ({ default: () => null }));
vi.mock('@/contexts/GuestAuthContext', () => ({
  useGuestAuth: () => ({ auth: { isAuthenticated: false, token: null, email: null, guestId: null }, login: vi.fn(), logout: vi.fn(), isLoading: false }),
}));
vi.mock('@/api/pricingClient', async (original) => ({
  ...(await original<typeof import('@/api/pricingClient')>()),
  fetchGuestPriceBreakdown: async () => ({ finalAmount: 5000, convenienceFeeAmount: 0, gstAmount: 0, gstPercent: 0, touristTaxAmount: 0 }),
}));

const field = (name: string) => document.getElementById(name) ?? screen.getByTestId(name);
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const click = async (testId: string) => {
  fireEvent.click(screen.getByTestId(testId));
  await settle();
};
const press = async (name: RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await settle();
};

interface Page {
  node: ReactElement;
  path: string;
  at: string;
  /** Good answers by a part of the address, first match wins; anything else answers `{}`. */
  loads?: [part: string, body: unknown][];
  /** The call the server refuses. */
  refuses: { method?: string; part: string };
  act?: () => Promise<void>;
}

const TOMORROW = format(addDays(getIstCalendarDate(), 1), 'yyyy-MM-dd');
const DAY_AFTER = format(addDays(getIstCalendarDate(), 2), 'yyyy-MM-dd');

const BOOKING: [string, unknown][] = [
  [
    '/summary',
    {
      bookingId: 101, listingId: 777, guestId: 3001, guestName: 'Asha Rao', propertyName: 'Grove & Co', listingName: 'Penthouse',
      checkinDate: '2026-12-20', checkoutDate: '2026-12-22', nights: 2, status: 'Confirmed', propertyAddress: 'Udaipur',
      propertyPhone: '+919999999999', checkinInstructions: 'Front desk', currency: 'INR', totalAmount: 5000, wifiVisible: false,
    },
  ],
  ['/payment-status', { status: 'Paid' }],
  ['/modification-requests', []],
  ['/add-ons', []],
];
const booking = { node: <BookingConfirmationPage />, path: '/booking/:bookingId', at: '/booking/101?t=tok', loads: BOOKING };

const PACKAGE = { packageCode: 'PKG1', title: 'Weekend', fixedAmountInr: 4500, currency: 'INR', datesRequired: false, propertyName: 'Grove & Co' };
const quickPay = { node: <QuickPayPage />, path: '/quick-pay/:packageCode', at: '/quick-pay/PKG1' };
const payQuickly = async () => {
  type('quick-pay-name', 'Asha Rao');
  type('quick-pay-phone', '9876543210');
  await click('quick-pay-submit-btn');
};

const extension = { node: <StayExtensionPage />, path: '/stay-extension/:token', at: '/stay-extension/tok' };
const group = { path: '/group/:token', node: <GroupHoldBookingPage /> };
const STAY = {
  bookingId: 88, bookingRef: 'ATL-88', listingName: 'Penthouse', propertyAddress: 'Goa', checkinDate: '2026-12-20', checkoutDate: '2026-12-22', checkinTime: '14:00',
  checkoutTime: '11:00', checkinInstructions: '', wifiName: '', wifiPassword: '', houseRulesText: 'No loud music.', emergencyContactPhone: '', doorCode: '',
  idUploadRequired: false, houseRulesSignedAt: '2026-12-01T10:00:00Z', guestCount: 1, guestName: 'Asha Rao', customCheckInQuestions: [] as unknown[],
};
const checkIn = (stay: object = {}) => ({
  node: <SelfCheckIn />,
  path: '/check-in/:bookingRef',
  at: '/check-in/ATL-88?t=tok',
  loads: [
    ['/upgrade-offers', []],
    ['/damage-waiver', { required: false, signed: true }],
    ['/checkin/ATL-88', { ...STAY, ...stay }],
  ] as [string, unknown][],
});
const preArrival = { node: <PreArrivalFormPage />, path: '/pre-arrival', at: '/pre-arrival?bookingId=55&token=abc' };

/** Pages that pass on the server's reason. */
const SAYS_WHY: Record<string, Page> = {
  'cancelling a booking': {
    ...booking,
    refuses: { method: 'POST', part: '/cancellation-request' },
    act: async () => {
      await click('request-cancellation-btn');
      await click('confirm-cancellation-btn');
    },
  },
  'asking for new dates': {
    ...booking,
    refuses: { method: 'POST', part: '/modification-request' },
    act: async () => {
      fireEvent.change(screen.getByLabelText(/New check-in/i), { target: { value: '2027-01-10' } });
      fireEvent.change(screen.getByLabelText(/New check-out/i), { target: { value: '2027-01-12' } });
      await click('mod-request-submit');
    },
  },
  'quick pay, opening the link': { ...quickPay, refuses: { part: '/quick-pay/PKG1' } },
  'quick pay, paying': { ...quickPay, loads: [['/quick-pay/PKG1', PACKAGE]], refuses: { method: 'POST', part: '/order' }, act: payQuickly },
  'quick pay, telling the host': {
    ...quickPay,
    loads: [
      ['/order', { mode: 'UPI_QR', paymentId: 5, amountInr: 4500, upiVpa: 'host@okbank', upiUri: 'upi://pay?pa=host@okbank', title: 'Weekend' }],
      ['/quick-pay/PKG1', PACKAGE],
    ],
    refuses: { method: 'POST', part: '/upi-confirm' },
    act: async () => {
      await payQuickly();
      await click('quick-pay-upi-confirm-btn');
    },
  },
  'stay extension, opening the offer': { ...extension, refuses: { part: '/stay-extension/tok' } },
  'stay extension, accepting': {
    ...extension,
    loads: [
      [
        '/stay-extension/tok',
        {
          bookingId: 101, propertyName: 'Grove & Co', listingName: 'Penthouse', side: 'after', extraNightDate: '2026-12-22', newCheckInDate: '2026-12-20',
          newCheckOutDate: '2026-12-23', standardRateInr: 4000, discountedRateInr: 3200, gstAmountInr: 0, totalOfferInr: 3200, discountPercent: 20,
          savingsInr: 800, available: true,
        },
      ],
    ],
    refuses: { method: 'POST', part: '/accept' },
    act: async () => {
      fireEvent.click(screen.getAllByRole('button').at(-1)!);
      await settle();
    },
  },
  'gift certificate, buying': {
    node: <GiftCertificatesPage />,
    path: '/gift-certificates',
    at: '/gift-certificates',
    loads: [['/config', { tenantSlug: 'grove', tenantName: 'Grove & Co', onlinePurchaseEnabled: true, allowedAmounts: [2500], currency: 'INR', unavailableReason: null }]],
    refuses: { method: 'POST', part: '/gift-certificates/orders' },
    act: async () => {
      type('gc-recipient-name', 'Ravi');
      type('gc-recipient-email', 'ravi@example.com');
      await click('gift-pay-btn');
    },
  },
  'group rooms, finding a code': {
    ...group,
    path: '/group',
    at: '/group',
    refuses: { part: '/group-links/by-code/' },
    act: async () => {
      type('group-code-input', 'WED26');
      await click('group-code-lookup-btn');
    },
  },
  'group rooms, taking a room': {
    ...group,
    at: '/group/tok',
    loads: [
      [
        '/group-links/tok',
        {
          groupId: 7, groupName: 'Mehta wedding', propertyName: 'Grove & Co', checkIn: '2026-12-20', checkOut: '2026-12-22', nights: 2, ended: false,
          allBooked: false, roomsLeft: 1, rooms: [{ memberId: 11, listingId: 101, listingName: 'Penthouse', maxGuests: 2, amountInr: 7200, currency: 'INR' }],
        },
      ],
    ],
    refuses: { method: 'POST', part: '/claim' },
    act: async () => {
      await click('group-room-card-11');
      type('group-claim-name', 'Asha Rao');
      type('group-claim-phone', '9876543210');
      await click('group-claim-submit');
    },
  },
  'group beds': {
    node: <GroupPickupPage />,
    path: '/group-pickup/:code',
    at: '/group-pickup/TREK',
    loads: [
      [
        '/group-pickup/TREK',
        {
          pickupCode: 'TREK', groupName: 'Trekking club', propertyName: 'Hub', listingName: 'Dorm', checkIn: '2026-12-20', checkOut: '2026-12-22', nights: 2,
          bedsHeld: 8, bedsPickedUp: 2, remainingBeds: 6, cutoffDate: '2027-12-10T00:00:00Z', allotmentStatus: 'Confirmed', bedNightlyRateInr: 650,
        },
      ],
    ],
    refuses: { method: 'POST', part: '/book' },
    act: async () => {
      fireEvent.change(screen.getByPlaceholderText(/Full name/i), { target: { value: 'Asha Rao' } });
      fireEvent.change(screen.getByPlaceholderText(/Email/i), { target: { value: 'asha@example.com' } });
      fireEvent.change(screen.getByPlaceholderText(/Phone/i), { target: { value: '9876543210' } });
      await press(/Book bed from group/i);
    },
  },
  'pre-arrival, opening the form': { ...preArrival, refuses: { part: '/pre-arrival?' } },
  'pre-arrival, saving': {
    ...preArrival,
    loads: [['/pre-arrival?', { bookingId: 55, propertyName: 'Grove & Co', listingName: 'Penthouse', checkInDate: '2026-12-20', checkOutDate: '2026-12-22', guestCount: 2 }]],
    refuses: { method: 'POST', part: '/pre-arrival' },
    act: () => press(/save arrival details/i),
  },
  'another home after a problem': {
    node: <RebookingAssistPage />,
    path: '/rebooking-assist/:bookingRef',
    at: '/rebooking-assist/ATL-101?t=tok',
    loads: [['/rebooking-assist/ATL-101?', { city: 'Goa', capturedAmount: 7500, alternatives: [{ id: 201, name: 'Villa', city: 'Goa', nightlyRate: 4500, matchedTotalPrice: 9000 }] }]],
    refuses: { method: 'POST', part: '/claim' },
    act: () => click('rebooking-claim-refund'),
  },
  'group quote, accepting': {
    node: (
      <ClusterQuotePage
        initialQuote={{
          token: 'abc', listingId: 53, guestName: 'Asha group', checkinDate: '2026-12-20T00:00:00Z', checkoutDate: '2026-12-23T00:00:00Z', guestsCount: 8, roomRentInr: 45000,
          cleaningFeeInr: 3000, securityDepositInr: 10000, totalAmountInr: 58000, holdInventory: true, expiresAtUtc: '2027-12-30T00:00:00Z', status: 'Active', isExpired: false,
        }}
      />
    ),
    path: '/quote',
    at: '/quote',
    refuses: { method: 'POST', part: '/accept' },
    act: () => click('accept-quote-btn'),
  },
  'asking for a login code': {
    node: <GuestLoginPage />,
    path: '/login',
    at: '/login',
    refuses: { method: 'POST', part: '/auth' },
    act: async () => {
      fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: 'asha@example.com' } });
      await press(/send otp/i);
    },
  },
  'a privacy complaint': {
    node: <PrivacyPage />,
    path: '/privacy',
    at: '/privacy',
    refuses: { method: 'POST', part: '/api/grievances' },
    act: async () => {
      fireEvent.change(document.querySelector('#grievance-redressal input[type="email"], input[type="email"]')!, { target: { value: 'asha@example.com' } });
      fireEvent.change(document.querySelector('textarea')!, { target: { value: 'Please remove my number.' } });
      await press(/Submit grievance/i);
    },
  },
  'my data': { node: <MyDataPage />, path: '/my-data/:guestToken', at: '/my-data/tok', refuses: { part: '/guest-data/tok' } },
  'ordering food': {
    node: <QrMenuPage />,
    path: '/qr-menu/:tenantSlug',
    at: '/qr-menu/grove?table=T4',
    loads: [
      [
        '/qr-menu/grove?',
        {
          tenantName: 'Grove & Co', tenantSlug: 'grove', currency: 'INR',
          categories: [{ categoryKey: 'FNB', title: 'Food', items: [{ id: 1, name: 'Curry', description: '', price: 480, dietary: 'VEG', outletCategory: 'FNB', isSoldOut86: false }] }],
        },
      ],
    ],
    refuses: { method: 'POST', part: '/order' },
    act: async () => {
      await click('add-to-cart-1');
      await click('settle-pay-on-delivery');
      await click('pos-qr-submit-btn');
    },
  },
  'booking on the host\'s own website': {
    node: <EmbedPage />,
    path: '/embed/:embedKey',
    at: '/embed/demo',
    loads: [
      ['/availability-calendar', [{ date: TOMORROW, status: 'Available' }]],
      ['/checkout-info', { listingId: 1, hostName: 'Grove & Co', hasHouseRules: false, bookingMode: 'ONLINE', onlinePaymentsAvailable: true }],
      [
        'embed',
        {
          tenantId: 1, tenantSlug: 'grove', tenantName: 'Grove & Co', isLiveEligible: true, publishedListingsCount: 1,
          listings: [{ id: 1, name: 'Penthouse', propertyId: 1, propertyName: 'Grove & Co', maxGuests: 4, baseNightlyRate: 5000 }],
        },
      ],
    ],
    refuses: { method: 'POST', part: '/api/Razorpay/order' },
    act: async () => {
      fireEvent.change(screen.getByLabelText('Check-in'), { target: { value: TOMORROW } });
      fireEvent.change(screen.getByLabelText('Check-out'), { target: { value: DAY_AFTER } });
      await settle();
      await press(/Check pricing/);
      type('embed-guest-name', 'Asha Rao');
      type('embed-guest-email', 'asha@example.com');
      type('embed-guest-phone', '9876543210');
      await click('embed-dpdp-consent');
      await press(/Pay & book/);
    },
  },
  'check-in, confirming a phone number': {
    ...checkIn({ isOtaBooking: true, isOtaMaskedPhone: true, isOtaMaskedEmail: true, needsContactVerification: true }),
    refuses: { method: 'PATCH', part: '/verify-contact' },
    act: async () => {
      type('ota-verify-phone-input', '9876543210');
      await click('ota-verify-contact-submit');
    },
  },
  'check-in, sending an ID photo': {
    ...checkIn(),
    refuses: { method: 'POST', part: '/id-document' },
    act: async () => {
      await press(/Continue/i);
      const photo = screen.getByTestId('guest-card-0').querySelector('input[type="file"]:not([capture])')!;
      fireEvent.change(photo, { target: { files: [new File(['x'], 'id.png', { type: 'image/png' })] } });
      await settle();
    },
  },
  "check-in, answering the host's questions": {
    ...checkIn({ customCheckInQuestions: [{ id: 'q1', label: 'Arriving by', type: 'text', required: false }] }),
    refuses: { method: 'POST', part: '/checkin-questions' },
    act: async () => {
      await press(/Continue/i);
      await press(/Skip/i);
      fireEvent.change(screen.getByLabelText(/Arriving by/i), { target: { value: 'Train' } });
      await click('checkin-house-rules-continue');
    },
  },
  'check-in, finishing': {
    ...checkIn(),
    refuses: { method: 'POST', part: '/complete' },
    act: async () => {
      await press(/Continue/i);
      await press(/Skip/i);
      await click('checkin-house-rules-continue');
    },
  },
  'a payment page of the host': { node: <CollectPage />, path: '/collect/:slug', at: '/collect/rent', refuses: { part: '/collect/rent' } },
  'a message to the host': {
    node: <MarketplaceInquiryThreadPage />,
    path: '/marketplace/inquiries/:token',
    at: '/marketplace/inquiries/tok',
    loads: [['/marketplace/inquiries/tok', { messages: [] }]],
    refuses: { method: 'POST', part: '/messages' },
    act: async () => {
      type('mkt-inquiry-reply', 'Is parking free?');
      await press(/Send reply/);
    },
  },
  'the contact form': {
    node: <ContactUs />,
    path: '/contact',
    at: '/contact',
    refuses: { method: 'POST', part: '/api/contact' },
    act: async () => {
      type('name', 'Asha Rao');
      type('email', 'asha@example.com');
      type('contactnumber', '9876543210');
      type('description', 'Do you allow pets at the property?');
      fireEvent.submit(field('description').closest('form')!);
      await settle();
    },
  },
};

/** Pages with their own wording: they must not show what the server or the browser said. */
const OWN_WORDS: Record<string, Page> = {
  'opening a booking': { ...booking, loads: [], refuses: { part: '/summary' } },
  'opening a pay link': { node: <PayLinkPage />, path: '/pay/:token', at: '/pay/tok', refuses: { part: '/tok' } },
  'paying for several stays': { node: <PayBatchPage />, path: '/pay-batch/:token', at: '/pay-batch/tok', refuses: { part: '/pay-batch/tok' } },
  'my bookings': { node: <MyBookingsPage />, path: '/my-bookings', at: '/my-bookings?guestId=5&t=tok', refuses: { part: '/bookings' } },
  'hotel search': { node: <ChainSearchPage />, path: '/chain-search', at: '/chain-search', refuses: { part: '/chain/search' } },
  'opening the booking widget': { node: <EmbedPage />, path: '/embed/:embedKey', at: '/embed/demo', refuses: { part: '/config' } },
  'cleaning list': { node: <CleanerRoomListPage />, path: '/cleaner/:token', at: '/cleaner/tok', refuses: { part: '/cleaner/tok' } },
};

type Reply = () => Response | Promise<Response>;

async function refused(page: Page, reply: Reply): Promise<string> {
  let refusals = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if ((init?.method ?? 'GET') === (page.refuses.method ?? 'GET') && url.includes(page.refuses.part)) {
        refusals += 1;
        return reply();
      }
      return new Response(JSON.stringify(page.loads?.find(([part]) => url.includes(part))?.[1] ?? {}), { status: 200 });
    }),
  );
  render(
    <MemoryRouter initialEntries={[page.at]}>
      <Routes>
        <Route path={page.path} element={page.node} />
      </Routes>
    </MemoryRouter>,
  );
  await settle();
  await settle();
  await page.act?.();
  await settle();
  expect(refusals).toBeGreaterThan(0);
  return document.body.textContent ?? '';
}

const answer = (body: unknown, status = 400): Reply => () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

const SENTENCE = 'The host has closed this for your stay.';

describe('a refused page tells the guest why', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each(Object.keys(SAYS_WHY))('%s: the reason sent only under error', async (name) => {
    expect(await refused(SAYS_WHY[name], answer({ error: SENTENCE }))).toContain(SENTENCE);
  });

  it.each(Object.keys(SAYS_WHY))('%s: the sentence, not the code beside it', async (name) => {
    const text = await refused(SAYS_WHY[name], answer({ error: 'CLOSED_BY_HOST', message: SENTENCE }));
    expect(text).toContain(SENTENCE);
    expect(text).not.toContain('CLOSED_BY_HOST');
  });

  // CPO decision 2026-12-16: the server's English reason may replace a generic line, never a translated line that is true. "Please try
  // again" is false for a refusal (the reason replaces it) but true for a server fault or a rate limit (the translated line stays).
  it.each([
    ['check-in, finishing', 'Could not save your check-in. Please try again.'],
    ['group rooms, taking a room', 'Could not claim this room right now. Please try again.'],
  ])('%s: a server fault keeps the translated line, a refusal shows the reason', async (name, translated) => {
    for (const status of [429, 500, 503]) {
      const text = await refused(SAYS_WHY[name], answer({ error: 'The host is busy right now.' }, status));
      expect(text).toContain(translated);
      expect(text).not.toContain('The host is busy right now.');
      cleanup();
    }
    expect(await refused(SAYS_WHY[name], answer({ error: 'The host has closed this for your stay.' }, 400))).toContain(
      'The host has closed this for your stay.',
    );
  });

  const ALL: Record<string, Page> = { ...SAYS_WHY, ...OWN_WORDS };
  it.each(Object.keys(ALL))('%s: a code, a developer sentence, a raw page or a lost connection stays out of sight', async (name) => {
    for (const reply of [
      answer({ error: 'CLOSED_BY_HOST' }),
      answer({ message: 'CLOSED_BY_HOST', error: 'Valid booking token is required.' }),
      answer({ code: 'CLOSED_BY_HOST', message: 'Object reference not set to an instance of an object.', details: 'Null tenant in BookingToken' }, 500),
      answer('<html><body>502 Bad Gateway</body></html>', 502),
      () => Promise.reject(new TypeError('Failed to fetch')),
    ] as Reply[]) {
      const text = await refused(ALL[name], reply);
      expect(text).not.toMatch(/CLOSED_BY_HOST|booking token|BookingToken|Object reference|SERVER_ERROR|Bad Gateway|<html|Failed to fetch|\bHTTP\b|(?<![\d,./])50[02](?![\d,])/i);
      cleanup();
    }
  });
});
