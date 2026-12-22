/**
 * GUEST-198 (P1): Tri-device anti-churn UX fixes on Listing Detail routes
 * (`/homes/:propertySlug/:unitSlug`, `/property/:id`, `/properties/:id`, `/property_details/:id`, `/listings/:id`):
 * 1. Render DPDP CookieConsentBanner inline in normal document flow at the bottom of listing detail
 *    (and suppress the global fixed floating overlay in App.tsx), preserving full DPDP compliance.
 * 2. Enforce strict horizontal width discipline (max-w-full / box-border / overflow-x-clip / maxWidth: 100%)
 *    on both floating and inline CookieConsentBanner so 360x800 & 390x844 mobile never overflow (+0.4px).
 * 3. Enforce >=44px mobile touch targets (min-h-[44px]) on Navbar brand logo link, "Booking for a group?",
 *    "Send me a quote", listing calendar day cells (32px -> >=44px), review topic/photo filters, Lightbox close,
 *    and carousel dot / navigation controls.
 */
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App';
import CookieConsentBanner from '@/components/CookieConsentBanner';
import Navbar from '@/components/commonComponents/navbar/Navbar';
import GuestGroupAndQuoteForms from '@/components/inquiries/GuestGroupAndQuoteForms';
import AvailabilityCalendar from '@/components/AvailabilityCalendar';
import PublicReviewsSection from '@/components/reviews/PublicReviewsSection';
import { VerifiedTravelerPhotoStrip } from '@/components/booking/GuestPortalWave20Cards';
import Lightbox from '@/components/ui/Lightbox';
import { COOKIE_BAR_OFFSET_VAR, STICKY_BAR_OFFSET_VAR } from '@/components/property/propertyHelpEvents';
import { BookingProvider } from '@/contexts/BookingContext';
import { CurrencyProvider } from '@/contexts/CurrencyContext';
import {
  _clearListingTenantCacheForTests,
  _setTenantContextForTests,
  type TenantInfo,
} from '@/tenant/tenantContext';
import { _resetTenantResolutionForTests } from '@/tenant/tenantResolver';
import { getCookieConsent, hasAcceptedCookies, resetCookieConsent } from '@/utils/cookieConsent';
import { preloadListingDetail } from '@/router/routePrefetch';
import { settle } from '@/test/settle';

vi.mock('@/lib/events', () => ({ track: vi.fn() }));
vi.mock('@/utils/analytics', () => ({ trackEvent: vi.fn() }));
vi.mock('@/components/availability/UnitBookingWidget', () => ({
  __esModule: true,
  default: () => <div data-testid="mock-booking-widget">UnitBookingWidget</div>,
}));
vi.mock('@/components/GuestAssistant', () => ({
  __esModule: true,
  default: () => <div data-testid="mock-guest-assistant" />,
}));
vi.mock('@/pages/AboutPage', () => ({
  __esModule: true,
  default: () => <div data-testid="about-page-stub">About</div>,
}));
vi.mock('@fancyapps/ui', () => ({
  Fancybox: { bind: vi.fn(), destroy: vi.fn(), show: vi.fn() },
}));

const mockAvailabilityFetch = vi.fn();
vi.mock('@/api/availabilityCalendarClient', () => ({
  dedupedAvailabilityCalendarFetch: (...args: unknown[]) => mockAvailabilityFetch(...args),
}));

const mockFetchListingById = vi.fn();
vi.mock('@/api/listingClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/listingClient')>();
  return {
    ...actual,
    fetchListingById: (...args: unknown[]) => mockFetchListingById(...args),
    fetchPublicListings: vi.fn().mockResolvedValue([]),
    fetchAllActiveListings: vi.fn().mockResolvedValue([]),
    fetchSimilarListings: vi.fn().mockResolvedValue([]),
  };
});

const mockResolveListing = vi.fn();
vi.mock('@/utils/listingResolver', () => ({
  resolveListing: (...args: unknown[]) => mockResolveListing(...args),
}));

