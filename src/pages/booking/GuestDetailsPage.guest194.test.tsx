/**
 * GUEST-194: Render DPDP CookieConsentBanner inline (non-overlay document flow) on Checkout routes
 * (`/book/:propertySlug/:unitSlug/details`, `/checkout`) so the 111-126px floating banner never
 * occludes `FULL NAME *` / `Email *` inputs or sticky `Pay` bar across 1366x768, 360x800, 390x844,
 * while keeping non-checkout homepage "Book direct" CTA bar clear of the floating bar.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App';
import CookieConsentBanner from '@/components/CookieConsentBanner';
import Slider from '@/components/homepage_components/slider/Slider';
import { COOKIE_BAR_OFFSET_VAR, STICKY_BAR_OFFSET_VAR } from '@/components/property/propertyHelpEvents';
import { BookingProvider } from '@/contexts/BookingContext';
import { CurrencyProvider } from '@/contexts/CurrencyContext';
import { _setTenantContextForTests, type TenantInfo } from '@/tenant/tenantContext';
import { _resetTenantResolutionForTests } from '@/tenant/tenantResolver';
import { getCookieConsent, hasAcceptedCookies, resetCookieConsent } from '@/utils/cookieConsent';
import { istInstantFromCalendarDate } from '@/utils/date';
import GuestDetailsPage from './GuestDetailsPage';
import { settle } from '@/test/settle';

vi.mock('@/lib/events', () => ({ track: vi.fn() }));
vi.mock('@/utils/analytics', () => ({ trackEvent: vi.fn() }));
vi.mock('@/pages/AboutPage', () => ({
  __esModule: true,
  default: () => <div data-testid="about-page-stub">About</div>,
}));
vi.mock('@/api/checkoutInfoClient', () => ({
  fetchListingCheckoutInfo: vi.fn(async () => ({
    listingId: 5,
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

window.HTMLElement.prototype.scrollIntoView = vi.fn();
window.scrollTo = vi.fn();

const CHECKOUT_HOLD_KEY = 'atlas_guest_checkout_hold';

function seedCheckoutDraft() {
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

describe('GUEST-194 — Inline non-overlay DPDP CookieConsentBanner on Checkout & homepage CTA clearance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
    resetCookieConsent();
    _resetTenantResolutionForTests();
    _setTenantContextForTests({
      slug: 'atlas',
      name: 'Atlas homes',
      brandName: 'Atlas homes',
      paymentProvider: 'RAZORPAY',
      bookingMode: 'ONLINE',
      legalContactPack: {
        displayName: 'Atlas homes',
        legalName: 'Atlas Homestays',
        isCustomDomain: true,
        showAtlasFooterCredit: false,
      },
    } as TenantInfo);
    document.documentElement.style.removeProperty(COOKIE_BAR_OFFSET_VAR);
    document.documentElement.style.scrollPaddingBottom = '';
    document.body.style.removeProperty(STICKY_BAR_OFFSET_VAR);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
    resetCookieConsent();
    _resetTenantResolutionForTests();
    _setTenantContextForTests(null);
    document.documentElement.style.removeProperty(COOKIE_BAR_OFFSET_VAR);
    document.documentElement.style.scrollPaddingBottom = '';
    document.body.style.removeProperty(STICKY_BAR_OFFSET_VAR);
    window.history.pushState({}, '', '/');
  });

  it('suppresses the fixed floating CookieConsentBanner overlay in App on /book/:propertySlug/:unitSlug/details and renders a single inline in-flow region', async () => {
    seedCheckoutDraft();
    window.history.pushState({}, '', '/book/atlas301/5/details');
    render(<App />);

    await settle();
    await settle();

    expect(document.getElementById('gd-details-form')).toBeInTheDocument();
    expect(screen.getByTestId('checkout-inline-cookie-consent')).toBeInTheDocument();

    // App must NOT mount a position:fixed floating dialog overlay on checkout routes
    expect(screen.queryByRole('dialog', { name: /your privacy choice/i })).toBeNull();

    // Exactly ONE cookie-consent-banner exists, rendered inline inside GuestDetailsPage
    const banners = screen.getAllByTestId('cookie-consent-banner');
    expect(banners).toHaveLength(1);
    const region = screen.getByRole('region', { name: /your privacy choice/i });
    expect(region).toBe(banners[0]);
    expect(region.className).not.toContain('fixed');
    expect(region.style.bottom).toBe('');
    expect(document.documentElement.style.getPropertyValue(COOKIE_BAR_OFFSET_VAR)).toBe('0px');
  });

  it('suppresses the fixed floating CookieConsentBanner overlay in App on /checkout while preserving floating dialog on non-checkout routes', async () => {
    window.history.pushState({}, '', '/checkout');
    const { unmount } = render(<App />);
    await settle();
    await settle();

    expect(screen.queryByRole('dialog', { name: /your privacy choice/i })).toBeNull();
    unmount();

    window.history.pushState({}, '', '/about');
    render(<App />);
    await settle();
    await settle();

    const dialog = screen.getByRole('dialog', { name: /your privacy choice/i });
    expect(dialog).toHaveClass('fixed');
  });

  it('renders GuestDetailsPage inline DPDP banner below the form outside Full name / Email inputs with >=44px equal-weight choices, zero overflow classes, and zero --atlas-cookie-bar-h gap', async () => {
    // Seed a stale cookie-bar height from a previous route to prove inline mode resets it to 0px
    document.documentElement.style.setProperty(COOKIE_BAR_OFFSET_VAR, '126px');
    seedCheckoutDraft();

    render(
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

    const fullNameInput = screen.getByTestId('guest-booking-name');
    const emailInput = screen.getByTestId('guest-booking-email');
    const form = document.getElementById('gd-details-form')!;
    const slot = screen.getByTestId('checkout-inline-cookie-consent');
    const banner = screen.getByTestId('cookie-consent-banner');
    const card = banner.firstElementChild as HTMLElement;

    // Inline slot sits in normal document flow AFTER the form inputs (never overlaid or inside the form)
    expect(form.contains(banner)).toBe(false);
    expect(slot.contains(banner)).toBe(true);
    expect(Boolean(fullNameInput.compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    expect(Boolean(emailInput.compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);

    // Non-overlay flow styling & zero ghost bottom gap
    expect(banner).toHaveAttribute('role', 'region');
    expect(banner.className).not.toContain('fixed');
    expect(banner.className).toContain('max-w-full');
    expect(banner.className).toContain('box-border');
    expect(banner.style.bottom).toBe('');
    expect(card.getAttribute('data-inline-consent')).toBe('true');
    expect(card.className).toContain('overflow-hidden');
    expect(card.className).toContain('box-border');
    expect(document.documentElement.style.getPropertyValue(COOKIE_BAR_OFFSET_VAR)).toBe('0px');

    // DPDP compliance: equal-weight >=44px Reject/Accept buttons & properly spaced privacy notice link
    const rejectBtn = screen.getByRole('button', { name: /reject non-essential/i });
    const acceptBtn = screen.getByRole('button', { name: /accept all/i });
    expect(rejectBtn.className).toBe(acceptBtn.className);
    expect(rejectBtn.className).toContain('min-h-[44px]');
    expect(rejectBtn.className).toContain('min-w-0');
    expect(rejectBtn.className).toContain('whitespace-normal');

    const desc = document.getElementById('cookie-consent-desc')!;
    expect(desc.textContent).toContain('privacy notice for details');
    expect(desc.textContent).not.toContain('privacy noticefor');
    const privacyLink = screen.getByRole('link', { name: 'privacy notice' });
    expect(privacyLink.className).toContain('min-h-[44px]');
    expect(privacyLink.className).toContain('break-words');
  });

  it('persists Reject non-essential and Accept all choices identically from the inline checkout banner without blocking checkout inputs', async () => {
    seedCheckoutDraft();
    const { unmount } = render(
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

    fireEvent.click(screen.getByRole('button', { name: /reject non-essential/i }));
    expect(getCookieConsent()?.choice).toBe('rejected');
    expect(hasAcceptedCookies()).toBe(false);
    expect(screen.queryByTestId('cookie-consent-banner')).toBeNull();
    // Guest can still type into Full name & Email without restriction
    const nameInput = screen.getByTestId('guest-booking-name') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'Aarav Sharma' } });
    expect(nameInput.value).toBe('Aarav Sharma');
    unmount();

    resetCookieConsent();
    render(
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

    fireEvent.click(screen.getByRole('button', { name: /accept all/i }));
    expect(getCookieConsent()?.choice).toBe('accepted');
    expect(hasAcceptedCookies()).toBe(true);
    expect(screen.queryByTestId('cookie-consent-banner')).toBeNull();
  });

  it('keeps non-checkout homepage Book direct promo clear via scrollMarginBottom and floating banner bottom offset', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <BookingProvider>
          <Slider />
          <CookieConsentBanner />
        </BookingProvider>
      </MemoryRouter>,
    );
    const promo = screen.getByTestId('home-direct-booking-promo');
    expect(promo.style.scrollMarginBottom).toContain('--atlas-cookie-bar-h');
    const dialog = screen.getByRole('dialog', { name: /your privacy choice/i });
    expect(dialog.style.bottom).toBe(`calc(var(${STICKY_BAR_OFFSET_VAR}, 0px) + env(safe-area-inset-bottom, 0px))`);
  });
});
