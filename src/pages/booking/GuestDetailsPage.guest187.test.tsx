import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Navbar from '@/components/commonComponents/navbar/Navbar';
import CookieConsentBanner from '@/components/CookieConsentBanner';
import { FeeInfoTip } from '@/components/ui/FeeInfoTip';
import { BookingProvider } from '@/contexts/BookingContext';
import { CurrencyProvider } from '@/contexts/CurrencyContext';
import { _setTenantContextForTests, type TenantInfo } from '@/tenant/tenantContext';
import { _resetTenantResolutionForTests, setMarketplaceMode } from '@/tenant/tenantResolver';
import { formatDisplayNumber, getContactPhone, getWhatsAppPhone } from '@/config/contact';
import { resetCookieConsent } from '@/utils/cookieConsent';
import { istInstantFromCalendarDate } from '@/utils/date';
import { track } from '@/lib/events';
import GuestDetailsPage from './GuestDetailsPage';
import { settle } from '@/test/settle';

window.HTMLElement.prototype.scrollIntoView = vi.fn();

const mocks = vi.hoisted(() => ({
  checkoutInfo: null as null | Record<string, unknown>,
}));

vi.mock('@/api/checkoutInfoClient', () => ({
  fetchListingCheckoutInfo: vi.fn(async () => mocks.checkoutInfo),
}));

const CHECKOUT_HOLD_KEY = 'atlas_guest_checkout_hold';

function seedTenant1CheckoutDraft() {
  window.sessionStorage.setItem(
    CHECKOUT_HOLD_KEY,
    JSON.stringify({
      savedAt: Date.now(),
      holdListingId: 5,
      holdPropertySlug: 'atlas301',
      holdUnitSlug: '5',
      holdTenantSlug: 'atlas',
      holdListingName: 'Atlas 301',
      holdPriceBreakdown: {
        paymentFeeDisplay: { percent: 3, amount: 150 },
        baseAmount: 5000,
        discountAmount: 0,
        convenienceFeeAmount: 150,
        convenienceFeePercent: 3,
        finalAmount: 5150,
        nights: 1,
        currency: 'INR',
      },
      checkIn: istInstantFromCalendarDate(new Date(2027, 2, 10)).toISOString(),
      checkOut: istInstantFromCalendarDate(new Date(2027, 2, 11)).toISOString(),
      guests: 2,
    }),
  );
}

