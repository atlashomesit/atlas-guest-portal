/**
 * @vitest-environment jsdom
 *
 * HSL-117: GuestDetailsPage forwards dormGenderKind in both init-hold and final-charge
 * POST /api/Razorpay/order bookingDraft payloads.
 */
import { useEffect } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import axios from 'axios';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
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
  getTenantContext: () => ({
    slug: 'goa-hostel',
    name: 'Goa Hostel',
    paymentProvider: 'RAZORPAY',
    bookingMode: 'ONLINE',
  }),
}));
vi.mock('@/api/checkoutInfoClient', () => ({
  fetchListingCheckoutInfo: vi.fn(async () => ({
    listingId: 10,
    hostName: 'Goa Hostel',
    hasHouseRules: false,
    houseRulesText: null,
    houseRulesPdfUrl: null,
    houseRulesStructuredJson: null,
    hostWhatsAppDigits: '919123456789',
    hostPhoneDigits: '919123456780',
    bookingMode: 'ONLINE',
    onlinePaymentsAvailable: true,
  })),
}));

const CHECKOUT_HOLD_KEY = 'atlas_guest_checkout_hold';
const FUTURE = () => new Date(Date.now() + 10 * 60_000).toISOString();

describe('HSL-117 - GuestDetailsPage forwards dormGenderKind on init-hold and order', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    class MockRazorpay {
      on() {}
      open() {}
      close() {}
    }
    window.Razorpay = MockRazorpay as unknown as typeof window.Razorpay;
    window.sessionStorage.setItem(
      CHECKOUT_HOLD_KEY,
      JSON.stringify({
        savedAt: Date.now(),
        holdListingId: 10,
        holdPropertySlug: 'goa-hostel',
        holdUnitSlug: '6-bed-flex-dorm',
        holdTenantSlug: 'goa-hostel',
        holdListingName: '6-Bed Flex Dorm',
        holdDormGenderPolicy: 'FemaleOnly',
        dormGenderKind: 'FemaleOnly',
        holdPriceBreakdown: {
          baseAmount: 1200,
          discountAmount: 0,
          convenienceFeeAmount: 0,
          finalAmount: 1200,
          nights: 2,
          currency: 'INR',
        },
        checkIn: istInstantFromCalendarDate(new Date(2027, 4, 10)).toISOString(),
        checkOut: istInstantFromCalendarDate(new Date(2027, 4, 12)).toISOString(),
        guests: 1,
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
    delete (window as { Razorpay?: unknown }).Razorpay;
  });

  it('sends dormGenderKind=FemaleOnly in both init-hold and final-charge order requests', async () => {
    const post = vi.spyOn(axios, 'post').mockImplementation((async (_url: string, body: unknown) => {
      const b = body as { guestInfo?: unknown };
      if (!b.guestInfo) {
        return { data: { holdId: 8801, holdExpiresAt: FUTURE(), prepToken: 'prep-8801', finalAmount: 1200 } };
      }
      return {
        data: {
          keyId: 'rzp_test_hsl117',
          orderId: 'order_hsl117',
          bookingId: 8801,
          bookingToken: 'tok-8801',
          amount: 1200,
          provider: null,
        },
      };
    }) as never);

    render(
      <MemoryRouter initialEntries={['/book/goa-hostel/6-bed-flex-dorm/details?tenant=goa-hostel']}>
        <BookingProvider>
          <Routes>
            <Route path="/book/:propertySlug/:unitSlug/details" element={<GuestDetailsPage />} />
          </Routes>
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    fireEvent.change(screen.getByTestId('guest-booking-name'), { target: { value: 'Meera Nair' } });
    fireEvent.change(screen.getByTestId('guest-booking-email'), { target: { value: 'meera@example.com' } });
    fireEvent.change(screen.getByTestId('guest-booking-phone'), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByTestId('dorm-gender-ack-checkbox'));
    fireEvent.click(screen.getByTestId('guest-booking-consent'));

    await act(async () => {
      fireEvent.click(screen.getByTestId('guest-booking-submit'));
    });
    await settle();
    await settle();

    const orderCalls = post.mock.calls.filter(([url]) => String(url).includes('/api/Razorpay/order'));
    expect(orderCalls.length).toBeGreaterThanOrEqual(2);
    const initHoldBody = orderCalls[0][1] as { bookingDraft?: { dormGenderKind?: string } };
    const finalChargeBody = orderCalls[1][1] as { bookingDraft?: { dormGenderKind?: string } };
    expect(initHoldBody.bookingDraft?.dormGenderKind).toBe('FemaleOnly');
    expect(finalChargeBody.bookingDraft?.dormGenderKind).toBe('FemaleOnly');
  });

  it('does not force booking.dormGenderKind onto non-flexible rooms in a multi-room cart when r.dormGenderKind is omitted', async () => {
    const capturedBodies: Array<{ rooms?: Array<{ listingId: number; dormGenderKind?: string }> }> = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/Razorpay/multi-room-order')) {
        capturedBodies.push(JSON.parse(String(init?.body ?? '{}')));
        return new Response(
          JSON.stringify({
            keyId: 'rzp_test_mr117',
            orderId: 'order_mr117',
            groupReference: 'MR-GRP-117',
            bookingIds: [901, 902],
            amountInr: 4200,
            amountPaise: 420000,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as never);

    function MultiRoomStateSeeder() {
      const { updateBooking } = useBooking();
      useEffect(() => {
        updateBooking({
          holdGroupReference: 'MR-GRP-117',
          dormGenderKind: 'FemaleOnly',
          holdDormGenderPolicy: 'FemaleOnly',
          holdMultiRoomSelections: [
            {
              listingId: 10,
              listingName: '6-Bed Flex Dorm',
              guests: 1,
              finalAmount: 1200,
              dormGenderKind: 'FemaleOnly',
            },
            {
              listingId: 11,
              listingName: 'Private Queen Room',
              guests: 2,
              finalAmount: 3000,
            },
          ],
        });
      }, [updateBooking]);
      return null;
    }

    render(
      <MemoryRouter initialEntries={['/book/goa-hostel/6-bed-flex-dorm/details?tenant=goa-hostel']}>
        <BookingProvider>
          <MultiRoomStateSeeder />
          <Routes>
            <Route path="/book/:propertySlug/:unitSlug/details" element={<GuestDetailsPage />} />
          </Routes>
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    fireEvent.change(screen.getByTestId('guest-booking-name'), { target: { value: 'Meera Nair' } });
    fireEvent.change(screen.getByTestId('guest-booking-email'), { target: { value: 'meera@example.com' } });
    fireEvent.change(screen.getByTestId('guest-booking-phone'), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByTestId('dorm-gender-ack-checkbox'));
    fireEvent.click(screen.getByTestId('guest-booking-consent'));

    await act(async () => {
      fireEvent.click(screen.getByTestId('guest-booking-submit'));
    });
    await settle();
    await settle();

    expect(fetchSpy).toHaveBeenCalled();
    expect(capturedBodies).toHaveLength(1);
    const rooms = capturedBodies[0].rooms ?? [];
    expect(rooms).toHaveLength(2);
    expect(rooms.find((r) => r.listingId === 10)?.dormGenderKind).toBe('FemaleOnly');
    expect(rooms.find((r) => r.listingId === 11)?.dormGenderKind).toBeUndefined();
  });
});
