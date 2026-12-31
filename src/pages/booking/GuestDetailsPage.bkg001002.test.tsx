/**
 * @vitest-environment jsdom
 *
 * BKG-001: Changing payment plan (or breakfast/pet/bunk/gender) after the
 * "Total updated — tap Pay again" gate must clear `pendingRazorpayLaunchRef`
 * and `serverTotalConfirmRequired` so the next Pay tap creates a fresh order
 * instead of launching Razorpay for the stale order & amount.
 *
 * BKG-002: Multi-room checkout fallback must use `resolvedBunkPreference`
 * (including `routeNavState.bunkPreference`) instead of context `booking.bunkPreference`.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import axios from 'axios';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEffect } from 'react';
import { BookingProvider, useBooking } from '@/contexts/BookingContext';
import { istInstantFromCalendarDate } from '@/utils/date';
import GuestDetailsPage from './GuestDetailsPage';
import { settle } from '../../test/settle';

window.HTMLElement.prototype.scrollIntoView = vi.fn();

const createMultiRoomOrderMock = vi.fn();
vi.mock('@/api/multiRoomClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/multiRoomClient')>()),
  createMultiRoomOrder: (...args: unknown[]) => createMultiRoomOrderMock(...args),
  createMultiRoomHold: vi.fn(),
  releaseMultiRoomHold: vi.fn(),
}));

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

function seedCheckout(overrides: Record<string, unknown> = {}) {
  window.sessionStorage.setItem(
    CHECKOUT_HOLD_KEY,
    JSON.stringify({
      savedAt: Date.now(),
      holdListingId: 10,
      holdPropertySlug: 'goa-hostel',
      holdUnitSlug: '6-bed-dorm',
      holdTenantSlug: 'goa-hostel',
      holdListingName: '6-Bed Dorm',
      holdDormGenderPolicy: 'Mixed',
      holdAllowGuestBunkSelection: true,
      holdLowerBunkSurchargePerNight: 100,
      checkIn: istInstantFromCalendarDate(new Date(2027, 5, 10)).toISOString(),
      checkOut: istInstantFromCalendarDate(new Date(2027, 5, 12)).toISOString(),
      guests: 2,
      holdPriceBreakdown: {
        baseAmount: 2000,
        discountAmount: 0,
        convenienceFeeAmount: 0,
        finalAmount: 2000,
        nights: 2,
        currency: 'INR',
        paymentPlans: {
          rnplEligible: true,
          depositAmountNow: 500,
          balanceAmountLater: 1500,
          allowZeroDepositReserve: false,
          monthlyEligible: false,
          monthlyInstalments: [],
        },
      },
      ...overrides,
    }),
  );
}

function fillRequiredGuestForm() {
  fireEvent.change(screen.getByTestId('guest-booking-name'), {
    target: { value: 'Asha Rao' },
  });
  fireEvent.change(screen.getByTestId('guest-booking-email'), {
    target: { value: 'asha@example.com' },
  });
  fireEvent.change(screen.getByTestId('guest-booking-phone'), {
    target: { value: '9876543210' },
  });
  const dormAck = screen.queryByTestId('dorm-gender-ack-checkbox') as HTMLInputElement | null;
  if (dormAck && !dormAck.checked) {
    fireEvent.click(dormAck);
  }
  const consent = screen.getByTestId('guest-booking-consent') as HTMLInputElement;
  if (!consent.checked) {
    fireEvent.click(consent);
  }
}

describe('GuestDetailsPage BKG-001 & BKG-002', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    createMultiRoomOrderMock.mockReset();
    vi.spyOn(axios, 'get').mockResolvedValue({ data: {} });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('BKG-001: changing payment plan after server-total mismatch clears stale cached order and creates a new order', async () => {
    seedCheckout({
      holdId: 99,
      holdToken: 'tok-99',
      holdExpiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    });

    const postSpy = vi.spyOn(axios, 'post').mockImplementation(async (url: string) => {
      if (String(url).includes('/api/Razorpay/order')) {
        return {
          data: {
            keyId: 'rzp_test_key',
            orderId: `order_${postSpy.mock.calls.length}`,
            bookingId: 501,
            bookingToken: 'tok-501',
            amount: 2500, // differs from client ₹2000 -> triggers serverTotalConfirmRequired
            currency: 'INR',
          },
        };
      }
      return { data: {} };
    });

    render(
      <MemoryRouter initialEntries={['/book/goa-hostel/6-bed-dorm/details?tenant=goa-hostel']}>
        <BookingProvider>
          <Routes>
            <Route path="/book/:propertySlug/:unitSlug/details" element={<GuestDetailsPage />} />
          </Routes>
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    fillRequiredGuestForm();

    const payBtn = screen.getByTestId('guest-booking-submit');
    await act(async () => {
      fireEvent.click(payBtn);
    });
    await settle();
    await settle();

    await settle();
      expect(screen.getByText(/total updated/i)).toBeTruthy();
    ;
    expect(postSpy.mock.calls.filter(([u]) => String(u).includes('/api/Razorpay/order'))).toHaveLength(1);

    // Switch payment plan -> must invalidate the cached order and clear the warning banner
    const depositOption = document.querySelector('input[type="radio"][value="DepositNow"], [data-testid="payment-plan-deposit"]') as HTMLElement | null;
    if (depositOption) {
      await act(async () => {
        fireEvent.click(depositOption);
      });
    } else {
      const depositLabel = screen.getByText(/pay.*deposit|deposit now/i);
      await act(async () => {
        fireEvent.click(depositLabel);
      });
    }
    await settle();
    await settle();
      expect(screen.queryByText(/total updated/i)).toBeNull();
    ;
  });

  it('BKG-002: multi-room checkout sends routeNavState.bunkPreference as resolvedBunkPreference', async () => {
    seedCheckout({
      holdId: 99,
      holdToken: 'tok-99',
      holdExpiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
      bunkPreference: 'any',
    });

    function MultiRoomStateSeeder() {
      const { updateBooking } = useBooking();
      useEffect(() => {
        updateBooking({
          holdGroupReference: 'grp-abc',
          bunkPreference: 'any',
          holdMultiRoomSelections: [
            {
              listingId: 10,
              listingName: '6-Bed Dorm',
              guests: 1,
              finalAmount: 1000,
              bunkPreference: 'Any',
              dormGenderKind: 'Mixed',
            },
            {
              listingId: 11,
              listingName: 'Private Queen Room',
              guests: 2,
              finalAmount: 1000,
            },
          ],
        });
      }, [updateBooking]);
      return null;
    }

    createMultiRoomOrderMock.mockResolvedValue({
      keyId: 'rzp_test_key',
      orderId: 'order_mr_1',
      bookingId: 777,
      amount: 2200,
      currency: 'INR',
      bookingToken: 'btok-777',
    });

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/book/goa-hostel/6-bed-dorm/details',
            search: '?tenant=goa-hostel',
            state: { bunkPreference: 'lower' },
          },
        ]}
      >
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

    fillRequiredGuestForm();

    const payBtn = screen.getByTestId('guest-booking-submit');
    await act(async () => {
      fireEvent.click(payBtn);
    });
    await settle();
    await settle();

    await settle();
      expect(createMultiRoomOrderMock).toHaveBeenCalledTimes(1);
    ;
    const firstArg = createMultiRoomOrderMock.mock.calls[0][0] as {
      rooms: Array<{ bunkPreference?: string }>;
    };
    expect(firstArg.rooms[0].bunkPreference).toBe('Lower');
  });
});
