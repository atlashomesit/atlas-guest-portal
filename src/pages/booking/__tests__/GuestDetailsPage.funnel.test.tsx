/**
 * MKT-109: opening checkout details records one "BookingStarted" marketplace funnel event for the held listing.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingProvider } from '@/contexts/BookingContext';
import { istInstantFromCalendarDate } from '@/utils/date';
import { recordMarketplaceFunnelEvent } from '@/api/marketplaceFunnel';
import GuestDetailsPage from '../GuestDetailsPage';
import { settle } from '../../../test/settle';

window.HTMLElement.prototype.scrollIntoView = vi.fn();

vi.mock('@/api/marketplaceFunnel', () => ({
  recordMarketplaceFunnelEvent: vi.fn(async () => {}),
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

function bookingStartedCalls() {
  return vi
    .mocked(recordMarketplaceFunnelEvent)
    .mock.calls.filter((c) => (c[0] as { eventType?: string }).eventType === 'BookingStarted');
}

describe('GuestDetailsPage - MKT-109: BookingStarted funnel event on checkout details', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    vi.mocked(recordMarketplaceFunnelEvent).mockClear();
  });
  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('records exactly one BookingStarted for the held listing when checkout details opens', async () => {
    seedDraft();
    await renderPage();
    expect(screen.getByTestId('guest-booking-submit')).toBeTruthy();

    expect(bookingStartedCalls()).toHaveLength(1);
    expect(bookingStartedCalls()[0][0]).toEqual({ eventType: 'BookingStarted', listingId: 637 });
  });
});
