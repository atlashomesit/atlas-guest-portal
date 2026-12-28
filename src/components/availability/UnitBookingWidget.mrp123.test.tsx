import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { addDays } from 'date-fns';
import { toISODate } from '@/utils/dateRange';
import { getIstStartOfDay, istInstantFromCalendarDate } from '@/utils/date';
import { BookingProvider } from '@/contexts/BookingContext';
import { CurrencyProvider } from '@/contexts/CurrencyContext';
import { settle } from '@/test/settle';

window.HTMLElement.prototype.scrollIntoView = vi.fn();

const mocks = vi.hoisted(() => ({
  fetchCalendarPricing: vi.fn(),
  fetchGuestGstBreakdown: vi.fn(),
  fetchGuestPriceBreakdown: vi.fn(),
  fetchPublicListingRatePlans: vi.fn(),
}));

vi.mock('@/runtime-config', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  hasRuntimeConfig: () => true,
}));
vi.mock('@/tenant/tenantContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/tenant/tenantContext')>()),
  getTenantContext: () => ({ slug: 'atlas', name: 'Atlastays', paymentProvider: 'RAZORPAY', bookingMode: 'ONLINE' }),
}));
vi.mock('@/api/client', () => ({
  buildApiUrl: (path: string) => `http://localhost:5120${path}`,
  getApiHeaders: () => ({}),
  getOrderRequestHeaders: () => ({}),
}));
vi.mock('@/api/availabilityCalendarClient', () => ({
  dedupedAvailabilityCalendarFetch: async () =>
    new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } }),
}));
vi.mock('@/api/pricingClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/pricingClient')>();
  return {
    ...actual,
    fetchCalendarPricing: mocks.fetchCalendarPricing,
    fetchGuestGstBreakdown: mocks.fetchGuestGstBreakdown,
    fetchGuestPriceBreakdown: mocks.fetchGuestPriceBreakdown,
    fetchPublicListingRatePlans: mocks.fetchPublicListingRatePlans,
  };
});
vi.mock('@/api/listingClient', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  fetchPublicListings: async () => [],
}));
vi.mock('@/api/checkoutInfoClient', () => ({
  fetchListingCheckoutInfo: vi.fn(async () => ({
    listingId: 10,
    hostName: 'Atlas homes',
    hasHouseRules: false,
    houseRulesText: null,
    houseRulesPdfUrl: null,
    houseRulesStructuredJson: null,
    hostWhatsAppDigits: '917032493290',
    hostPhoneDigits: '917032493290',
    bookingMode: 'ONLINE',
    onlinePaymentsAvailable: true,
  })),
}));
vi.mock('@/contexts/ListingPhotosContext', () => ({
  useListingPhotosFromApi: () => ({ getUrlsForListingId: () => undefined }),
}));
vi.mock('@/hooks/useDailyPricingSummary', () => ({
  useDailyPricingSummary: () => ({ data: null, loading: false, error: null, getListingPricing: () => null }),
}));
vi.mock('@/components/FomoBar', () => ({ default: () => null }));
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
vi.mock('./AtlasBookingCalendar', () => ({ AtlasBookingCalendar: () => null }));

import UnitBookingWidget from './UnitBookingWidget';
import GuestDetailsPage from '@/pages/booking/GuestDetailsPage';

