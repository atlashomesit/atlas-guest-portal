/**
 * The cards a guest uses on the booking page (change dates, extend, modify, tip, extras, ...): when the server refuses, the card shows the reason
 * wherever the server put it. A code, a status number, a raw page or the browser's own "Failed to fetch" never reaches the guest.
 */
import type { ComponentProps, ReactElement } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GuestDietarySelector from '@/components/bnb/GuestDietarySelector';
import GuestGuidebook from '@/components/GuestGuidebook';
import { submitGroupInquiry } from '@/components/inquiries/GuestGroupAndQuoteForms';
import { AskHostThreadDrawer } from '@/components/marketplace/AskHostThreadDrawer';
import { SaveSearchModal } from '@/components/marketplace/SaveSearchModal';
import { WaitlistSignupForm } from '@/components/availability/WaitlistSignupForm';
import { settle } from '@/test/settle';
import { BookingGstDetailsCard } from './BookingGstDetailsCard';
import { CompanionArrivalHub } from './CompanionArrivalHub';
import { CoTravellersCard } from './CoTravellersCard';
import DayUseBookingCard from './DayUseBookingCard';
import { GatedCommunityGatePassSection } from './GatedCommunityGatePassSection';
import { GiftCertificateRedeemCard } from './GiftCertificateRedeemCard';
import { InstantRescheduleCard } from './InstantRescheduleCard';
import { LuggageRequestCard } from './LuggageRequestCard';
import { PreArrivalExtrasCard } from './PreArrivalExtrasCard';
import { RegisterExtraGuestCard } from './RegisterExtraGuestCard';
import { SelfCheckInArrivalLogistics } from './SelfCheckInArrivalLogistics';
import { SelfCheckoutCard } from './SelfCheckoutCard';
import { StaffTipCard } from './StaffTipCard';
import StayExtensionCard from './StayExtensionCard';
import StayModifyCard from './StayModifyCard';
import { StayServiceRequestsCard } from './StayServiceRequestsCard';

const click = (testId: string) => fireEvent.click(screen.getByTestId(testId));
const type = (testId: string, value: string) => fireEvent.change(screen.getByTestId(testId), { target: { value } });
const typeLabel = (id: string, value: string) => fireEvent.change(document.getElementById(id)!, { target: { value } });
const submitForm = () => fireEvent.submit(document.querySelector('form')!);

interface Card {
  node: ReactElement;
  /** What the page loads before the guest acts. */
  loads?: unknown;
  /** The refused call is a GET. */
  reads?: boolean;
  act: () => void | Promise<void>;
}

