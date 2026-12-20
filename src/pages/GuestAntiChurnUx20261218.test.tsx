import fs from 'node:fs';
import path from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CookieConsentBanner from '@/components/CookieConsentBanner';
import SupportWidget from '@/components/support/SupportWidget';
import CancellationMilestoneTimeline from '@/components/booking/CancellationMilestoneTimeline';
import ReviewFilterSortControls from '@/components/property/ReviewFilterSort';
import { PrivatePromoAndBlendedStayCard } from '@/components/availability/PrivatePromoAndBlendedStayCard';
import { DateRangePickerPopover } from '@/components/homepage_components/hotelBooking_form/DateRangePickerPopover';
import { AtlasBookingCalendar } from '@/components/availability/AtlasBookingCalendar';
import { SearchAvailabilityWidget } from '@/components/availability/SearchAvailabilityWidget';
import { PHONE_ONLY_SELECTOR } from '@/hooks/useBookingContentVisible';
import { BookingProvider } from '@/contexts/BookingContext';
import { ListingPhotosProvider } from '@/contexts/ListingPhotosContext';
import { resetCookieConsent } from '@/utils/cookieConsent';
import GuestDetailsPage from '@/pages/booking/GuestDetailsPage';
import { settle } from '@/test/settle';

vi.mock('@/lib/events', () => ({ track: vi.fn() }));
vi.mock('@/utils/analytics', () => ({ trackEvent: vi.fn() }));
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

const mockFetchListingById = vi.fn();
vi.mock('@/api/listingClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/listingClient')>();
  return {
    ...actual,
    fetchListingById: (...args: unknown[]) => mockFetchListingById(...args),
  };
});

window.HTMLElement.prototype.scrollIntoView = vi.fn();

const readSrc = (relPath: string) =>
  fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');

function extractZIndexFromClass(className: string): number {
  const match = className.match(/\bz-\[(\d+)\]/);
  return match ? Number(match[1]) : 0;
}

