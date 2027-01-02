/**
 * GUEST-211: End-to-end money-words regression guard for a switched-on Atlastays host
 * (`paymentCollectedBy === 'ATLASTAYS'` on atlastays.com / ?brand=atlastays).
 *
 * Verifies:
 *  1. Property page, Offers page, Checkout page, DirectBookingTrustCallout, and Footer TrustBanner
 *     render zero "pay the host directly" / "no middlemen" / "zero OTA commission" / "Book direct with the host"
 *     leaks when the guest pays Atlastays, and instead state "You pay on atlastays.com. Your host is paid after your stay."
 *  2. Host-own-website and HOST_DIRECT listings keep their existing direct-booking wording untouched.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Suspense } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingProvider } from '@/contexts/BookingContext';
import { istInstantFromCalendarDate } from '@/utils/date';
import {
  _clearListingTenantCacheForTests,
  _setListingTenantContextForTests,
  _setTenantContextForTests,
} from '@/tenant/tenantContext';
import { _resetTenantResolutionForTests, setMarketplaceMode } from '@/tenant/tenantResolver';
import { settle } from '../test/settle';

window.HTMLElement.prototype.scrollIntoView = vi.fn();

const ATLASTAYS_MONEY_COPY = 'You pay on atlastays.com. Your host is paid after your stay.';
const FORBIDDEN_HOST_DIRECT_RE =
  /pay(s|ing)? (the |your )?host,? directly|paid directly to (the |your )?host|no middlem[ae]n|middle-man|zero (ota |platform )?commission|0% (ota )?commission|direct to (the )?(owner|host)|direct booking · no ota fees|direct booking · secure payment|direct booking with the host|book direct with the host/i;

const stateMocks = vi.hoisted(() => ({
  checkoutInfo: null as Record<string, unknown> | null,
  feePercent: 0 as number | null,
  unitWidgetCalls: [] as Array<Record<string, unknown>>,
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

vi.mock('@/api/checkoutInfoClient', () => ({
  fetchListingCheckoutInfo: vi.fn(async () => stateMocks.checkoutInfo),
}));

vi.mock('@/hooks/useTenantProcessingFee', () => ({
  useTenantProcessingFee: () => stateMocks.feePercent,
}));

vi.mock('@/hooks/useAdvertisedPromoActive', () => ({
  useAdvertisedPromoActive: () => 'inactive',
}));

vi.mock('@/hooks/useAbSuggest', () => ({
  useAbSuggest: () => ({ status: 'none' }),
}));

vi.mock('@/components/availability/UnitBookingWidget', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    stateMocks.unitWidgetCalls.push(props);
    return (
      <div
        data-testid="mock-unit-booking-widget"
        data-paid-on-atlastays={String(Boolean(props.paidOnAtlastays))}
      >
        UnitBookingWidget
      </div>
    );
  },
}));

vi.mock('@/components/AvailabilityCalendar', () => ({
  __esModule: true,
  default: () => <div>Availability Calendar</div>,
}));

vi.mock('@/components/GuestAssistant', () => ({
  __esModule: true,
  default: () => <div>Guest Assistant</div>,
}));

vi.mock('@/utils/analytics', () => ({ trackEvent: vi.fn() }));
vi.mock('@/utils/pricing', () => ({
  calculateNightlyPrice: vi.fn(() => ({ finalNightlyPrice: 3330 })),
  inferUnitType: vi.fn(() => 'villa'),
}));
vi.mock('@fancyapps/ui', () => ({
  Fancybox: { bind: vi.fn(), destroy: vi.fn(), show: vi.fn() },
}));

const LIST_ROW = {
  id: 676,
  listingId: 676,
  propertyName: 'Grove Estate',
  property_name: 'The Estate by Grove & Co.',
  property_location: 'Coorg, Karnataka',
  property_img: ['https://cdn.example.com/grove1.jpg'],
  property_amenities: [],
  property_description: 'Private coffee estate stay in Coorg',
  property_price: 3330,
  property_rating: 4.9,
  property_reviews: 18,
  checkInTime: '14:00',
  checkOutTime: '11:00',
  status: 'Published',
};

const TENANT_LISTINGS_STATE = {
  listings: [],
  properties: [LIST_ROW],
  state: 'success' as const,
  fetchErrorMessage: null,
  refetch: vi.fn(),
};

vi.mock('@/hooks/useTenantListings', () => ({
  useTenantListings: () => TENANT_LISTINGS_STATE,
}));

vi.mock('@/utils/listingResolver', () => ({
  resolveListing: vi.fn(async () => ({
    id: 676,
    propertyId: 99,
    name: 'The Estate by Grove & Co.',
    propertyName: 'Grove Estate',
  })),
}));

vi.mock('@/api/listingClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/listingClient')>();
  return {
    ...actual,
    fetchListingById: vi.fn(async () => ({
      id: 676,
      propertyName: 'Grove Estate',
      shortDescription: 'Private coffee estate stay in Coorg',
      longDescription: 'Private coffee estate stay in Coorg',
    })),
    fetchPublicListings: vi.fn().mockResolvedValue([]),
    fetchAllActiveListings: vi.fn().mockResolvedValue([]),
  };
});

import Homepage_PropertyDetails from '@/components/homepage_components/homepage_Propertydetails/Homepage_PropertyDetails';
import DirectBookingTrustCallout from '@/components/booking/DirectBookingTrustCallout';
import { TrustBanner } from '@/components/commonComponents/footer/TrustBanner';
import OffersPage from './OffersPage';
import GuestDetailsPage from './booking/GuestDetailsPage';

const ATLASTAYS_CHECKOUT_INFO = {
  listingId: 676,
  hostName: 'Grove & Co',
  hasHouseRules: false,
  houseRulesText: null,
  houseRulesPdfUrl: null,
  houseRulesStructuredJson: null,
  hostWhatsAppDigits: '919876543210',
  hostPhoneDigits: '919123456780',
  bookingMode: 'ONLINE',
  onlinePaymentsAvailable: true,
  paymentCollectedBy: 'ATLASTAYS' as const,
};

const HOST_DIRECT_CHECKOUT_INFO = {
  ...ATLASTAYS_CHECKOUT_INFO,
  paymentCollectedBy: undefined,
};

function enterAtlastaysSurface(pathWithQuery: string) {
  window.sessionStorage.clear();
  _resetTenantResolutionForTests();
  window.history.replaceState({}, '', pathWithQuery);
  setMarketplaceMode(true);
  _setTenantContextForTests({
    slug: 'atlas',
    name: 'Atlastays',
    brandName: 'Atlastays',
    isMarketplaceRoot: true,
    bookingMode: 'ONLINE',
    paymentProvider: 'RAZORPAY',
    whatsappBookingPhone: '917000000000',
  });
  _setListingTenantContextForTests('grove-and-co', {
    slug: 'grove-and-co',
    name: 'Grove & Co',
    brandName: 'Grove & Co',
    bookingMode: 'ONLINE',
    paymentProvider: 'RAZORPAY',
    whatsappBookingPhone: '919876543210',
  });
}

function enterHostOwnWebsite(pathWithQuery = '/') {
  window.sessionStorage.clear();
  _resetTenantResolutionForTests();
  window.history.replaceState({}, '', pathWithQuery);
  setMarketplaceMode(false);
  _setTenantContextForTests({
    slug: 'grove-and-co',
    name: 'Grove & Co',
    brandName: 'Grove & Co',
    isMarketplaceRoot: false,
    bookingMode: 'ONLINE',
    paymentProvider: 'RAZORPAY',
    whatsappBookingPhone: '919876543210',
  });
}

function seedCheckoutHold(netDirectBase = false) {
  window.sessionStorage.setItem(
    'atlas_guest_checkout_hold',
    JSON.stringify({
      savedAt: Date.now(),
      holdListingId: 676,
      holdPropertySlug: 'grove-estate',
      holdUnitSlug: '676',
      holdTenantSlug: 'grove-and-co',
      holdListingName: 'The Estate by Grove & Co.',
      holdPriceBreakdown: {
        baseAmount: 6660,
        discountAmount: 0,
        convenienceFeeAmount: 0,
        finalAmount: 6660,
        nights: 2,
        currency: 'INR',
        ...(netDirectBase
          ? {
              pricingAnchorMode: 'NetDirectBase',
              storefrontChannel: 'AtlastaysMarketplace',
            }
          : {}),
      },
      checkIn: istInstantFromCalendarDate(new Date(2027, 9, 20)).toISOString(),
      checkOut: istInstantFromCalendarDate(new Date(2027, 9, 22)).toISOString(),
      guests: 2,
    }),
  );
}

describe('GUEST-211: Atlastays switched-on host money words across property, offers, and checkout', () => {
  beforeAll(async () => {
    // Pre-warm the mocked lazy UnitBookingWidget chunk so React.lazy resolves inside settle().
    await import('@/components/availability/UnitBookingWidget');
  });

  beforeEach(() => {
    vi.clearAllMocks();
    stateMocks.checkoutInfo = ATLASTAYS_CHECKOUT_INFO;
    stateMocks.feePercent = 0;
    stateMocks.unitWidgetCalls = [];
    _clearListingTenantCacheForTests();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    _clearListingTenantCacheForTests();
    _resetTenantResolutionForTests();
    window.history.replaceState({}, '', '/');
  });

  describe('Property page (Homepage_PropertyDetails)', () => {
    it('switched-on ATLASTAYS host on atlastays.com shows pay-on-atlastays wording and zero pay-host-directly leaks', async () => {
      enterAtlastaysSurface('/homes/grove-estate/676?tenant=grove-and-co&brand=atlastays');
      stateMocks.checkoutInfo = ATLASTAYS_CHECKOUT_INFO;

      render(
        <MemoryRouter initialEntries={['/homes/grove-estate/676?tenant=grove-and-co&brand=atlastays']}>
          <BookingProvider>
            <Suspense fallback={<div>Loading...</div>}>
              <Routes>
                <Route path="/homes/:propertySlug/:unitSlug" element={<Homepage_PropertyDetails />} />
              </Routes>
            </Suspense>
          </BookingProvider>
        </MemoryRouter>,
      );
      await settle();
      await settle();
      await settle();

      const bodyText = document.body.textContent ?? '';
      expect(bodyText).toContain(ATLASTAYS_MONEY_COPY);
      expect(bodyText).not.toMatch(FORBIDDEN_HOST_DIRECT_RE);
      expect(screen.getByTestId('property-trust-band')).toHaveTextContent('Secure payment');
      expect(screen.getByTestId('property-trust-band')).toHaveTextContent(ATLASTAYS_MONEY_COPY);
      expect(screen.getByTestId('mock-unit-booking-widget')).toHaveAttribute('data-paid-on-atlastays', 'true');
    });

    it('HOST_DIRECT host on atlastays.com keeps existing direct-booking wording', async () => {
      enterAtlastaysSurface('/homes/grove-estate/676?tenant=grove-and-co&brand=atlastays');
      stateMocks.checkoutInfo = HOST_DIRECT_CHECKOUT_INFO;

      render(
        <MemoryRouter initialEntries={['/homes/grove-estate/676?tenant=grove-and-co&brand=atlastays']}>
          <BookingProvider>
            <Suspense fallback={<div>Loading...</div>}>
              <Routes>
                <Route path="/homes/:propertySlug/:unitSlug" element={<Homepage_PropertyDetails />} />
              </Routes>
            </Suspense>
          </BookingProvider>
        </MemoryRouter>,
      );
      await settle();
      await settle();

      const bodyText = document.body.textContent ?? '';
      expect(bodyText).not.toContain(ATLASTAYS_MONEY_COPY);
      expect(bodyText).toMatch(/Direct booking — no middlemen\./i);
      expect(screen.getByTestId('property-trust-band')).toHaveTextContent('Direct booking · no OTA fees');
      expect(screen.getByTestId('property-trust-band')).toHaveTextContent(/You pay the host directly/i);
      expect(screen.getByTestId('mock-unit-booking-widget')).toHaveAttribute('data-paid-on-atlastays', 'false');
    });

    it("host's own website ignores ATLASTAYS flag and keeps direct-booking copy", async () => {
      enterHostOwnWebsite('/homes/grove-estate/676');
      stateMocks.checkoutInfo = ATLASTAYS_CHECKOUT_INFO;

      render(
        <MemoryRouter initialEntries={['/homes/grove-estate/676']}>
          <BookingProvider>
            <Suspense fallback={<div>Loading...</div>}>
              <Routes>
                <Route path="/homes/:propertySlug/:unitSlug" element={<Homepage_PropertyDetails />} />
              </Routes>
            </Suspense>
          </BookingProvider>
        </MemoryRouter>,
      );
      await settle();
      await settle();

      const bodyText = document.body.textContent ?? '';
      expect(bodyText).not.toContain(ATLASTAYS_MONEY_COPY);
      expect(bodyText).toMatch(/Direct booking — no middlemen\./i);
      expect(screen.getByTestId('mock-unit-booking-widget')).toHaveAttribute('data-paid-on-atlastays', 'false');
    });
  });

  describe('Offers page (OffersPage)', () => {
    it('switched-on ATLASTAYS host on atlastays.com shows pay-on-atlastays subtitle with zero host-direct or middlemen copy', async () => {
      enterAtlastaysSurface('/offers?tenant=grove-and-co&brand=atlastays');
      stateMocks.checkoutInfo = ATLASTAYS_CHECKOUT_INFO;
      stateMocks.feePercent = 0;

      render(
        <MemoryRouter initialEntries={['/offers?tenant=grove-and-co&brand=atlastays']}>
          <OffersPage />
        </MemoryRouter>,
      );
      await settle();
      await settle();

      const subtitle = screen.getByTestId('offers-hero-subtitle');
      expect(subtitle).toHaveTextContent(ATLASTAYS_MONEY_COPY);
      expect(document.body.textContent ?? '').not.toMatch(FORBIDDEN_HOST_DIRECT_RE);
    });

    it('localhost ?brand=atlastays with non-root tenant and 0% fee never leaks "no middlemen"', async () => {
      enterAtlastaysSurface('/offers?tenant=grove-and-co&brand=atlastays');
      _setTenantContextForTests({
        slug: 'grove-and-co',
        name: 'Grove & Co',
        brandName: 'Grove & Co',
        isMarketplaceRoot: false,
        bookingMode: 'ONLINE',
        paymentProvider: 'RAZORPAY',
      });
      stateMocks.checkoutInfo = HOST_DIRECT_CHECKOUT_INFO;
      stateMocks.feePercent = 0;

      render(
        <MemoryRouter initialEntries={['/offers?tenant=grove-and-co&brand=atlastays']}>
          <OffersPage />
        </MemoryRouter>,
      );
      await settle();

      expect(screen.getByTestId('offers-hero-subtitle')).toHaveTextContent('Discover direct host offers on Atlastays.');
      expect(document.body.textContent ?? '').not.toMatch(/no middlem[ae]n/i);
      expect(document.body.textContent ?? '').not.toMatch(/best rates?/i);
    });

    it("host's own website preserves 'no OTA fees, no middlemen' with factual transparent pricing when processing fee is 0", async () => {
      enterHostOwnWebsite('/offers');
      stateMocks.checkoutInfo = ATLASTAYS_CHECKOUT_INFO;
      stateMocks.feePercent = 0;

      render(
        <MemoryRouter initialEntries={['/offers']}>
          <OffersPage />
        </MemoryRouter>,
      );
      await settle();

      expect(screen.getByTestId('offers-hero-subtitle')).toHaveTextContent(
        'Book direct with transparent pricing — no OTA fees, no middlemen.',
      );
      expect(document.body.textContent ?? '').not.toMatch(/best rates?/i);
    });
  });

  describe('Checkout page (GuestDetailsPage) & Trust Callout', () => {
    it('switched-on ATLASTAYS host on atlastays.com renders pay-on-atlastays trust copy, hides BookDirectPerks, and has zero host-direct leaks', async () => {
      enterAtlastaysSurface('/book/grove-estate/676/details?tenant=grove-and-co&brand=atlastays');
      seedCheckoutHold(true);
      stateMocks.checkoutInfo = ATLASTAYS_CHECKOUT_INFO;

      render(
        <MemoryRouter initialEntries={['/book/grove-estate/676/details?tenant=grove-and-co&brand=atlastays']}>
          <BookingProvider>
            <GuestDetailsPage />
          </BookingProvider>
        </MemoryRouter>,
      );
      await settle();
      await settle();

      const bodyText = document.body.textContent ?? '';
      expect(bodyText).toContain(ATLASTAYS_MONEY_COPY);
      expect(bodyText).not.toMatch(FORBIDDEN_HOST_DIRECT_RE);
      expect(screen.queryByTestId('book-direct-perks')).toBeNull();
      expect(screen.getByTestId('net-anchor-value-badge')).toHaveTextContent(ATLASTAYS_MONEY_COPY);
    });

    it('HOST_DIRECT host on atlastays.com keeps direct-booking checkout trust copy and BookDirectPerks', async () => {
      enterAtlastaysSurface('/book/grove-estate/676/details?tenant=grove-and-co&brand=atlastays');
      seedCheckoutHold(false);
      stateMocks.checkoutInfo = HOST_DIRECT_CHECKOUT_INFO;

      render(
        <MemoryRouter initialEntries={['/book/grove-estate/676/details?tenant=grove-and-co&brand=atlastays']}>
          <BookingProvider>
            <GuestDetailsPage />
          </BookingProvider>
        </MemoryRouter>,
      );
      await settle();
      await settle();

      const bodyText = document.body.textContent ?? '';
      expect(bodyText).not.toContain(ATLASTAYS_MONEY_COPY);
      expect(bodyText).toMatch(/Direct booking · secure payment via Razorpay/i);
      expect(screen.getByTestId('book-direct-perks')).toBeInTheDocument();
    });

    it("host's own website ignores ATLASTAYS paymentCollectedBy at checkout", async () => {
      enterHostOwnWebsite('/book/grove-estate/676/details');
      seedCheckoutHold(false);
      stateMocks.checkoutInfo = ATLASTAYS_CHECKOUT_INFO;

      render(
        <MemoryRouter initialEntries={['/book/grove-estate/676/details']}>
          <BookingProvider>
            <GuestDetailsPage />
          </BookingProvider>
        </MemoryRouter>,
      );
      await settle();
      await settle();

      const bodyText = document.body.textContent ?? '';
      expect(bodyText).not.toContain(ATLASTAYS_MONEY_COPY);
      expect(bodyText).toMatch(/Direct booking · secure payment via Razorpay/i);
      expect(screen.getByTestId('book-direct-perks')).toBeInTheDocument();
    });

    it('DirectBookingTrustCallout switches NetDirectBase marketplace badge to payOnAtlastays when paidOnAtlastays is true', () => {
      render(
        <DirectBookingTrustCallout
          allInTotalLabel="₹6,660"
          pricingAnchorMode="NetDirectBase"
          storefrontChannel="AtlastaysMarketplace"
          paidOnAtlastays
        />,
      );
      expect(screen.getByTestId('net-anchor-value-badge')).toHaveTextContent(ATLASTAYS_MONEY_COPY);
      expect(document.body.textContent ?? '').not.toMatch(/book direct with the host/i);
    });
  });

  describe('Footer TrustBanner', () => {
    it('never says "Book Direct with the Host" on the atlastays.com marketplace surface', () => {
      enterAtlastaysSurface('/?brand=atlastays');
      render(<TrustBanner />);
      expect(document.body.textContent ?? '').not.toMatch(/Book Direct with the Host/i);
      expect(screen.getByText(/Verified reservation guarantee/i)).toBeInTheDocument();
    });

    it('keeps "Book Direct with the Host" on a host own website', () => {
      enterHostOwnWebsite('/');
      render(<TrustBanner />);
      expect(screen.getByText('Book Direct with the Host')).toBeInTheDocument();
    });
  });
});
