/**
 * GUEST-195 (P1): 1366x768 topbar brand truncation & 2-line nav wrap, 360px homepage
 * "Chat with us" collision with guarantee pills, listing sticky Reserve bar
 * --pp-sticky-bar-offset publication on :root, and residual <44px mobile touch targets.
 */
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Navbar from '@/components/commonComponents/navbar/Navbar';
import SupportWidget from '@/components/support/SupportWidget';
import { PropertyMobileStickyBar } from '@/components/property/PropertyMobileStickyBar';
import { STICKY_BAR_OFFSET_VAR } from '@/components/property/propertyHelpEvents';
import GuestGroupAndQuoteForms from '@/components/inquiries/GuestGroupAndQuoteForms';
import { DateRangePickerPopover } from '@/components/homepage_components/hotelBooking_form/DateRangePickerPopover';
import PropertyModal from '@/components/homepage_components/propertymodal/PropertyModal';
import Slider from '@/components/homepage_components/slider/Slider';
import { PHONE_ONLY_SELECTOR } from '@/hooks/useBookingContentVisible';
import { BookingProvider } from '@/contexts/BookingContext';
import { CurrencyProvider } from '@/contexts/CurrencyContext';
import { _setTenantContextForTests, type TenantInfo } from '@/tenant/tenantContext';
import { _resetTenantResolutionForTests } from '@/tenant/tenantResolver';

vi.mock('@/lib/events', () => ({ track: vi.fn() }));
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

