import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import axios from 'axios';
import { addDays, format } from 'date-fns';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingProvider } from '@/contexts/BookingContext';
import type { ListingCheckoutInfo } from '@/api/checkoutInfoClient';
import { _setTenantContextForTests } from '@/tenant/tenantContext';
import { _resetTenantResolutionForTests, setMarketplaceMode } from '@/tenant/tenantResolver';
import { getIstCalendarDate, istInstantFromCalendarDate } from '@/utils/date';
import { settle } from '@/test/settle';
import GuestDetailsPage from '../GuestDetailsPage';
import DayUseBookingCard from '@/components/booking/DayUseBookingCard';
import EmbedPage from '@/pages/EmbedPage';

vi.mock('@/lib/events', () => ({
  track: vi.fn(),
  TerminalCheckoutOutcomeEvents: {
    PaymentConfirmed: 'payment_confirmed',
    PaymentFailed: 'payment_failed',
    PaymentModalDismissed: 'payment_modal_dismissed',
    HoldExpiredDuringPayment: 'hold_expired_during_payment',
    ChargedUnconfirmed: 'charged_unconfirmed',
  },
}));

vi.mock('@/api/checkoutInfoClient', () => ({
  fetchListingCheckoutInfo: vi.fn(async (): Promise<ListingCheckoutInfo> => ({
    listingId: 637,
    hostName: 'My Villa',
    hasHouseRules: false,
    houseRulesText: null,
    houseRulesPdfUrl: null,
    houseRulesStructuredJson: null,
    hostWhatsAppDigits: '919876543210',
    hostPhoneDigits: '919876543210',
    bookingMode: 'ONLINE',
    onlinePaymentsAvailable: true,
  })),
}));

vi.mock('@/api/pricingClient', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  fetchGuestPriceBreakdown: async () => ({
    finalAmount: 5000,
    convenienceFeeAmount: 0,
    gstAmount: 0,
    gstPercent: 0,
    touristTaxAmount: 0,
  }),
  netChargeableRoomFare: () => 5000,
}));

window.HTMLElement.prototype.scrollIntoView = vi.fn();

const CHECKOUT_HOLD_KEY = 'atlas_guest_checkout_hold';

