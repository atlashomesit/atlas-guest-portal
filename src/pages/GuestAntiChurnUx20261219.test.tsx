import fs from 'node:fs';
import path from 'node:path';
import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CookieConsentBanner from '@/components/CookieConsentBanner';
import SupportWidget from '@/components/support/SupportWidget';
import GuestAssistant from '@/components/GuestAssistant';
import PropertyQaSection from '@/components/property/PropertyQaSection';
import Slider from '@/components/homepage_components/slider/Slider';
import { DateRangePickerPopover } from '@/components/homepage_components/hotelBooking_form/DateRangePickerPopover';
import ReviewSummary, { _clearReviewSummaryCacheForTests } from '@/components/ReviewSummary';
import { BookingProvider } from '@/contexts/BookingContext';
import { PHONE_ONLY_SELECTOR } from '@/hooks/useBookingContentVisible';
import { resetCookieConsent } from '@/utils/cookieConsent';
import { resolveSimilarStaySlug } from '@/utils/marketplaceBackHref';
import { _setTenantContextForTests, type TenantInfo } from '@/tenant/tenantContext';
import { _resetTenantResolutionForTests, setMarketplaceMode } from '@/tenant/tenantResolver';
import { settle } from '@/test/settle';

vi.mock('@/utils/analytics', () => ({ trackEvent: vi.fn() }));
vi.mock('@/hooks/useTenantListings', () => ({
  useTenantListings: () => ({ listings: [], properties: [], state: 'success', refetch: vi.fn() }),
}));
vi.mock('@/hooks/useHostelSkipGuestCount', () => ({
  useHostelSkipGuestCount: () => false,
}));
vi.mock('@/utils/localizedWebsiteStory', () => ({
  useLocalizedWebsiteStory: () => null,
}));
vi.mock('react-icons/fi', () => ({
  FiMessageCircle: () => <svg data-testid="icon-message" />,
  FiHelpCircle: () => <svg data-testid="icon-help" />,
  FiPhone: () => <svg data-testid="icon-phone" />,
  FiPhoneCall: () => <svg data-testid="icon-phonecall" />,
  FiX: () => <svg data-testid="icon-close" />,
}));
vi.mock('react-icons/fa', () => ({
  FaWhatsapp: () => <svg data-testid="icon-whatsapp" />,
}));

const readSrc = (relPath: string) =>
  fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');

function extractZIndexFromClass(className: string): number {
  const match = className.match(/\bz-\[(\d+)\]/);
  return match ? Number(match[1]) : 0;
}