const SHOWCASE_LISTING = {
  id: 2607,
  listingId: 2607,
  propertyId: 101,
  propertyName: 'Heritage Suite 101',
  property_name: 'Heritage Suite 101',
  property_location: 'Hyderabad',
  property_img: ['https://cdn.example.com/heritage-101-1.jpg', 'https://cdn.example.com/heritage-101-2.jpg'],
  property_amenities: [],
  property_description: 'Spacious heritage suite with balcony.',
  property_price: 4500,
  property_rating: 4.9,
  property_reviews: 12,
  checkInTime: '14:00',
  checkOutTime: '11:00',
  status: 'Published',
};

const TENANT_LISTINGS_MOCK_RESULT = {
  listings: [],
  properties: [SHOWCASE_LISTING],
  state: 'success' as const,
  refetch: vi.fn(),
};

vi.mock('@/hooks/useTenantListings', () => ({
  useTenantListings: () => TENANT_LISTINGS_MOCK_RESULT,
}));

window.HTMLElement.prototype.scrollIntoView = vi.fn();
window.scrollTo = vi.fn();

const readSrc = (relPath: string) =>
  fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');

describe('GUEST-198 — Listing detail inline DPDP banner, zero mobile overflow & >=44px touch targets', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
    resetCookieConsent();
    _clearListingTenantCacheForTests();
    _resetTenantResolutionForTests();
    _setTenantContextForTests({
      slug: 'atlas-showcase',
      name: 'Atlas Showcase',
      brandName: 'Atlas Showcase',
      paymentProvider: 'RAZORPAY',
      bookingMode: 'ONLINE',
      legalContactPack: {
        displayName: 'Atlas Showcase',
        legalName: 'Atlas Showcase Stays',
        isCustomDomain: false,
        showAtlasFooterCredit: true,
      },
    } as TenantInfo);

    mockResolveListing.mockResolvedValue({
      id: 2607,
      propertyId: 101,
      name: 'Heritage Suite 101',
      propertyName: 'Heritage Suite 101',
    });
    mockFetchListingById.mockResolvedValue({
      id: 2607,
      propertyId: 101,
      name: 'Heritage Suite 101',
      propertyName: 'Heritage Suite 101',
      city: 'Hyderabad',
      status: 'Published',
      coverPhotoUrl: 'https://cdn.example.com/heritage-101-1.jpg',
      photoUrls: [
        'https://cdn.example.com/heritage-101-1.jpg',
        'https://cdn.example.com/heritage-101-2.jpg',
      ],
    });
    mockAvailabilityFetch.mockResolvedValue(
      new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    document.documentElement.style.removeProperty(COOKIE_BAR_OFFSET_VAR);
    document.documentElement.style.scrollPaddingBottom = '';
    document.documentElement.style.removeProperty(STICKY_BAR_OFFSET_VAR);
    document.body.style.removeProperty(STICKY_BAR_OFFSET_VAR);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
    resetCookieConsent();
    _clearListingTenantCacheForTests();
    _resetTenantResolutionForTests();
    _setTenantContextForTests(null);
    document.documentElement.style.removeProperty(COOKIE_BAR_OFFSET_VAR);
    document.documentElement.style.scrollPaddingBottom = '';
    document.documentElement.style.removeProperty(STICKY_BAR_OFFSET_VAR);
    document.body.style.removeProperty(STICKY_BAR_OFFSET_VAR);
    window.history.pushState({}, '', '/');
  });

  it('suppresses the floating fixed CookieConsentBanner in App on /homes/:propertySlug/:unitSlug and renders a single inline DPDP region at the bottom of listing detail', async () => {
    document.documentElement.style.setProperty(COOKIE_BAR_OFFSET_VAR, '180px');
    await preloadListingDetail();
    window.history.pushState({}, '', '/homes/heritage-suite-101/2607');
    render(<App />);

    await settle();
    await settle();
    await settle();

    // Lazy theme chunk (loadLayoutTheme -> Homepage_PropertyDetails) and CookieConsentBanner effect have settled
    const gallery = screen.getByTestId('property-photo-gallery');
    const slot = screen.getByTestId('listing-inline-cookie-consent');

    // App must NOT mount a position:fixed floating dialog overlay over hero photo or mobile Reserve bar
    expect(screen.queryByRole('dialog', { name: /your privacy choice/i })).toBeNull();

    // Exactly ONE inline DPDP cookie banner exists in normal document flow inside listing detail
    const banners = screen.getAllByTestId('cookie-consent-banner');
    expect(banners).toHaveLength(1);
    expect(slot.contains(banners[0])).toBe(true);

    const region = screen.getByRole('region', { name: /your privacy choice/i });
    expect(region).toBe(banners[0]);
    expect(region.className).not.toContain('fixed');
    expect(region.style.bottom).toBe('');
    expect(document.documentElement.style.getPropertyValue(COOKIE_BAR_OFFSET_VAR)).toBe('0px');

    const card = region.firstElementChild as HTMLElement;
    expect(card.getAttribute('data-inline-consent')).toBe('true');

    // Inline DPDP banner sits AFTER the hero photo gallery and booking section in normal document flow
    expect(Boolean(gallery.compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);

    // DPDP compliance: equal-weight >=44px Reject/Accept buttons persist choice and hide banner
    const rejectBtn = screen.getByRole('button', { name: /reject non-essential/i });
    const acceptBtn = screen.getByRole('button', { name: /accept all/i });
    expect(rejectBtn.className).toBe(acceptBtn.className);
    expect(rejectBtn.className).toContain('min-h-[44px]');

    fireEvent.click(rejectBtn);
    expect(getCookieConsent()?.choice).toBe('rejected');
    expect(hasAcceptedCookies()).toBe(false);
    expect(screen.queryByTestId('cookie-consent-banner')).toBeNull();
  });

  it('suppresses floating CookieConsentBanner on legacy listing detail routes (/property/:id, /properties/:id, /property_details/:id, /listings/:id) while preserving floating dialog on /about', async () => {
    for (const route of ['/property/2607', '/properties/2607', '/property_details/2607', '/listings/2607']) {
      window.history.pushState({}, '', route);
      const { unmount } = render(<App />);
      await settle();
      await settle();
      expect(screen.queryByRole('dialog', { name: /your privacy choice/i })).toBeNull();
      unmount();
    }

    window.history.pushState({}, '', '/about');
    render(<App />);
    await settle();
    await settle();

    const dialog = screen.getByRole('dialog', { name: /your privacy choice/i });
    expect(dialog).toHaveClass('fixed');
  });

  it('wires inline DPDP cookie consent slot and full-width grid styling consistently across both default and heritage PropertyDetails themes', () => {
    for (const rel of [
      'components/homepage_components/homepage_Propertydetails/Homepage_PropertyDetails.tsx',
      'themes/heritage/PropertyDetails.tsx',
    ]) {
      const src = readSrc(rel);
      expect(src).toContain('data-testid="listing-inline-cookie-consent"');
      expect(src).toContain('<CookieConsentBanner inline />');
    }

    for (const cssRel of [
      'components/homepage_components/homepage_Propertydetails/Homepage_PropertyDetails.css',
      'themes/heritage/PropertyDetails.css',
    ]) {
      const css = readSrc(cssRel);
      expect(css).toMatch(/\.pp-privacy-slot\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/);
      expect(css).toMatch(/\.pp-privacy-slot:empty\s*\{[^}]*display:\s*none/);
      expect(css).toMatch(/\.pp-privacy-slot\s+\.home-privacy-choice\s*\{[^}]*max-width:\s*100%/);
      expect(css).toMatch(/\.pp-prose-more\s*\{[^}]*min-height:\s*44px/);
      expect(css).toMatch(/\.pp-guide-toggle\s*\{[^}]*min-height:\s*44px/);
    }
  });

  it('enforces max-w-full, box-border, overflow-x-clip, and maxWidth: 100% on CookieConsentBanner so 360px/390px viewports have 0px overflow', () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/about']}>
        <CookieConsentBanner />
      </MemoryRouter>,
    );

    const floatingBanner = screen.getByTestId('cookie-consent-banner');
    const floatingCard = floatingBanner.firstElementChild as HTMLElement;
    expect(floatingBanner.className).toContain('max-w-full');
    expect(floatingBanner.className).toContain('box-border');
    expect(floatingBanner.className).toContain('overflow-x-clip');
    expect(floatingBanner.style.maxWidth).toBe('100%');
    expect(floatingCard.className).toContain('max-w-full');
    expect(floatingCard.className).toContain('box-border');
    expect(floatingCard.className).toContain('overflow-hidden');

    const floatingReject = screen.getByRole('button', { name: /reject non-essential/i });
    const floatingAccept = screen.getByRole('button', { name: /accept all/i });
    expect(floatingReject.className).toBe(floatingAccept.className);
    expect(floatingReject.className).toContain('whitespace-normal');
    expect(floatingReject.className).toContain('min-h-[44px]');

    // X dismiss still hides without saving consent
    fireEvent.click(screen.getByTestId('cookie-consent-dismiss'));
    expect(screen.queryByTestId('cookie-consent-banner')).toBeNull();
    expect(getCookieConsent()).toBeNull();
    unmount();

    // Inline banner enforces identical horizontal containment + accepts consent cleanly
    render(
      <MemoryRouter initialEntries={['/homes/heritage-suite-101/2607']}>
        <CookieConsentBanner inline />
      </MemoryRouter>,
    );
    const inlineBanner = screen.getByTestId('cookie-consent-banner');
    const inlineCard = inlineBanner.firstElementChild as HTMLElement;
    expect(inlineBanner.className).toContain('max-w-full');
    expect(inlineBanner.className).toContain('box-border');
    expect(inlineBanner.className).toContain('overflow-x-clip');
    expect(inlineCard.className).toContain('max-w-full');
    expect(inlineCard.className).toContain('box-border');
    expect(inlineCard.className).toContain('overflow-hidden');

    fireEvent.click(screen.getByRole('button', { name: /accept all/i }));
    expect(getCookieConsent()?.choice).toBe('accepted');
    expect(hasAcceptedCookies()).toBe(true);
    expect(screen.queryByTestId('cookie-consent-banner')).toBeNull();
  });

  it('enforces >=44px touch target classes (min-h-[44px]) on Navbar brand logo link, "Booking for a group?", "Send me a quote", calendar day cells, review/photo filter controls, Lightbox close, and carousel dot controls', async () => {
    // 1. Navbar brand logo link (>=44x44px mobile touch target without inflating desktop navbar)
    const { unmount: unmountNavbar } = render(
      <MemoryRouter initialEntries={['/homes/heritage-suite-101/2607']}>
        <CurrencyProvider>
          <BookingProvider>
            <Navbar />
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );
    const brandLink = screen.getByRole('link', { name: /Atlas Showcase — home/i });
    expect(brandLink.className).toContain('min-h-[44px]');
    expect(brandLink.className).toContain('min-w-[44px]');
    const navbarCss = readSrc('components/commonComponents/navbar/navbar.css');
    expect(navbarCss).toMatch(/\.navbar-brand-link\s*\{[^}]*min-height:\s*44px/);
    expect(navbarCss).toMatch(/@media\s*\(\s*max-width:\s*639px\s*\)[\s\S]*?\.navbar-brand-link\s*\{[^}]*min-width:\s*44px/);
    unmountNavbar();

    // 2. Listing detail "Booking for a group?" and "Send me a quote" triggers + modal submit buttons
    const { unmount: unmountInquiries } = render(
      <GuestGroupAndQuoteForms
        listingId={2607}
        listingName="Heritage Suite 101"
        defaultCity="Hyderabad"
        tenantSlug="atlas-showcase"
      />,
    );
    const groupBtn = screen.getByTestId('booking-for-group-trigger');
    const quoteBtn = screen.getByTestId('send-me-quote-trigger');
    expect(groupBtn.className).toContain('min-h-[44px]');
    expect(quoteBtn.className).toContain('min-h-[44px]');
    expect(Number.parseInt(groupBtn.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    expect(Number.parseInt(quoteBtn.style.minHeight, 10)).toBeGreaterThanOrEqual(44);

    fireEvent.click(groupBtn);
    const groupSubmit = screen.getByTestId('group-inquiry-submit');
    expect(groupSubmit.className).toContain('min-h-[44px]');
    expect(Number.parseInt(groupSubmit.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    fireEvent.click(screen.getByTestId('guest-inquiry-close'));

    fireEvent.click(quoteBtn);
    const quoteSubmit = screen.getByTestId('quote-lead-submit');
    expect(quoteSubmit.className).toContain('min-h-[44px]');
    expect(Number.parseInt(quoteSubmit.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    unmountInquiries();

    // 3. Listing detail AvailabilityCalendar day buttons (were h-8 = 32px, now >=44px)
    const { unmount: unmountCal } = render(
      <BookingProvider>
        <AvailabilityCalendar listingId={2607} onDateSelect={() => {}} />
      </BookingProvider>,
    );
    await settle();
    const dayButtons = screen.getAllByRole('gridcell');
    expect(dayButtons.length).toBeGreaterThan(0);
    for (const dayBtn of dayButtons.slice(0, 10)) {
      expect(dayBtn.className).toContain('min-h-[44px]');
      expect(dayBtn.className).not.toMatch(/\bh-8\b/);
    }
    unmountCal();

    // 4. Listing detail review topic chips & verified traveler photo filter button (were min-h-[36px])
    const { unmount: unmountReviews } = render(
      <>
        <PublicReviewsSection keyword="" topic={null} onKeywordChange={() => {}} onTopicChange={() => {}} />
        <VerifiedTravelerPhotoStrip
          photos={[{ reviewId: 1, rating: 5, guestName: 'Aarav', photoUrl: 'https://cdn.example.com/rev.jpg' }]}
        />
      </>,
    );
    expect(screen.getByTestId('review-topic-wifi').className).toContain('min-h-[44px]');
    expect(screen.getByTestId('verified-traveler-photo-filter-btn').className).toContain('min-h-[44px]');
    unmountReviews();

    // 5. Lightbox close button (>=44x44px)
    const { unmount: unmountLightbox } = render(
      <Lightbox images={['https://cdn.example.com/1.jpg', 'https://cdn.example.com/2.jpg']} onClose={() => {}} />,
    );
    const closeLightbox = screen.getByRole('button', { name: /close/i });
    expect(closeLightbox.className).toContain('min-h-[44px]');
    expect(closeLightbox.className).toContain('min-w-[44px]');
    unmountLightbox();

    // 6. Carousel dot & Swiper controls CSS maintain compact visual dots inside >=44x44px hit targets
    const locationCss = readSrc('components/homepage_components/homepage_locations/homepage_location.css');
    expect(locationCss).toMatch(/\.slick-dots-custom\s+li\s+button\s*\{[^}]*min-width:\s*44px/);
    expect(locationCss).toMatch(/\.slick-dots-custom\s+li\s+button\s*\{[^}]*min-height:\s*44px/);
    const sliderCss = readSrc('components/homepage_components/slider/Slider.css');
    expect(sliderCss).toMatch(/\.swiper-button-next,\s*\.swiper-button-prev\s*\{[^}]*min-height:\s*44px/);
  });
});