describe('Guest Portal 3-Device Anti-Churn UX Fixes (2026-12-18)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetCookieConsent();
    window.sessionStorage.clear();
    mockFetchListingById.mockResolvedValue({
      id: 42,
      name: 'Sunset Villa',
      coverPhotoUrl: 'https://cdn.example.com/sunset-villa-cover.jpg',
      photoUrls: ['https://cdn.example.com/sunset-villa-cover.jpg'],
    });
  });

  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
  });

  describe('1. P0 — DPDP Cookie Consent Banner Collisions, Overflow & Typo', () => {
    it('keeps CookieConsentBanner z-index strictly below DateRangePickerPopover and AtlasBookingCalendar', () => {
      render(
        <MemoryRouter>
          <CookieConsentBanner />
        </MemoryRouter>,
      );
      const cookieBanner = screen.getByTestId('cookie-consent-banner');
      const cookieZ = extractZIndexFromClass(cookieBanner.className);
      expect(cookieZ).toBeGreaterThan(50);
      expect(cookieZ).toBeLessThan(90);
      expect(cookieBanner.className).not.toContain('z-[9999]');

      const anchorRef = { current: document.createElement('button') };
      const calRef = { current: null };
      render(
        <DateRangePickerPopover
          anchorRef={anchorRef}
          calendarRef={calRef}
          contentId="test-cal"
          heading="Choose dates"
          labelId="test-cal-label"
          loadingLabel="Loading"
          onClose={() => {}}
          open
        >
          <div>Grid</div>
        </DateRangePickerPopover>,
      );
      const desktopCal = document.querySelector('.booking-calendar-popover') as HTMLElement;
      const calZ = extractZIndexFromClass(desktopCal.className);
      expect(calZ).toBeGreaterThan(cookieZ);

      render(
        <AtlasBookingCalendar
          open
          onClose={() => {}}
          anchorRef={anchorRef}
          value={{ startDate: null, endDate: null }}
          onChange={() => {}}
          today={new Date(2026, 11, 18)}
          minDate={new Date(2026, 11, 18)}
          maxDate={new Date(2027, 11, 18)}
          disabledDay={() => false}
          dateStatusMap={new Map()}
          calendarDailyPrices={new Map()}
          fallbackPrice={6000}
          pricingLoading={false}
          shownDate={new Date(2026, 11, 1)}
          onShownDateChange={() => {}}
        />,
      );
      const bookingCal = document.querySelector('.bc-popover') as HTMLElement;
      expect(Number(bookingCal.style.zIndex)).toBeGreaterThan(cookieZ);
    });

    it('renders "privacy notice for" with proper spacing (never "privacy noticefor") and avoids mobile horizontal overflow', () => {
      render(
        <MemoryRouter>
          <CookieConsentBanner />
        </MemoryRouter>,
      );
      const desc = document.getElementById('cookie-consent-desc')!;
      expect(desc.textContent).toContain('privacy notice for details');
      expect(desc.textContent).not.toContain('privacy noticefor');
      // Must wrap cleanly on 360px/390px instead of single-line truncating/overflowing the link
      expect(desc.className).not.toContain('truncate');
      expect(desc.className).toContain('break-words');
      const card = screen.getByTestId('cookie-consent-banner').firstElementChild as HTMLElement;
      expect(card.className).toContain('overflow-hidden');
    });

    it('offsets SupportWidget above --atlas-cookie-bar-h and hides floating chat on /book/:propertySlug/:unitSlug/details checkout', () => {
      render(
        <MemoryRouter initialEntries={['/about']}>
          <SupportWidget />
        </MemoryRouter>,
      );
      const trigger = screen.getByTestId('support-widget-trigger');
      const style = trigger.getAttribute('style') ?? '';
      expect(style).toContain('--atlas-cookie-bar-h');

      cleanup();

      render(
        <MemoryRouter initialEntries={['/book/atlas-homes/101/details']}>
          <SupportWidget />
        </MemoryRouter>,
      );
      expect(screen.queryByTestId('support-widget-trigger')).toBeNull();
    });

    it('adds --atlas-cookie-bar-h clearance to Checkout layout padding and scroll-margin-bottom', () => {
      const guestDetailsSrc = readSrc('pages/booking/GuestDetailsPage.tsx');
      expect(guestDetailsSrc).toContain('var(--atlas-cookie-bar-h, 0px)');
      expect(guestDetailsSrc).toContain('scroll-margin-bottom:');
    });
  });

  describe('2. P1 — Homepage Hero "Check availability" Clipping & Chat Widget Guard', () => {
    it('gives the hero CTA card full width at narrow mobile viewports (<=520px) and avoids hard nowrap clipping', () => {
      const css = readSrc('components/homepage_components/home-first-glance.css');
      expect(css).toMatch(/@media\s*\(\s*max-width:\s*520px\s*\)[\s\S]*?\.hf-cta-card[\s\S]*?grid-column:\s*1\s*\/\s*-1/);

      render(
        <MemoryRouter>
          <BookingProvider>
            <SearchAvailabilityWidget />
          </BookingProvider>
        </MemoryRouter>,
      );
      const submitBtn = screen.getByTestId('hero-search-submit');
      expect(submitBtn.className).not.toMatch(/(?:^|\s)whitespace-nowrap(?:\s|$)/);
    });

    it('guards hero search form and guarantee chips in PHONE_ONLY_SELECTOR so Chat with us never obscures them on 360px/390px', () => {
      expect(PHONE_ONLY_SELECTOR).toContain('[data-testid="search-input"]');
      expect(PHONE_ONLY_SELECTOR).toContain('.ahv2-chip-row');
    });
  });

  describe('3. P1 — Date Picker Modal Collisions & Styling', () => {
    it('lifts hero stacking context above sticky navbar when calendar popover is open', () => {
      const heroCss = readSrc('components/homepage_components/atlas-home-v2.css');
      expect(heroCss).toContain('.ahv2-hero:has(.booking-calendar-popover)');
      expect(heroCss).toMatch(/\.ahv2-hero:has\(\.booking-calendar-popover\)\s*\{[^}]*z-index:\s*110/);
    });

    it('positions the today dot at top-right of the day cell instead of bottom of .bc-num where it overlaps nightly price', () => {
      const calCss = readSrc('components/availability/AtlasBookingCalendar.css');
      expect(calCss).not.toContain('.bc-cell.bc-today .bc-num::after');
      expect(calCss).toMatch(/\.bc-cell\.bc-today::after\s*\{[^}]*top:\s*5px;[^}]*right:\s*6px;/);
    });

    it('sets appearance: none and single clean chevron on month/year selects and bounds quick preset chip scroll', () => {
      const pickerCss = readSrc('components/date/AtlasDateRangePicker.css');
      expect(pickerCss).toContain('.rdrMonthAndYearPickers select');
      expect(pickerCss).toContain('appearance: none !important');
      expect(pickerCss).toContain('-webkit-appearance: none !important');
      expect(pickerCss).toContain('overscroll-behavior-x: contain');

      const calCss = readSrc('components/availability/AtlasBookingCalendar.css');
      expect(calCss).toContain('overscroll-behavior-x: contain');
    });
  });

  describe('4. P1 — Listing Detail & Checkout Conversion Polish', () => {
    it('never displays a past "Full refund cutoff" date when booking inside the cancellation window', () => {
      // Booking on Dec 18 for Dec 22 where 7-day cutoff was Dec 15 (past!)
      render(
        <CancellationMilestoneTimeline
          checkInDate="2026-12-22"
          cancellationTier={null}
          bookingCreatedAt={new Date('2026-12-18T12:00:00Z')}
        />,
      );
      const card = screen.getByTestId('cancellation-milestone-timeline');
      expect(screen.queryByTestId('cancellation-full-refund-cutoff')).toBeNull();
      expect(screen.getByTestId('cancellation-cutoff-passed')).toBeInTheDocument();
      expect(card.textContent).toContain('Full refund window passed');
      expect(card.textContent).not.toContain('15 Dec');
      expect(card.textContent).not.toContain('Cancel before this cutoff for a full 100% refund');

      cleanup();

      // Strict tier inside 7-day window also never shows past date in non-refundable step
      render(
        <CancellationMilestoneTimeline
          checkInDate="2026-12-22"
          cancellationTier="Strict"
          bookingCreatedAt={new Date('2026-12-18T12:00:00Z')}
        />,
      );
      const strictCard = screen.getByTestId('cancellation-milestone-timeline');
      expect(strictCard.textContent).toContain('Full refund window passed');
      expect(strictCard.textContent).toContain('non-refundable');
      expect(strictCard.textContent).not.toContain('15 Dec');
    });

    it('binds the listing cover photo in Checkout recap & aside summary cards instead of only the monogram', async () => {
      window.sessionStorage.setItem(
        'atlas_guest_checkout_hold',
        JSON.stringify({
          holdId: 42,
          holdListingId: 42,
          holdExpiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
          holdPropertySlug: 'sunset-villa',
          holdUnitSlug: '42',
          holdListingName: 'Sunset Villa',
          checkIn: '2026-12-22',
          checkOut: '2026-12-24',
          guests: 2,
        }),
      );

      render(
        <MemoryRouter initialEntries={['/book/sunset-villa/42/details']}>
          <BookingProvider>
            <ListingPhotosProvider>
              <GuestDetailsPage />
            </ListingPhotosProvider>
          </BookingProvider>
        </MemoryRouter>,
      );
      await settle();

      const recapImg = screen.getByTestId('checkout-recap-cover-photo') as HTMLImageElement;
      const asideImg = screen.getByTestId('checkout-aside-cover-photo') as HTMLImageElement;
      expect(recapImg.src).toBe('https://cdn.example.com/sunset-villa-cover.jpg');
      expect(asideImg.src).toBe('https://cdn.example.com/sunset-villa-cover.jpg');

      // Clicking the DPDP consent row container padding toggles the required consent checkbox
      const consentCheckbox = screen.getByTestId('guest-booking-consent') as HTMLInputElement;
      expect(consentCheckbox.checked).toBe(false);
      fireEvent.click(screen.getByTestId('guest-booking-consent-row'));
      expect(consentCheckbox.checked).toBe(true);

      // Cover image error falls back gracefully to the monogram
      fireEvent.error(recapImg);
      expect(screen.queryByTestId('checkout-recap-cover-photo')).toBeNull();
    });

    it('prevents Listing mobile sticky bar from ellipsis-truncating stay guest label', () => {
      const stickyCss = readSrc('components/property/PropertyMobileStickyBar.css');
      expect(stickyCss).not.toMatch(/mobile-sticky-stay"\]\s*\{[^}]*text-overflow:\s*ellipsis/);
    });

    it('makes Checkout mobile sticky bottom bar full-width flex with iPhone safe-area max(12px, env(safe-area-inset-bottom))', () => {
      const guestDetailsSrc = readSrc('pages/booking/GuestDetailsPage.tsx');
      expect(guestDetailsSrc).toMatch(/\.gd-mobile-bar\s*\{[^}]*display:\s*flex;/);
      expect(guestDetailsSrc).toContain('max(12px, env(safe-area-inset-bottom))');
      expect(guestDetailsSrc).toMatch(/\.gd-mobile-bar-cta\s*\{[^}]*flex:\s*1\s+1\s+auto;/);
    });

    it('enforces >=44px mobile touch targets and >=16px iOS zoom-safe font sizes on interactive controls', () => {
      render(
        <ReviewFilterSortControls
          starFilter={null}
          sort="recent"
          onStarFilterChange={() => {}}
          onSortChange={() => {}}
          counts={{ all: 10, five: 8, four: 2 }}
        />,
      );
      const sortSelect = screen.getByTestId('review-sort-select') as HTMLSelectElement;
      expect(parseFloat(sortSelect.style.minHeight)).toBeGreaterThanOrEqual(44);
      expect(parseFloat(sortSelect.style.fontSize)).toBeGreaterThanOrEqual(16);
      for (const testId of ['review-filter-all', 'review-filter-5', 'review-filter-4']) {
        const pill = screen.getByTestId(testId);
        expect(parseFloat(pill.style.minHeight)).toBeGreaterThanOrEqual(44);
      }

      const guestDetailsSrc = readSrc('pages/booking/GuestDetailsPage.tsx');
      expect(guestDetailsSrc).toMatch(/\.gd-recap-edit-link\s*\{[^}]*min-height:\s*44px;/);
      expect(guestDetailsSrc).toMatch(/\.gd-input\s*\{[^}]*font-size:\s*16px;/);
      expect(guestDetailsSrc).toMatch(/\.gd-dial select\s*\{[^}]*font-size:\s*16px;/);

      const propCss = readSrc('components/homepage_components/homepage_Propertydetails/Homepage_PropertyDetails.css');
      expect(propCss).toMatch(/\.pp-btn-sm\s*\{[^}]*min-height:\s*44px;/);
      expect(propCss).toMatch(/\.pp-gallery-more\s*\{[^}]*min-height:\s*44px;/);
    });

    it('uses a non-truncating concise placeholder on the Listing voucher code input', () => {
      render(<PrivatePromoAndBlendedStayCard listingId={7} />);
      const input = screen.getByLabelText('Private offer voucher code') as HTMLInputElement;
      expect(input.placeholder.length).toBeLessThanOrEqual(20);
      expect(input.className).toContain('text-base');
    });
  });
});