describe('GUEST-195 — Topbar nowrap/brand fit, 360px guarantee collision, sticky Reserve offset & >=44px tap targets', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _resetTenantResolutionForTests();
    _setTenantContextForTests({
      slug: 'atlas-showcase',
      name: 'Atlas Homestays',
      brandName: 'Atlas Homestays',
      paymentProvider: 'RAZORPAY',
      bookingMode: 'ONLINE',
    } as TenantInfo);
    document.documentElement.style.removeProperty(STICKY_BAR_OFFSET_VAR);
    document.body.style.removeProperty(STICKY_BAR_OFFSET_VAR);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    _resetTenantResolutionForTests();
    _setTenantContextForTests(null);
    document.documentElement.style.removeProperty(STICKY_BAR_OFFSET_VAR);
    document.body.style.removeProperty(STICKY_BAR_OFFSET_VAR);
  });

  it('keeps desktop Navbar links single-line (white-space: nowrap), tightens 1024-1400px spacing for 1366px brand fit, and gives .navbar-brand-link >=44px touch height', () => {
    const navbarCss = readSrc('components/commonComponents/navbar/navbar.css');

    // .navbar-brand-link carries min-height: 44px
    expect(navbarCss).toMatch(/\.navbar-brand-link\s*\{[^}]*min-height:\s*44px/);

    // .navbar-center .nav-link carries white-space: nowrap and flex-shrink: 0
    expect(navbarCss).toMatch(/\.navbar-main\s+\.nav-link,\s*\.navbar-center\s+\.nav-link\s*\{[^}]*white-space:\s*nowrap/);
    expect(navbarCss).toMatch(/\.navbar-main\s+\.nav-link,\s*\.navbar-center\s+\.nav-link\s*\{[^}]*flex-shrink:\s*0/);

    // Laptop 1024px-1400px media rule tightens spacing/brand typography so ~18-char titles fit untruncated at 1366px
    expect(navbarCss).toMatch(/@media\s*\(\s*min-width:\s*1024px\s*\)\s*and\s*\(\s*max-width:\s*1400px\s*\)/);

    render(
      <MemoryRouter initialEntries={['/homes/atlas-showcase/101']}>
        <CurrencyProvider>
          <BookingProvider>
            <Navbar />
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );

    // TASK-8215 accessible brand link preserved with >=44px mobile touch height
    const brandLink = screen.getByRole('link', { name: /Atlas Homestays — home/i });
    expect(brandLink.className).toContain('navbar-brand-link');
    expect(brandLink.className).toContain('min-h-[44px]');

    // Desktop nav links & Trips dropdown trigger enforce single-line nowrap
    const staysLink = screen.getByRole('link', { name: /^Stays$/i });
    const tripsBtn = screen.getByTestId('navbar-trips-menu');
    expect(staysLink.className).toContain('whitespace-nowrap');
    expect(staysLink.className).toContain('shrink-0');
    expect(tripsBtn.className).toContain('whitespace-nowrap');
    expect(tripsBtn.className).toContain('shrink-0');
  });

  it('guards homepage guarantee pills in SupportWidget COLLISION_GUARD_SELECTOR and hides "Chat with us" when overlapping [data-testid="hero-guarantees"] on 360px mobile', () => {
    const supportWidgetSrc = readSrc('components/support-drawer/SupportWidget.tsx');
    expect(supportWidgetSrc).toContain('[data-testid="hero-guarantees"]');
    expect(supportWidgetSrc).toContain('.ahv2-guarantees');
    expect(PHONE_ONLY_SELECTOR).toContain('[data-testid="hero-guarantees"]');
    expect(PHONE_ONLY_SELECTOR).toContain('.ahv2-guarantees');

    const { unmount: unmountSlider } = render(
      <MemoryRouter initialEntries={['/']}>
        <BookingProvider>
          <Slider />
        </BookingProvider>
      </MemoryRouter>,
    );
    const guaranteesList = screen.getByTestId('hero-guarantees');
    expect(guaranteesList).toHaveClass('ahv2-guarantees');
    expect(guaranteesList).toHaveTextContent(/instant confirmation/i);
    unmountSlider();

    // Simulate 360x800 collision where SupportWidget trigger overlaps [data-testid="hero-guarantees"]
    const guaranteesNode = document.createElement('ul');
    guaranteesNode.setAttribute('data-testid', 'hero-guarantees');
    guaranteesNode.className = 'ahv2-guarantees';
    guaranteesNode.getBoundingClientRect = () =>
      ({ left: 16, right: 344, top: 690, bottom: 760, width: 328, height: 70, x: 16, y: 690, toJSON: () => ({}) }) as DOMRect;
    document.body.appendChild(guaranteesNode);

    const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute('data-testid') === 'support-widget-trigger') {
        return { left: 210, right: 344, top: 720, bottom: 778, width: 134, height: 58, x: 210, y: 720, toJSON: () => ({}) } as DOMRect;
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
      guaranteesNode.remove();
    }
  });

  it('publishes live sticky Reserve bar height to --pp-sticky-bar-offset on document.documentElement (:root) and resets to 0px on unmount', () => {
    const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const height = this.classList.contains('pp-m-sticky') ? 78 : 0;
      return { x: 0, y: 0, top: 0, left: 0, right: 360, bottom: height, width: 360, height, toJSON: () => ({}) } as DOMRect;
    });

    try {
      const { unmount } = render(
        <PropertyMobileStickyBar
          bookable
          nightlyFallback={5000}
          nightlyIsSynthetic={false}
          summary={null}
          onReserveClick={() => {}}
        />,
      );

      expect(document.documentElement.style.getPropertyValue(STICKY_BAR_OFFSET_VAR)).toBe('78px');
      expect(document.body.style.getPropertyValue(STICKY_BAR_OFFSET_VAR)).toBe('78px');

      unmount();

      expect(document.documentElement.style.getPropertyValue(STICKY_BAR_OFFSET_VAR)).toBe('0px');
      expect(document.body.style.getPropertyValue(STICKY_BAR_OFFSET_VAR)).toBe('');
    } finally {
      rectSpy.mockRestore();
    }

    const detailsCss = readSrc('components/homepage_components/homepage_Propertydetails/Homepage_PropertyDetails.css');
    expect(detailsCss).toContain('var(--pp-sticky-bar-offset, 0px)');
    expect(detailsCss).toMatch(/\.pp-crumbs\s+a\s*\{[^}]*min-height:\s*44px/);
  });

  it('raises GuestGroupAndQuoteForms buttons, mobile DateRangePickerPopover close button, and PropertyModal close button to >=44x44px touch targets', () => {
    const { unmount: unmountForms } = render(
      <GuestGroupAndQuoteForms
        listingId={101}
        listingName="Atlas Showcase Villa"
        defaultCity="Hyderabad"
        tenantSlug="atlas-showcase"
      />,
    );

    const groupBtn = screen.getByTestId('booking-for-group-trigger');
    const quoteBtn = screen.getByTestId('send-me-quote-trigger');
    expect(Number.parseInt(groupBtn.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    expect(Number.parseInt(quoteBtn.style.minHeight, 10)).toBeGreaterThanOrEqual(44);

    fireEvent.click(groupBtn);
    const modalClose = screen.getByTestId('guest-inquiry-close');
    expect(Number.parseInt(modalClose.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    expect(Number.parseInt(modalClose.style.minWidth, 10)).toBeGreaterThanOrEqual(44);
    unmountForms();

    // Mobile DateRangePickerPopover close button uses >=44x44px (no h-8 w-8)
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
      const { unmount: unmountPopover } = render(
        <DateRangePickerPopover
          anchorRef={anchorRef}
          calendarRef={calRef}
          contentId="guest195-cal"
          heading="Choose dates"
          labelId="guest195-cal-label"
          loadingLabel="Loading"
          onClose={() => {}}
          open
        >
          <div>Grid</div>
        </DateRangePickerPopover>,
      );
      const closePickerBtn = screen.getByRole('button', { name: /close date picker/i });
      expect(closePickerBtn.className).not.toContain('h-8');
      expect(closePickerBtn.className).not.toContain('w-8');
      expect(closePickerBtn.className).toContain('h-11');
      expect(closePickerBtn.className).toContain('w-11');
      unmountPopover();
    } finally {
      window.matchMedia = originalMatchMedia;
    }

    // PropertyModal close button uses >=44x44px (no h-8 w-8)
    render(
      <MemoryRouter>
        <PropertyModal
          property={{
            id: 101,
            property_name: 'Atlas Showcase Villa',
            property_img: ['https://cdn.example.com/1.jpg'],
            property_location: 'Hyderabad',
            property_description: 'Bright 2BHK suite',
            property_amenities: [],
          }}
          onClose={() => {}}
        />
      </MemoryRouter>,
    );
    const closePreviewBtn = screen.getByRole('button', { name: /close property preview/i });
    expect(closePreviewBtn.className).not.toContain('h-8');
    expect(closePreviewBtn.className).not.toContain('w-8');
    expect(closePreviewBtn.className).toContain('h-11');
    expect(closePreviewBtn.className).toContain('w-11');
  });
});