describe('GUEST-166: originHost forwarding across GuestDetailsPage, DayUseBookingCard, and EmbedPage', () => {
  const originalLocation = window.location;

  function setHostname(hostname: string, pathname = '/', search = '') {
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: {
        ...originalLocation,
        hostname,
        host: hostname,
        href: `https://${hostname}${pathname}${search}`,
        origin: `https://${hostname}`,
        pathname,
        search,
      } as unknown as Location,
    });
  }

  function seedGuestDetailsDraft(opts: {
    tenantSlug: string;
    holdBookingChannel?: 'marketplace' | null;
  }) {
    window.sessionStorage.setItem(
      CHECKOUT_HOLD_KEY,
      JSON.stringify({
        savedAt: Date.now(),
        holdListingId: 637,
        holdPropertySlug: opts.tenantSlug,
        holdUnitSlug: 'villa-1',
        holdTenantSlug: opts.tenantSlug,
        holdListingName: 'Villa 1',
        holdBookingChannel: opts.holdBookingChannel ?? null,
        holdPriceBreakdown: {
          baseAmount: 8000,
          discountAmount: 0,
          convenienceFeeAmount: 0,
          finalAmount: 8000,
          nights: 2,
          currency: 'INR',
        },
        checkIn: istInstantFromCalendarDate(new Date(2027, 5, 20)).toISOString(),
        checkOut: istInstantFromCalendarDate(new Date(2027, 5, 22)).toISOString(),
        guests: 2,
      }),
    );
  }

  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    _resetTenantResolutionForTests();
    _setTenantContextForTests({
      slug: 'my-villa',
      name: 'My Villa',
      bookingMode: 'ONLINE',
      paymentProvider: 'RAZORPAY',
    });

    class MockRazorpay {
      on() {}
      open() {}
    }
    (window as unknown as { Razorpay: unknown }).Razorpay = MockRazorpay;
    vi.spyOn(axios, 'get').mockResolvedValue({ data: {} } as never);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } })),
    );
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: originalLocation,
    });
    window.sessionStorage.clear();
    window.localStorage.clear();
    _resetTenantResolutionForTests();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete (window as { Razorpay?: unknown }).Razorpay;
  });

  it('forwards normalized custom-domain originHost on both init-hold and final-charge POST /api/Razorpay/order', async () => {
    setHostname('WWW.MyVilla.in.');
    seedGuestDetailsDraft({ tenantSlug: 'my-villa' });

    const postSpy = vi.spyOn(axios, 'post').mockImplementation((async (_url: string, body: unknown) => {
      const b = body as { guestInfo?: unknown };
      if (!b.guestInfo) {
        return {
          data: {
            holdId: 8801,
            holdExpiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
            prepToken: 'prep-8801',
            finalAmount: 8000,
          },
        };
      }
      return {
        data: {
          keyId: 'rzp_test_custom',
          orderId: 'order_custom_1',
          bookingId: 8801,
          bookingToken: 'tok_custom_1',
          amount: 8000,
        },
      };
    }) as never);

    render(
      <MemoryRouter initialEntries={['/book/my-villa/villa-1/details']}>
        <BookingProvider>
          <Routes>
            <Route path="/book/:propertySlug/:unitSlug/details" element={<GuestDetailsPage />} />
          </Routes>
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    fireEvent.change(screen.getByTestId('guest-booking-name'), { target: { value: 'Priya Nair' } });
    fireEvent.change(screen.getByTestId('guest-booking-email'), { target: { value: 'priya@example.com' } });
    fireEvent.change(screen.getByTestId('guest-booking-phone'), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByTestId('guest-booking-consent'));

    await act(async () => {
      fireEvent.click(screen.getByTestId('guest-booking-submit'));
    });
    await settle();

    const orderCalls = postSpy.mock.calls.filter(([url]) => String(url).includes('/api/Razorpay/order'));
    expect(orderCalls).toHaveLength(2);

    const initHoldBody = orderCalls[0][1] as { originHost?: string; bookingDraft?: { originHost?: string } };
    const finalOrderBody = orderCalls[1][1] as { originHost?: string; bookingDraft?: { originHost?: string } };

    expect(initHoldBody.originHost).toBe('myvilla.in');
    expect(initHoldBody.bookingDraft?.originHost).toBe('myvilla.in');
    expect(finalOrderBody.originHost).toBe('myvilla.in');
    expect(finalOrderBody.bookingDraft?.originHost).toBe('myvilla.in');
  });

  it('forwards normalized marketplace originHost (atlastays.com) on both init-hold and final-charge POST /api/Razorpay/order', async () => {
    setHostname('www.atlastays.com', '/book/my-villa/villa-1/details', '?tenant=my-villa&brand=atlastays');
    setMarketplaceMode(true);
    seedGuestDetailsDraft({ tenantSlug: 'my-villa', holdBookingChannel: 'marketplace' });

    const postSpy = vi.spyOn(axios, 'post').mockImplementation((async (_url: string, body: unknown) => {
      const b = body as { guestInfo?: unknown };
      if (!b.guestInfo) {
        return {
          data: {
            holdId: 8802,
            holdExpiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
            prepToken: 'prep-8802',
            finalAmount: 8000,
          },
        };
      }
      return {
        data: {
          keyId: 'rzp_test_mkt',
          orderId: 'order_mkt_2',
          bookingId: 8802,
          bookingToken: 'tok_mkt_2',
          amount: 8000,
        },
      };
    }) as never);

    render(
      <MemoryRouter initialEntries={['/book/my-villa/villa-1/details?tenant=my-villa&brand=atlastays']}>
        <BookingProvider>
          <Routes>
            <Route path="/book/:propertySlug/:unitSlug/details" element={<GuestDetailsPage />} />
          </Routes>
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    fireEvent.change(screen.getByTestId('guest-booking-name'), { target: { value: 'Karan Mehta' } });
    fireEvent.change(screen.getByTestId('guest-booking-email'), { target: { value: 'karan@example.com' } });
    fireEvent.change(screen.getByTestId('guest-booking-phone'), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByTestId('guest-booking-consent'));

    await act(async () => {
      fireEvent.click(screen.getByTestId('guest-booking-submit'));
    });
    await settle();

    const orderCalls = postSpy.mock.calls.filter(([url]) => String(url).includes('/api/Razorpay/order'));
    expect(orderCalls).toHaveLength(2);

    const initHoldBody = orderCalls[0][1] as { originHost?: string; bookingDraft?: { originHost?: string } };
    const finalOrderBody = orderCalls[1][1] as { originHost?: string; bookingDraft?: { originHost?: string } };

    expect(initHoldBody.originHost).toBe('atlastays.com');
    expect(initHoldBody.bookingDraft?.originHost).toBe('atlastays.com');
    expect(finalOrderBody.originHost).toBe('atlastays.com');
    expect(finalOrderBody.bookingDraft?.originHost).toBe('atlastays.com');
  });

  it('forwards normalized originHost on DayUseBookingCard POST /api/public/bookings/day-use', async () => {
    setHostname('www.CityHotel.in.');
    const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/day-use/availability')) {
        return new Response(
          JSON.stringify({
            listingId: 40,
            date: '2027-06-22',
            dayUseEnabled: true,
            dayUseMinHours: 3,
            dayUseHourlyRate: 600,
            availableSlots: [{ startHour: 11, endHour: 14, hours: 3, availableRooms: 1, rateInr: 1800 }],
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          bookingId: 777,
          totalAmount: 1800,
          payUrl: '/pay/tok-dayuse-777',
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchSpy);

    const onNavigateToPay = vi.fn();
    render(
      <DayUseBookingCard
        listingId={40}
        listingName="Executive Suite"
        initialDate="2027-06-22"
        onNavigateToPay={onNavigateToPay}
      />,
    );
    await settle();

    fireEvent.change(screen.getByTestId('guest-day-use-name'), { target: { value: 'Ananya' } });
    fireEvent.change(screen.getByTestId('guest-day-use-phone'), { target: { value: '+919900011223' } });
    fireEvent.click(screen.getByTestId('guest-day-use-pay-btn'));
    await settle();

    const dayUseCall = fetchSpy.mock.calls.find(([u]) => String(u).includes('/api/public/bookings/day-use'));
    expect(dayUseCall).toBeTruthy();
    const body = JSON.parse(String((dayUseCall![1] as RequestInit).body)) as { originHost?: string };
    expect(body.originHost).toBe('cityhotel.in');
  });

  it('forwards normalized originHost on EmbedPage init-hold and final-charge POST /api/Razorpay/order', async () => {
    setHostname('www.ResortEmbed.com.');
    const today = getIstCalendarDate();
    const checkIn = addDays(today, 2);
    const checkOut = addDays(today, 3);

    const orderBodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.includes('/availability-calendar')) {
          return new Response(JSON.stringify([{ date: format(checkIn, 'yyyy-MM-dd'), status: 'Available' }]), { status: 200 });
        }
        if (url.includes('/api/Razorpay/order')) {
          const parsed = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
          orderBodies.push(parsed);
          if (parsed.holdId) {
            return new Response(
              JSON.stringify({ keyId: 'k', orderId: 'o', amount: 5000, currency: 'INR', bookingId: 42, bookingToken: null }),
              { status: 200 },
            );
          }
          return new Response(JSON.stringify({ holdId: 1, holdExpiresAt: '2099-01-01T00:00:00Z', prepToken: 't' }), { status: 200 });
        }
        return new Response(
          JSON.stringify({
            tenantId: 1,
            tenantSlug: 'resort',
            tenantName: 'Resort',
            isLiveEligible: true,
            publishedListingsCount: 1,
            listings: [{ id: 1, name: 'Studio', propertyId: 1, propertyName: 'Beach House', maxGuests: 4, baseNightlyRate: 5000 }],
          }),
          { status: 200 },
        );
      }),
    );

    render(
      <MemoryRouter initialEntries={['/embed/resort']}>
        <Routes>
          <Route path="/embed/:embedKey" element={<EmbedPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    fireEvent.change(screen.getByLabelText('Check-in'), { target: { value: format(checkIn, 'yyyy-MM-dd') } });
    fireEvent.change(screen.getByLabelText('Check-out'), { target: { value: format(checkOut, 'yyyy-MM-dd') } });
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Check pricing' }));
    await settle();

    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Ada Guest' } });
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'ada@example.test' } });
    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: '9999999999' } });
    fireEvent.click(screen.getByTestId('embed-dpdp-consent'));
    fireEvent.click(screen.getByRole('button', { name: 'Pay & book' }));
    await settle();

    expect(orderBodies).toHaveLength(2);
    expect(orderBodies[0].originHost).toBe('resortembed.com');
    expect((orderBodies[0].bookingDraft as Record<string, unknown>)?.originHost).toBe('resortembed.com');
    expect(orderBodies[1].originHost).toBe('resortembed.com');
  });
});