describe('Guest Portal Pass 2 Anti-Churn UX Fixes (2026-12-19)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetCookieConsent();
    window.sessionStorage.clear();
    _resetTenantResolutionForTests();
    _setTenantContextForTests(null);
    _clearReviewSummaryCacheForTests();
    document.documentElement.style.scrollPaddingBottom = '';
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    _resetTenantResolutionForTests();
    _setTenantContextForTests(null);
    document.documentElement.style.scrollPaddingBottom = '';
    vi.unstubAllGlobals();
  });

  describe('1. P0 — DPDP Cookie Banner Brand, Overflow & Occlusion Clearance', () => {
    it('uses the active tenant brand name ("Atlas homes") on direct tenant sites instead of hardcoded "Atlastays", with safe fallback to "This site"', () => {
      _setTenantContextForTests({
        slug: 'atlas',
        name: 'Atlas homes',
        brandName: 'Atlas homes',
        isMarketplaceRoot: true,
        legalContactPack: {
          displayName: 'Atlas homes',
          showAtlasFooterCredit: false,
          isCustomDomain: true,
        },
      } as TenantInfo);

      const { unmount } = render(
        <MemoryRouter>
          <CookieConsentBanner />
        </MemoryRouter>,
      );
      const compactCopy = screen.getByTestId('cookie-consent-compact-copy');
      const desc = document.getElementById('cookie-consent-desc')!;
      expect(compactCopy.textContent).toContain('Atlas homes uses cookies');
      expect(desc.textContent).not.toContain('Atlastays uses cookies');
      unmount();

      // Safe fallback to "This site" when no tenant brand is resolved on a non-marketplace surface
      _setTenantContextForTests(null);
      render(
        <MemoryRouter>
          <CookieConsentBanner />
        </MemoryRouter>,
      );
      expect(screen.getByTestId('cookie-consent-compact-copy').textContent).toContain('This site uses cookies');
      expect(document.getElementById('cookie-consent-desc')!.textContent).not.toContain('Atlastays uses');

      cleanup();

      // Marketplace mode keeps "Atlastays"
      setMarketplaceMode(true);
      render(
        <MemoryRouter>
          <CookieConsentBanner />
        </MemoryRouter>,
      );
      expect(screen.getByTestId('cookie-consent-compact-copy').textContent).toContain('Atlastays uses cookies');
    });

    it('prevents "privacy notice" horizontal overflow on 360-390px mobile and publishes scroll-padding-bottom clearance', () => {
      render(
        <MemoryRouter>
          <CookieConsentBanner />
        </MemoryRouter>,
      );
      const banner = screen.getByTestId('cookie-consent-banner');
      const card = banner.firstElementChild as HTMLElement;
      const privacyLink = screen.getByRole('link', { name: 'privacy notice' });

      expect(banner.className).toContain('max-w-[100vw]');
      expect(card.className).toContain('max-w-full');
      expect(card.className).toContain('md:max-w-md');
      expect(privacyLink.className).toContain('break-words');
      expect(document.documentElement.style.scrollPaddingBottom).toContain('--atlas-cookie-bar-h');
    });

    it('renders mobile DateRangePickerPopover sheet above DPDP cookie banner and TalkToUsVoiceWidget', () => {
      const originalMatchMedia = window.matchMedia;
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('768px'),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));

      try {
        const anchorRef = { current: document.createElement('button') };
        const calRef = { current: null };
        render(
          <DateRangePickerPopover
            anchorRef={anchorRef}
            calendarRef={calRef}
            contentId="mob-cal"
            heading="Choose dates"
            labelId="mob-cal-label"
            loadingLabel="Loading"
            onClose={() => {}}
            open
          >
            <div>Calendar</div>
          </DateRangePickerPopover>,
        );
        const sheet = document.querySelector('.booking-calendar-popover') as HTMLElement;
        expect(extractZIndexFromClass(sheet.className)).toBeGreaterThanOrEqual(10050);
      } finally {
        window.matchMedia = originalMatchMedia;
      }
    });

    it('keeps GuestAssistant FAQs pill and PropertyQaSection Submit question clear of --atlas-cookie-bar-h', () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => '[]', json: async () => [] }));
      render(
        <MemoryRouter>
          <GuestAssistant listingId={5} />
          <PropertyQaSection listingId={5} />
        </MemoryRouter>,
      );

      const faqBtn = screen.getByTestId('guest-faq-trigger');
      expect(faqBtn.getAttribute('style') ?? '').toContain('--atlas-cookie-bar-h');

      const submitBtn = screen.getByRole('button', { name: /submit question/i });
      expect(submitBtn.getAttribute('style') ?? '').toContain('--atlas-cookie-bar-h');

      const defaultCss = readSrc('components/homepage_components/homepage_Propertydetails/Homepage_PropertyDetails.css');
      const heritageCss = readSrc('themes/heritage/PropertyDetails.css');
      expect(defaultCss).toContain('var(--atlas-cookie-bar-h, 0px)');
      expect(heritageCss).toContain('var(--atlas-cookie-bar-h, 0px)');
    });
  });

  describe('2. P0/P1 — Mobile Overflow, FAB Collision & Direct-Funnel Links', () => {
    it('wraps the neighbourhood ribbon on <=900px mobile instead of horizontal nowrap overflow', () => {
      const css = readSrc('components/homepage_components/atlas-home-v2.css');
      const mobileRibbonBlock = css.match(/@media\s*\(\s*max-width:\s*900px\s*\)\s*\{\s*\.ahv2-ribbon\s*\{[^}]+\}/)?.[0] ?? '';
      expect(mobileRibbonBlock).toContain('flex-wrap: wrap');
      expect(mobileRibbonBlock).toContain('overflow-x: hidden');
      expect(mobileRibbonBlock).not.toContain('flex-wrap: nowrap');
    });

    it('guards direct-booking promo and neighbourhood ribbon in PHONE_ONLY_SELECTOR and hides SupportWidget on bounding-box overlap', () => {
      expect(PHONE_ONLY_SELECTOR).toContain('[data-testid="home-direct-booking-promo"]');
      expect(PHONE_ONLY_SELECTOR).toContain('.ahv2-ribbon');

      // Simulate laptop collision where SupportWidget rect overlaps .ahv2-ribbon rect
      const ribbon = document.createElement('section');
      ribbon.className = 'ahv2-ribbon';
      ribbon.getBoundingClientRect = () =>
        ({ left: 1000, right: 1340, top: 680, bottom: 740, width: 340, height: 60, x: 1000, y: 680, toJSON: () => ({}) }) as DOMRect;
      document.body.appendChild(ribbon);

      const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        if (this.getAttribute('data-testid') === 'support-widget-trigger') {
          return { left: 1140, right: 1346, top: 690, bottom: 748, width: 206, height: 58, x: 1140, y: 690, toJSON: () => ({}) } as DOMRect;
        }
        return { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
      });

      try {
        render(
          <MemoryRouter initialEntries={['/']}>
            <SupportWidget />
          </MemoryRouter>,
        );
        const trigger = screen.getByTestId('support-widget-trigger');
        expect(trigger).toHaveAttribute('data-collision-hidden', 'true');
        expect(trigger.style.visibility).toBe('hidden');
        expect(trigger.style.pointerEvents).toBe('none');
      } finally {
        rectSpy.mockRestore();
        ribbon.remove();
      }
    });

    it('turns "Pick dates" into a >=44px button that scrolls to and opens the hero date picker instead of a dead "/" self-link', () => {
      _setTenantContextForTests({
        slug: 'atlas',
        name: 'Atlas homes',
        brandName: 'Atlas homes',
        isMarketplaceRoot: false,
        paymentProvider: 'RAZORPAY',
        bookingMode: 'ONLINE',
      } as TenantInfo);

      render(
        <MemoryRouter initialEntries={['/']}>
          <BookingProvider>
            <Slider />
          </BookingProvider>
        </MemoryRouter>,
      );

      const pickDates = screen.getByTestId('home-direct-booking-promo-dates');
      expect(pickDates.tagName).toBe('BUTTON');
      expect(pickDates.className).toContain('min-h-[44px]');

      fireEvent.click(pickDates);

      const checkInToggle = screen.getByTestId('hero-date-toggle');
      expect(checkInToggle).toHaveAttribute('aria-expanded', 'true');
      const calDialog = screen.getByRole('dialog');
      expect(calDialog).toBeInTheDocument();
      expect(calDialog.contains(document.activeElement)).toBe(true);
    });

    it('keeps "Why direct booking matters" inside the host direct-booking funnel (never links to atlaspms.in/airbnb-2026-tnc)', () => {
      _setTenantContextForTests({
        slug: 'atlas',
        name: 'Atlas homes',
        brandName: 'Atlas homes',
        isMarketplaceRoot: false,
        paymentProvider: 'RAZORPAY',
        bookingMode: 'ONLINE',
      } as TenantInfo);

      render(
        <MemoryRouter initialEntries={['/']}>
          <BookingProvider>
            <Slider />
          </BookingProvider>
        </MemoryRouter>,
      );

      const promo = screen.getByTestId('home-direct-booking-promo');
      expect(promo.innerHTML).not.toContain('atlaspms.in');
      expect(promo.innerHTML).not.toContain('airbnb-2026-tnc');

      const whyBtn = screen.getByTestId('home-direct-booking-promo-why');
      expect(whyBtn.tagName).toBe('BUTTON');
      expect(whyBtn.className).toContain('min-h-[44px]');

      // When #why-direct exists on the page, scrolls straight to it
      const whySection = document.createElement('section');
      whySection.id = 'why-direct';
      const scrollSpy = vi.fn();
      whySection.scrollIntoView = scrollSpy;
      document.body.appendChild(whySection);

      fireEvent.click(whyBtn);
      expect(scrollSpy).toHaveBeenCalled();
      whySection.remove();

      // When #why-direct is absent, opens an in-page benefits dialog instead of leaking off-site
      fireEvent.click(whyBtn);
      expect(screen.getByRole('dialog', { name: /why direct booking matters/i })).toBeInTheDocument();
    });
  });

  describe('3. P1 — Listing Detail & Booking Ergonomics', () => {
    it('uses a wrapping 2-column minmax(0, 1fr) timeline grid in both themes so step 4 ("Confirmation") never clips on 1366x768', () => {
      for (const rel of [
        'components/homepage_components/homepage_Propertydetails/Homepage_PropertyDetails.css',
        'themes/heritage/PropertyDetails.css',
      ]) {
        const css = readSrc(rel);
        expect(css).toMatch(/\.pp-timeline\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
        expect(css).toMatch(/\.pp-timeline-step\s*\{[^}]*min-width:\s*0/);
      }
    });

    it('hides scrollbars and wraps quick-preset chips cleanly on mobile date pickers so "This week" never clips', () => {
      const calCss = readSrc('components/availability/AtlasBookingCalendar.css');
      const pickerCss = readSrc('components/date/AtlasDateRangePicker.css');

      expect(calCss).toContain('scrollbar-width: none');
      expect(calCss).toContain('.bc-presets::-webkit-scrollbar');
      expect(calCss).toMatch(/@media\s*\(\s*max-width:\s*760px\s*\)[\s\S]*?\.bc-presets\s*\{[^}]*flex-wrap:\s*wrap/);

      expect(pickerCss).toContain('scrollbar-width: none');
      expect(pickerCss).toContain('.adr-presets::-webkit-scrollbar');
      expect(pickerCss).toMatch(/@media\s*\(\s*max-width:\s*768px\s*\)[\s\S]*?\.adr-presets[\s\S]*?flex-wrap:\s*wrap/);
    });

    it('enforces >=44px tap targets on See cancellation policy, Navbar Saved/Book Now, and Footer contact links', () => {
      const sliderSrc = readSrc('components/homepage_components/slider/Slider.tsx');
      expect(sliderSrc).toMatch(/hero-cancellation-policy-link[\s\S]*?min-h-\[44px\]|min-h-\[44px\][\s\S]*?hero-cancellation-policy-link/);

      const navbarSrc = readSrc('components/commonComponents/navbar/Navbar.tsx');
      expect(navbarSrc).toContain('navbar-right');
      const navbarCss = readSrc('components/commonComponents/navbar/navbar.css');
      expect(navbarCss).toMatch(/\.navbar-main\s+\.nav-link[\s\S]*?min-height:\s*44px/);
      expect(navbarCss).toMatch(/\.navbar-account-avatar\s*\{[^}]*height:\s*44px/);

      const footerSrc = readSrc('components/commonComponents/footer/Footer.tsx');
      expect(footerSrc).toMatch(/mailto:\$\{email\}[\s\S]*?min-h-11/);
      expect(footerSrc).toMatch(/href=\{getTelLink\([^)]*\)\}[\s\S]*?min-h-11/);
    });

    it('caps Similar stays to 3 balanced cards and resolves canonical listing slugs over generic propertyName', () => {
      expect(resolveSimilarStaySlug({ id: 2, slug: 'atlas201', name: 'Atlas201', propertyName: 'Atlas Homes' })).toBe('atlas201');
      expect(resolveSimilarStaySlug({ id: 2, name: 'Atlas201', propertyName: 'Atlas Homes' })).toBe('atlas201');
      expect(resolveSimilarStaySlug({ id: 451, propertyName: 'Compact Room' })).toBe('compact-room');

      const defaultDetails = readSrc('components/homepage_components/homepage_Propertydetails/Homepage_PropertyDetails.tsx');
      const heritageDetails = readSrc('themes/heritage/PropertyDetails.tsx');
      expect(defaultDetails).toContain('selectSimilarStaysForParty(keepSimilarStaysInSameCity(s.items, data.city), targetPartyGuests, 3)');
      expect(heritageDetails).toContain('selectSimilarStaysForParty(keepSimilarStaysInSameCity(s.items, data.city), targetPartyGuests, 3)');
      expect(defaultDetails).toContain('resolveSimilarStaySlug(it)');
      expect(heritageDetails).toContain('resolveSimilarStaySlug(it)');
    });

    it('dedupes ReviewSummary under React StrictMode without aborting and evicts failed fetches instead of caching null', async () => {
      let attempt = 0;
      const signals: AbortSignal[] = [];
      const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
        attempt += 1;
        if (init?.signal) signals.push(init.signal);
        if (attempt === 1) {
          throw new DOMException('Aborted', 'AbortError');
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            listingId: 5,
            reviewCount: 4,
            sentiment: 'positive',
            positivePercent: 95,
            topKeywords: ['clean', 'peaceful'],
          }),
        } as unknown as Response;
      });
      vi.stubGlobal('fetch', fetchMock);

      // First attempt fails transiently — must NOT poison the cache for subsequent mount
      const first = render(<ReviewSummary listingId={5} />);
      await settle();
      first.unmount();

      // Second mount in StrictMode (double mount/unmount/mount) must fire ONLY ONE fetch with zero abort
      render(
        <StrictMode>
          <ReviewSummary listingId={5} />
        </StrictMode>,
      );
      await settle();
      await act(async () => {
        await new Promise((r) => setTimeout(r, 80));
      });

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(signals[1]?.aborted).toBe(false);
      expect(screen.getByText(/Mostly positive/)).toBeInTheDocument();
    });
  });
});
