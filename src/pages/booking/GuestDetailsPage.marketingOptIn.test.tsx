/**
 * NOTIF-151: the "booking updates on WhatsApp" tick must NOT sign the guest up for marketing. Only the separate offers box
 * sets `guestInfo.marketingWhatsAppOptIn` (and `guestPurposeConsents.marketing`).
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import axios from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingProvider } from '@/contexts/BookingContext';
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

vi.mock('@/tenant/displayBrand', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getGuestDataProcessingEntityName: () => 'Grove & Co',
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
    hostWhatsAppDigits: '919123456789',
    hostPhoneDigits: '919123456780',
    bookingMode: 'ONLINE',
    onlinePaymentsAvailable: true,
    securityDepositAmount: null,
  })),
}));

const CHECKOUT_HOLD_KEY = 'atlas_guest_checkout_hold';

function seedDraft() {
  window.sessionStorage.setItem(
    CHECKOUT_HOLD_KEY,
    JSON.stringify({
      savedAt: Date.now(),
      holdListingId: 637,
      holdPropertySlug: 'grove-co',
      holdUnitSlug: 'penthouse',
      holdTenantSlug: 'grove-and-co',
      holdListingName: 'Penthouse Suite',
      holdPriceBreakdown: { baseAmount: 5000, discountAmount: 0, convenienceFeeAmount: 150, finalAmount: 5150, nights: 1, currency: 'INR' },
      checkIn: istInstantFromCalendarDate(new Date(2026, 9, 20)).toISOString(),
      checkOut: istInstantFromCalendarDate(new Date(2026, 9, 21)).toISOString(),
      guests: 2,
    }),
  );
}

async function renderPage() {
  render(
    <MemoryRouter initialEntries={['/book/grove-co/penthouse/details?tenant=grove-and-co']}>
      <BookingProvider>
        <GuestDetailsPage />
      </BookingProvider>
    </MemoryRouter>,
  );
  await settle();
  await settle();
}

function fillDetails() {
  fireEvent.change(screen.getByTestId('guest-booking-name'), { target: { value: 'Rohan Sharma' } });
  fireEvent.change(screen.getByTestId('guest-booking-email'), { target: { value: 'rohan@example.com' } });
  fireEvent.change(screen.getByTestId('guest-booking-phone'), { target: { value: '9876543210' } });
}

function mockCheckoutPosts() {
  class MockRazorpay {
    on() {}
    open() {}
    close() {}
  }
  window.Razorpay = MockRazorpay as unknown as typeof window.Razorpay;
  return vi.spyOn(axios, 'post').mockImplementation((async (_url: string, body: unknown) => {
    if (!(body as { guestInfo?: unknown }).guestInfo) {
      return { data: { holdId: 9001, holdExpiresAt: new Date(Date.now() + 10 * 60_000).toISOString(), prepToken: 'prep-9001', finalAmount: 5150 } };
    }
    return { data: { keyId: 'rzp_test_x', orderId: 'order_x', bookingId: 9001, bookingToken: 'tok', amount: 5150 } };
  }) as never);
}

type ChargeBody = { guestInfo?: unknown; guestPurposeConsents?: Record<string, boolean> };
function chargeBody(post: ReturnType<typeof mockCheckoutPosts>): ChargeBody | undefined {
  return post.mock.calls.map((c) => c[1] as ChargeBody).find((b) => b.guestInfo);
}

async function pay() {
  await act(async () => {
    fireEvent.click(screen.getByTestId('guest-booking-submit'));
  });
  await settle();
  await settle();
}

describe('GuestDetailsPage - NOTIF-151: booking-updates tick is not a marketing opt-in', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    window.localStorage.clear();
    delete (window as { Razorpay?: unknown }).Razorpay;
    vi.restoreAllMocks();
  });

  it('ticking only booking updates posts marketingWhatsAppOptIn: false', async () => {
    seedDraft();
    await renderPage();
    const post = mockCheckoutPosts();
    fillDetails();
    fireEvent.click(screen.getByTestId('guest-booking-whatsapp-consent'));
    fireEvent.click(screen.getByTestId('guest-booking-consent'));
    await pay();
    const body = chargeBody(post) as { guestInfo: { marketingWhatsAppOptIn: boolean }; guestPurposeConsents: Record<string, boolean> };
    expect(body).toBeTruthy();
    expect(body.guestInfo.marketingWhatsAppOptIn).toBe(false);
    expect(body.guestPurposeConsents.transactional_whatsapp).toBe(true);
    expect(body.guestPurposeConsents.marketing).toBe(false);
  });

  it('ticking the offers box posts marketingWhatsAppOptIn: true', async () => {
    seedDraft();
    await renderPage();
    const post = mockCheckoutPosts();
    fillDetails();
    fireEvent.click(screen.getByTestId('guest-booking-marketing-consent'));
    fireEvent.click(screen.getByTestId('guest-booking-consent'));
    await pay();
    const body = chargeBody(post) as { guestInfo: { marketingWhatsAppOptIn: boolean } };
    expect(body.guestInfo.marketingWhatsAppOptIn).toBe(true);
  });
});