describe('MRP-123 — Per-rate-plan stacking rules, discount notes & promo-ineligible checkout notice', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
    mocks.fetchCalendarPricing.mockResolvedValue({ dateToPrice: new Map<string, number>(), convenienceFeePercent: 0 });
    mocks.fetchGuestGstBreakdown.mockResolvedValue(null);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('maps stacking booleans and promoCodeIneligibleReason in pricingClient', async () => {
    const actualPricing = await vi.importActual<typeof import('@/api/pricingClient')>('@/api/pricingClient');

    const mapped = actualPricing.mapGuestPriceBreakdown({
      baseAmount: 7200,
      discountAmount: 0,
      losDiscountAmount: 500,
      repeatGuestDiscountAmount: 200,
      allowPromoCodeStacking: false,
      promoCodeIneligibleReason: 'Promo codes cannot be combined with this discounted rate plan.',
      finalAmount: 7560,
    });

    expect(mapped.allowPromoCodeStacking).toBe(false);
    expect(mapped.promoCodeIneligibleReason).toBe('Promo codes cannot be combined with this discounted rate plan.');

    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([
      {
        id: 601,
        listingId: 10,
        name: 'Flash Deal',
        isDefault: false,
        sortOrder: 1,
        baseNightlyRate: 4000,
        effectiveNightlyRate: 3400,
        totalStayAmount: 6800,
        guests: 2,
        cancellationPolicy: 'NonRefundable',
        cancellationSummary: 'Non-refundable',
        mealPlanCode: 'EP',
        mealPlanLabel: 'Room Only',
        isDerived: true,
        allowPromoCodeStacking: false,
        allowLosStacking: false,
        allowRepeatGuestStacking: true,
      },
    ]), { status: 200, headers: { 'content-type': 'application/json' } })));

    const plans = await actualPricing.fetchPublicListingRatePlans(10);
    expect(plans[0].allowPromoCodeStacking).toBe(false);
    expect(plans[0].allowLosStacking).toBe(false);
    expect(plans[0].allowRepeatGuestStacking).toBe(true);
  });

  it('renders stacking rule badges on rate-plan cards, included savings notes, and promo-ineligible checkout notice in UnitBookingWidget', async () => {
    const start = addDays(getIstStartOfDay(new Date()), 14);
    const end = addDays(start, 3);
    window.localStorage.setItem(
      'atlasHeroSearch',
      JSON.stringify({ checkIn: toISODate(start), checkOut: toISODate(end), guests: 2, datesChosen: true }),
    );

    mocks.fetchGuestPriceBreakdown.mockResolvedValue({
      baseAmount: 9000,
      discountAmount: 0,
      losDiscountAmount: 600,
      lastMinuteDiscountAmount: 0,
      repeatGuestDiscountAmount: 300,
      longStayDiscountAmount: 0,
      convenienceFeeAmount: 0,
      convenienceFeePercent: 0,
      touristTaxAmount: 0,
      gstPercent: 5,
      gstAmount: 450,
      finalAmount: 9450,
      allowPromoCodeStacking: false,
      promoCodeIneligibleReason: 'Promo codes cannot be combined with this discounted rate plan.',
    });

    mocks.fetchPublicListingRatePlans.mockResolvedValue([
      {
        id: 701,
        listingId: 10,
        name: 'Standard BAR',
        isDefault: true,
        sortOrder: 0,
        baseNightlyRate: 4000,
        effectiveNightlyRate: 4000,
        totalStayAmount: 12000,
        guests: 2,
        cancellationPolicy: 'Flexible',
        cancellationSummary: 'Free cancellation',
        refundFreeUntilUtc: null,
        mealPlanCode: 'EP',
        mealPlanLabel: 'Room Only',
        isDerived: false,
        guestQuote: null,
        allowPromoCodeStacking: true,
        allowLosStacking: true,
        allowRepeatGuestStacking: true,
      },
      {
        id: 702,
        listingId: 10,
        name: 'Flash Saver',
        publicTitle: 'Flash Saver Deal',
        isDefault: false,
        sortOrder: 1,
        baseNightlyRate: 4000,
        effectiveNightlyRate: 3000,
        totalStayAmount: 9000,
        guests: 2,
        cancellationPolicy: 'NonRefundable',
        cancellationSummary: 'Non-refundable',
        refundFreeUntilUtc: null,
        mealPlanCode: 'EP',
        mealPlanLabel: 'Room Only',
        isDerived: true,
        guestQuote: null,
        allowPromoCodeStacking: false,
        allowLosStacking: false,
        allowRepeatGuestStacking: false,
      },
    ]);

    await act(async () => {
      render(
        <MemoryRouter>
          <BookingProvider>
            <UnitBookingWidget listingId={10} propertyId={1} listingName="Villa" propertySlug="villa" unitSlug="10" />
          </BookingProvider>
        </MemoryRouter>,
      );
    });
    await settle();
    await settle();

    // Default BAR (all stacking true) shows no stacking-exclusion pills
    expect(screen.queryByTestId('rate-plan-stacking-rules-701')).toBeNull();

    // Non-stackable Flash Saver card displays clear plain-English stacking rule pills
    const rulesEl = screen.getByTestId('rate-plan-stacking-rules-702');
    expect(rulesEl.textContent).toContain('Promo codes excluded');
    expect(rulesEl.textContent).toContain('Long-stay discounts excluded');
    expect(rulesEl.textContent).toContain('Repeat-guest discount excluded');

    // Included savings breakdown note appears transparently without distorting Total
    const savingsEl = screen.getByTestId('bw-included-discounts-summary');
    expect(savingsEl.textContent).toContain('long-stay discount');
    expect(savingsEl.textContent).toContain('repeat-guest discount');

    // Selecting the non-stackable plan shows clear promo-ineligible notice
    await act(async () => {
      fireEvent.click(screen.getByTestId('bw-rate-plan-option-702'));
    });
    await settle();

    const ineligible = screen.getByTestId('bw-promo-stacking-ineligible');
    expect(ineligible).toHaveTextContent('Promo codes cannot be combined with this discounted rate plan.');
  });

  it('disables promo code entry and displays the plain-English stacking reason on GuestDetailsPage when allowPromoCodeStacking is false', async () => {
    window.sessionStorage.setItem(
      'atlas_guest_checkout_hold',
      JSON.stringify({
        savedAt: Date.now(),
        holdListingId: 10,
        holdPropertySlug: 'villa',
        holdUnitSlug: '10',
        holdTenantSlug: 'atlas',
        holdListingName: 'Villa',
        holdPriceBreakdown: {
          baseAmount: 9000,
          discountAmount: 0,
          convenienceFeeAmount: 0,
          finalAmount: 9450,
          nights: 3,
          currency: 'INR',
          allowPromoCodeStacking: false,
          promoCodeIneligibleReason: 'Promo codes cannot be combined with this discounted rate plan.',
        },
        checkIn: istInstantFromCalendarDate(new Date(2027, 4, 10)).toISOString(),
        checkOut: istInstantFromCalendarDate(new Date(2027, 4, 13)).toISOString(),
        guests: 2,
      }),
    );

    render(
      <MemoryRouter initialEntries={['/book/villa/10/details']}>
        <CurrencyProvider>
          <BookingProvider>
            <GuestDetailsPage />
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    expect(screen.getByTestId('checkout-promo-ineligible-pill')).toHaveTextContent('Not eligible');
    expect(screen.getByTestId('checkout-promo-ineligible-reason')).toHaveTextContent(
      'Promo codes cannot be combined with this discounted rate plan.',
    );
    expect(screen.getByTestId('guest-booking-promo')).toBeDisabled();
  });
});