const CARDS: Record<string, Card> = {
  'change dates': {
    node: <InstantRescheduleCard bookingId={7} token="t" currentCheckIn="2026-12-20" currentCheckOut="2026-12-22" />,
    act: () => {
      click('instant-reschedule-toggle');
      submitForm();
    },
  },
  'modify the stay': {
    node: <StayModifyCard bookingId={7} token="t" currency="INR" onChanged={() => {}} />,
    loads: { allowed: true, cutoffHours: 48, checkinDate: '2026-12-20', checkoutDate: '2026-12-22', guests: 2, maxGuests: 3 },
    act: () => {
      click('modify-stay-trigger');
      type('modify-stay-guests', '3');
      click('modify-stay-check');
    },
  },
  'extend the stay': {
    node: (
      <StayExtensionCard bookingId={7} token="t" currentCheckoutDateIso="2026-12-20" currentCheckoutDisplay="20 Dec 2026" currency="INR" guestName="Asha" propertyName="Villa" />
    ),
    reads: true,
    act: () => {
      click('extend-stay-trigger');
      type('extend-stay-date-input', '2026-12-22');
    },
  },
  'gift certificate': {
    node: <GiftCertificateRedeemCard bookingId={7} payLinkToken="t" />,
    act: () => {
      type('guest-gift-cert-code-input', 'GIFT-1234');
      click('guest-gift-cert-apply-btn');
    },
  },
  extras: {
    node: <PreArrivalExtrasCard bookingId={7} token="t" currency="INR" addOns={[{ addOnServiceId: 9, name: 'Spa', price: 2000 }]} />,
    act: () => {
      click('extra-buy-9');
      click('extra-confirm-yes-9');
    },
  },
  'staff tip': {
    node: <StaffTipCard bookingId={7} token="t" propertyName="Villa" />,
    loads: { enabled: true, allowedRoles: ['caretaker'], tips: [] },
    act: () => submitForm(),
  },
  'check out': {
    node: <SelfCheckoutCard bookingId={7} token="t" status="CheckedIn" checkoutDateIso="2026-11-29" balanceDue={0} now={new Date('2026-11-29T05:00:00Z')} />,
    act: () => click('self-checkout-confirm-btn'),
  },
  'day use': {
    node: <DayUseBookingCard listingId={40} initialDate="2026-12-22" />,
    loads: {
      listingId: 40,
      date: '2026-12-22',
      dayUseEnabled: true,
      dayUseStartHour: 10,
      dayUseEndHour: 18,
      dayUseMinHours: 3,
      dayUseHourlyRate: 600,
      availableSlots: [{ startHour: 11, endHour: 14, hours: 3, availableRooms: 1, rateInr: 1800 }],
    },
    act: () => {
      click('guest-day-use-slot-11');
      type('guest-day-use-name', 'Asha Rao');
      type('guest-day-use-phone', '9876543210');
      click('guest-day-use-pay-btn');
    },
  },
  'GST details': {
    node: <BookingGstDetailsCard bookingId={7} token="t" initialCompanyName="Acme Pvt Ltd" initialGuestGstin="29ABCDE1234F1Z5" />,
    act: () => {
      if (!screen.queryByTestId('booking-gst-save-btn')) click('booking-gst-edit-btn');
      click('booking-gst-save-btn');
    },
  },
  'co-travellers': {
    node: <CoTravellersCard bookingId={7} token="t" />,
    act: () => {
      type('co-traveller-name-input', 'Ravi');
      type('co-traveller-contact-input', '9876543210');
      click('co-traveller-add-btn');
    },
  },
  'companion page': { node: <CompanionArrivalHub bookingId={7} companionToken="t" />, reads: true, act: () => {} },
  luggage: { node: <LuggageRequestCard bookingId={7} bookingToken="t" />, act: () => submitForm() },
  'extra guest': {
    node: <RegisterExtraGuestCard bookingId={7} bookingToken="t" />,
    act: () => {
      typeLabel('extra-guest-name', 'Ravi');
      typeLabel('extra-guest-phone', '9876543210');
      submitForm();
    },
  },
  'service request': {
    node: <StayServiceRequestsCard bookingId={7} token="t" initialRequests={[]} />,
    act: () => {
      fireEvent.click(screen.getByTestId('service-request-presets').querySelector('button')!);
    },
  },
  'arrival details': { node: <SelfCheckInArrivalLogistics bookingId={7} token="t" />, act: () => submitForm() },
  'gate pass': {
    node: (
      <GatedCommunityGatePassSection bookingRef="ATL-7" lastName="Rao" token="t" initialVehicles={[{ plateNumber: 'KA01AB1234' }]} initialConsentAccepted />
    ),
    act: () => click('clu121-save-gate-pass-btn'),
  },
  'meal choices': {
    node: (
      <GuestDietarySelector
        bookingId={7}
        token="t"
        mealPreferences={{
          offered: true,
          dietaryTags: [],
          preferredBreakfastTime: null,
          earlyPackedBreakfast: false,
          foodAllergies: null,
          options: { dietaryTags: [{ id: 'Veg', label: 'Vegetarian' }], breakfastTimeSlots: [], maxFoodAllergiesLength: 1000 },
        }}
      />
    ),
    act: () => click('save-dietary-btn'),
  },
  'WhatsApp number in the guidebook': {
    node: <GuestGuidebook bookingRef="ATL-7" token="t" guestHasDeliverablePhone={false} />,
    act: () => {
      type('guidebook-whatsapp-phone', '9876543210');
      click('guidebook-whatsapp-submit');
    },
  },
  'waiting list': {
    node: <WaitlistSignupForm listingId={40} checkinDate="2026-12-20" checkoutDate="2026-12-22" />,
    act: () => {
      typeLabel('wl-name', 'Asha Rao');
      typeLabel('wl-phone', '9876543210');
      click('waitlist-consent-checkbox');
      submitForm();
    },
  },
  'save a search': {
    node: <SaveSearchModal open onClose={() => {}} searchCriteria={{} as ComponentProps<typeof SaveSearchModal>['searchCriteria']} />,
    act: () => {
      typeLabel('save-search-contact', 'asha@example.com');
      fireEvent.click(document.querySelector('input[type="checkbox"]')!);
      submitForm();
    },
  },
  'ask the host': {
    node: <AskHostThreadDrawer open onClose={() => {}} listingId={40} listingTitle="Villa" />,
    act: () => {
      type('ask-host-name', 'Asha Rao');
      type('ask-host-contact', 'asha@example.com');
      type('ask-host-question', 'Is parking free?');
      submitForm();
    },
  },
};