describe('GUEST-187 — Checkout exit-search suppression, single <main>, fee %, >=44px controls, Tenant 1 phone parity & funnel keepalive', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
    resetCookieConsent();
    _resetTenantResolutionForTests();
    _setTenantContextForTests(null);
    window.history.replaceState({}, '', '/');
    mocks.checkoutInfo = null;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.sessionStorage.clear();
    _resetTenantResolutionForTests();
    _setTenantContextForTests(null);
    window.history.replaceState({}, '', '/');
  });

  it('suppresses both MobileSearchPill and desktop navbar-search-pill on /book/ checkout routes while preserving them on inner pages', () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/book/atlas301/5/details']}>
        <CurrencyProvider>
          <BookingProvider>
            <Navbar />
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('mobile-search-pill')).toBeNull();
    expect(screen.queryByTestId('navbar-search-pill')).toBeNull();
    unmount();

    render(
      <MemoryRouter initialEntries={['/homes/atlas301/5']}>
        <CurrencyProvider>
          <BookingProvider>
            <Navbar />
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('mobile-search-pill')).toBeInTheDocument();
    expect(screen.getByTestId('navbar-search-pill')).toBeInTheDocument();
  });

  it('renders zero nested <main> landmarks, shows "(3%)" on Payment processing, and reconciles Tenant 1 checkout support phone to one canonical number', async () => {
    _setTenantContextForTests({
      slug: 'atlas',
      name: 'Atlas homes',
      brandName: 'Atlas homes',
      paymentProvider: 'RAZORPAY',
      bookingMode: 'ONLINE',
      whatsappBookingPhone: '919502244053',
      legalContactPack: {
        displayName: 'Atlas homes',
        legalName: 'Atlas Homestays',
        contactPhone: '+91 95022 44053',
        isCustomDomain: true,
        showAtlasFooterCredit: false,
      },
    } as TenantInfo);

    mocks.checkoutInfo = {
      listingId: 5,
      hostName: 'Atlas homes',
      hasHouseRules: false,
      houseRulesText: null,
      houseRulesPdfUrl: null,
      houseRulesStructuredJson: null,
      hostWhatsAppDigits: '919502244053',
      hostPhoneDigits: '919502244053',
      bookingMode: 'ONLINE',
      onlinePaymentsAvailable: true,
    };

    seedTenant1CheckoutDraft();

    // Contact helpers reconcile businessPhone and whatsappPhone to one consistent Tenant 1 support line
    expect(getContactPhone('business')).toBe('7032493290');
    expect(getWhatsAppPhone('business')).toBe('7032493290');
    expect(formatDisplayNumber('business')).toBe('+91-7032493290');

    const { container } = render(
      <MemoryRouter initialEntries={['/book/atlas301/5/details']}>
        <CurrencyProvider>
          <BookingProvider>
            <GuestDetailsPage />
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    // No nested <main> inside GuestDetailsPage (App.tsx owns the single top-level <main>)
    expect(container.querySelectorAll('main').length).toBe(0);
    expect(container.querySelector('div.gd-layout')).not.toBeNull();

    // Payment processing line displays the configured percentage "(3%)"
    const feeRow = screen.getByTestId('checkout-payment-processing-row');
    expect(feeRow.textContent).toContain('Payment processing (3%)');

    // Checkout TrustBand displays the single canonical Tenant 1 number (+91 70324 93290), never conflicting 9502244053
    expect(container.textContent).toContain('70324 93290');
    expect(container.textContent).not.toContain('95022');
    expect(container.innerHTML).not.toContain('9502244053');
  });

  it('on atlastays.com marketplace checkout (/book/atlas202/4/details?tenant=atlas), Stuck? WhatsApp link uses primary +91 70324 31991 (zero 9502244053)', async () => {
    setMarketplaceMode(true);
    _setTenantContextForTests({
      slug: 'marketplace',
      name: 'Atlastays',
      brandName: 'Atlastays',
      isMarketplaceRoot: true,
      paymentProvider: 'RAZORPAY',
      bookingMode: 'ONLINE',
      whatsappBookingPhone: '919502244053',
      legalContactPack: {
        displayName: 'Atlastays',
        legalName: 'Atlastays',
        contactPhone: '+91 95022 44053',
        isCustomDomain: false,
        showAtlasFooterCredit: true,
      },
    } as TenantInfo);

    mocks.checkoutInfo = {
      listingId: 4,
      hostName: 'Atlas Homes',
      hasHouseRules: false,
      houseRulesText: null,
      houseRulesPdfUrl: null,
      houseRulesStructuredJson: null,
      hostWhatsAppDigits: '919502244053',
      hostPhoneDigits: '919502244053',
      bookingMode: 'ONLINE',
      onlinePaymentsAvailable: true,
    };

    window.sessionStorage.setItem(
      CHECKOUT_HOLD_KEY,
      JSON.stringify({
        savedAt: Date.now(),
        holdListingId: 4,
        holdPropertySlug: 'atlas202',
        holdUnitSlug: '4',
        holdTenantSlug: 'atlas',
        holdListingName: 'Atlas 202',
        holdPriceBreakdown: {
          paymentFeeDisplay: { percent: 3, amount: 150 },
          baseAmount: 5000,
          discountAmount: 0,
          convenienceFeeAmount: 150,
          convenienceFeePercent: 3,
          finalAmount: 5150,
          nights: 1,
          currency: 'INR',
        },
        checkIn: istInstantFromCalendarDate(new Date(2027, 2, 10)).toISOString(),
        checkOut: istInstantFromCalendarDate(new Date(2027, 2, 11)).toISOString(),
        guests: 2,
      }),
    );

    const { container } = render(
      <MemoryRouter initialEntries={['/book/atlas202/4/details?tenant=atlas']}>
        <CurrencyProvider>
          <BookingProvider>
            <GuestDetailsPage />
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    expect(container.textContent).toContain('70324 31991');
    expect(container.innerHTML).toContain('https://wa.me/917032431991');
    expect(container.textContent).not.toContain('95022');
    expect(container.innerHTML).not.toContain('9502244053');
  });

  it('on atlastays.com marketplace checkout when holdTenantSlug falls back to marketplace sentinel, preserves third-party host WhatsApp from /checkout-info', async () => {
    setMarketplaceMode(true);
    _setTenantContextForTests({
      slug: 'marketplace',
      name: 'Atlastays',
      brandName: 'Atlastays',
      isMarketplaceRoot: true,
      paymentProvider: 'RAZORPAY',
      bookingMode: 'ONLINE',
      whatsappBookingPhone: '917032493290',
      legalContactPack: {
        displayName: 'Atlastays',
        legalName: 'Atlastays',
        contactPhone: '+91 70324 93290',
        isCustomDomain: false,
        showAtlasFooterCredit: true,
      },
    } as TenantInfo);

    mocks.checkoutInfo = {
      listingId: 40,
      hostName: 'Grove & Co',
      hasHouseRules: false,
      houseRulesText: null,
      houseRulesPdfUrl: null,
      houseRulesStructuredJson: null,
      hostWhatsAppDigits: '919123456789',
      hostPhoneDigits: '919123456780',
      bookingMode: 'WHATSAPP',
      onlinePaymentsAvailable: false,
    };

    window.sessionStorage.setItem(
      CHECKOUT_HOLD_KEY,
      JSON.stringify({
        savedAt: Date.now(),
        holdListingId: 40,
        holdPropertySlug: 'grove-villa',
        holdUnitSlug: '40',
        holdTenantSlug: 'marketplace',
        holdListingName: 'Garden Suite',
        holdPriceBreakdown: {
          paymentFeeDisplay: { percent: 1, amount: 45 },
          baseAmount: 4500,
          discountAmount: 0,
          convenienceFeeAmount: 45,
          convenienceFeePercent: 1,
          finalAmount: 4545,
          nights: 3,
          currency: 'INR',
        },
        checkIn: istInstantFromCalendarDate(new Date(2027, 4, 29)).toISOString(),
        checkOut: istInstantFromCalendarDate(new Date(2027, 5, 1)).toISOString(),
        guests: 2,
      }),
    );

    render(
      <MemoryRouter initialEntries={['/book/grove-villa/40/details?tenant=marketplace']}>
        <CurrencyProvider>
          <BookingProvider>
            <GuestDetailsPage />
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    const cta = screen.getByTestId('guest-booking-whatsapp-cta') as HTMLAnchorElement;
    expect(cta.href).toContain('https://wa.me/919123456789');
    expect(cta.href).not.toContain('7032431991');
    expect(cta.href).not.toContain('7032493290');
  });

  it('raises CookieConsentBanner dismiss/CTA controls and FeeInfoTip button to >=44px touch targets', () => {
    render(
      <MemoryRouter initialEntries={['/book/atlas301/5/details']}>
        <CookieConsentBanner />
        <FeeInfoTip fee="paymentProcessing" label="Payment processing" testId="fee-info-payment-processing" />
      </MemoryRouter>,
    );

    const dismiss = screen.getByTestId('cookie-consent-dismiss');
    expect(dismiss.className).toContain('h-11');
    expect(dismiss.className).toContain('w-11');

    const rejectBtn = screen.getByRole('button', { name: /reject non-essential/i });
    const acceptBtn = screen.getByRole('button', { name: /accept all/i });
    expect(rejectBtn.className).toContain('min-h-[44px]');
    expect(acceptBtn.className).toContain('min-h-[44px]');
    expect(rejectBtn.className).toBe(acceptBtn.className);

    const feeTipBtn = screen.getByTestId('fee-info-payment-processing');
    expect(feeTipBtn.className).toContain('min-h-[44px]');
    expect(feeTipBtn.className).toContain('min-w-[44px]');
  });

  it('passes keepalive: true on POST /api/funnel-events and falls back to sendBeacon if fetch aborts on navigation', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const sendBeaconMock = vi.fn().mockReturnValue(true);
    vi.stubGlobal('fetch', fetchMock);
    Object.defineProperty(navigator, 'sendBeacon', {
      configurable: true,
      writable: true,
      value: sendBeaconMock,
    });

    track('start_checkout', 5, { tenantSlug: 'atlas' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/api/funnel-events');
    expect(init.keepalive).toBe(true);

    await settle();
    expect(sendBeaconMock).toHaveBeenCalledTimes(1);
    expect(String(sendBeaconMock.mock.calls[0][0])).toContain('/api/funnel-events');
  });
});