type Reply = () => Response | Promise<Response>;

/** Loads succeed; the call under test gets `reply`. */
async function refused(name: string, reply: Reply): Promise<string> {
  const card = CARDS[name];
  let refusals = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: unknown, init?: RequestInit) => {
      const isRead = !init?.method || init.method === 'GET';
      if (isRead === Boolean(card.reads)) {
        refusals += 1;
        return reply();
      }
      return new Response(JSON.stringify(card.loads ?? {}), { status: 200 });
    }),
  );
  render(<MemoryRouter>{card.node}</MemoryRouter>);
  await settle();
  await card.act();
  await settle();
  expect(refusals).toBeGreaterThan(0);
  return document.body.textContent ?? '';
}

const answer = (body: unknown, status = 400): Reply => () =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

const SENTENCE = 'The host has closed this for your stay.';

describe('a refused card tells the guest why', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it.each(Object.keys(CARDS))('%s: the reason sent only under error', async (name) => {
    expect(await refused(name, answer({ error: SENTENCE }))).toContain(SENTENCE);
  });

  it.each(Object.keys(CARDS))('%s: the sentence, not the code beside it', async (name) => {
    const text = await refused(name, answer({ error: 'CLOSED_BY_HOST', message: SENTENCE }));
    expect(text).toContain(SENTENCE);
    expect(text).not.toContain('CLOSED_BY_HOST');
  });

  it.each(Object.keys(CARDS))('%s: a code, a developer sentence, a raw page or a lost connection stays out of sight', async (name) => {
    for (const reply of [
      answer({ error: 'CLOSED_BY_HOST' }),
      answer({ message: 'CLOSED_BY_HOST', error: 'Valid booking token is required.' }),
      answer('<html><body>502 Bad Gateway</body></html>', 502),
      () => Promise.reject(new TypeError('Failed to fetch')),
    ] as Reply[]) {
      const text = await refused(name, reply);
      expect(text).not.toMatch(/CLOSED_BY_HOST|booking token|Bad Gateway|<html|Failed to fetch|HTTP|\b50[02]\b/i);
      cleanup();
    }
  });

  it('extend the stay: the reason the server sends with a 409', async () => {
    const text = await refused('extend the stay', answer({ available: false, reason: 'Those extra nights are already booked for this room.' }, 409));
    expect(text).toContain('Those extra nights are already booked for this room.');
  });
});

describe('a refused group enquiry', () => {
  afterEach(() => vi.unstubAllGlobals());
  const enquire = () =>
    submitGroupInquiry({ city: 'Goa', checkIn: '2026-12-20', checkOut: '2026-12-19', groupSize: 12, contactName: 'Asha', contactPhone: '9876543210' });

  it('says why, and never the HTTP name of the refusal', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'Check-out must be after check-in.' }), { status: 400 })));
    expect(await enquire()).toEqual({ ok: false, message: 'Check-out must be after check-in.' });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ title: 'Bad Request', status: 400 }), { status: 400 })));
    expect((await enquire()).message).not.toContain('Bad Request');
  });
});
