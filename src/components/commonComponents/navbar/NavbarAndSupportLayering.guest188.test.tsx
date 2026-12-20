import fs from 'node:fs';
import path from 'node:path';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Navbar from './Navbar';
import SupportWidget from '@/components/support/SupportWidget';
import CookieConsentBanner from '@/components/CookieConsentBanner';
import { DateRangePickerPopover } from '@/components/homepage_components/hotelBooking_form/DateRangePickerPopover';
import { AtlasBookingCalendar } from '@/components/availability/AtlasBookingCalendar';
import Lightbox from '@/components/ui/Lightbox';
import { BookingProvider } from '@/contexts/BookingContext';
import { CurrencyProvider } from '@/contexts/CurrencyContext';
import { resetCookieConsent } from '@/utils/cookieConsent';

vi.mock('@/utils/analytics', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/analytics')>();
  return { ...actual, trackEvent: vi.fn() };
});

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
  fs.readFileSync(path.resolve(__dirname, '../../..', relPath), 'utf8');

function parseRootZTokens(baseCss: string): Record<string, number> {
  const tokens: Record<string, number> = {};
  for (const match of baseCss.matchAll(/(--z-[a-z-]+)\s*:\s*(\d+)\s*;/g)) {
    tokens[match[1]] = Number(match[2]);
  }
  return tokens;
}

function resolveZIndexValue(expr: string, tokens: Record<string, number>): number {
  const trimmed = expr.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const varMatch = trimmed.match(/^var\(\s*(--z-[a-z-]+)(?:\s*,\s*(\d+))?\s*\)$/);
  if (varMatch) {
    const tokenVal = tokens[varMatch[1]];
    if (tokenVal !== undefined) return tokenVal;
    if (varMatch[2] !== undefined) return Number(varMatch[2]);
  }
  throw new Error(`Unable to resolve z-index expression: ${expr}`);
}

function resolveZFromTailwindClass(className: string, tokens: Record<string, number>): number {
  const match = className.match(/\bz-\[([^\]]+)\]/);
  if (!match) throw new Error(`No arbitrary z-[...] class found in: ${className}`);
  return resolveZIndexValue(match[1], tokens);
}

describe('GUEST-188 — Mobile hamburger menu collapse & SupportDrawer z-index layering', () => {
  let originalResizeObserver: typeof globalThis.ResizeObserver;

  beforeEach(() => {
    originalResizeObserver = globalThis.ResizeObserver;
    resetCookieConsent();
    window.sessionStorage.clear();
    document.documentElement.style.removeProperty('--measured-nav-height');
  });

  afterEach(() => {
    cleanup();
    globalThis.ResizeObserver = originalResizeObserver;
    window.sessionStorage.clear();
    document.documentElement.style.removeProperty('--measured-nav-height');
    vi.restoreAllMocks();
  });

  it('observes only the closed top bar (.navbar-topbar) and keeps --measured-nav-height frozen when .mobile-menu opens', () => {
    const observedElements: Element[] = [];
    const callbacks: ResizeObserverCallback[] = [];

    class MockResizeObserver implements ResizeObserver {
      private cb: ResizeObserverCallback;
      constructor(cb: ResizeObserverCallback) {
        this.cb = cb;
        callbacks.push(cb);
      }
      observe(target: Element) {
        observedElements.push(target);
      }
      unobserve() {}
      disconnect() {}
    }

    globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;

    let topBarHeight = 80;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute('data-testid') === 'navbar-topbar') {
        return { top: 0, left: 0, right: 360, bottom: topBarHeight, width: 360, height: topBarHeight, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
      }
      if (this.id === 'navbar_container') {
        const expanded = this.querySelector('#mobile-menu-panel') ? topBarHeight + 660 : topBarHeight;
        return { top: 0, left: 0, right: 360, bottom: expanded, width: 360, height: expanded, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
      }
      return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <CurrencyProvider>
          <BookingProvider>
            <Navbar />
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );

    const header = document.getElementById('navbar_container')!;
    const topBar = screen.getByTestId('navbar-topbar');

    // ResizeObserver must attach to the top bar only, never the full <header> containing .mobile-menu.
    expect(observedElements).toContain(topBar);
    expect(observedElements).not.toContain(header);
    expect(document.documentElement.style.getPropertyValue('--measured-nav-height')).toBe('80px');
    expect(header.className).not.toContain('navbar-container--menu-open');

    // Open mobile hamburger menu
    const hamburger = screen.getByRole('button', { name: /toggle navigation/i });
    fireEvent.click(hamburger);

    const panel = document.getElementById('mobile-menu-panel')!;
    expect(panel).toBeTruthy();
    expect(header.className).toContain('navbar-container--menu-open');
    expect(topBar.contains(panel)).toBe(false);

    // Every required mobile navigation destination renders inside the drawer
    expect(panel.textContent).toContain('Stays');
    expect(panel.textContent).toContain('Saved');
    expect(panel.textContent).toContain('My bookings');
    expect(panel.textContent).toContain('Account');
    expect(panel.textContent).toContain('Help');

    // Even if ResizeObserver fires while isMenuOpen is true (or header height balloons to 740px),
    // --measured-nav-height stays frozen at the closed top-bar height (80px) so .mobile-menu never collapses.
    topBarHeight = 740;
    act(() => {
      for (const cb of callbacks) {
        cb([], {} as ResizeObserver);
      }
    });
    expect(document.documentElement.style.getPropertyValue('--measured-nav-height')).toBe('80px');

    // When the mobile menu closes, --measured-nav-height re-syncs to the real closed top-bar height.
    topBarHeight = 88;
    fireEvent.click(hamburger);
    expect(document.getElementById('mobile-menu-panel')).toBeNull();
    expect(header.className).not.toContain('navbar-container--menu-open');
    expect(document.documentElement.style.getPropertyValue('--measured-nav-height')).toBe('88px');
  });

  it('layers open .mobile-menu and SupportDrawer above SupportWidgetTrigger and CookieConsentBanner while preserving calendars, Lightbox, and Dismiss 44x44', () => {
    const baseCss = readSrc('styles/themes/base.css');
    const navbarCss = readSrc('components/commonComponents/navbar/navbar.css');
    const tokens = parseRootZTokens(baseCss);

    expect(tokens['--z-sticky']).toBe(20);
    expect(tokens['--z-floating']).toBe(30);
    expect(tokens['--z-modal']).toBe(50);
    expect(tokens['--z-toast']).toBe(60);
    expect(tokens['--z-drawer']).toBe(70);

    // Closed navbar stays at --z-sticky; open mobile menu elevates navbar to --z-drawer; .mobile-menu receives full viewport height
    const closedNavMatch = navbarCss.match(/\.navbar-container\s*\{[^}]*z-index:\s*([^;]+);/);
    const openNavMatch = navbarCss.match(/\.navbar-container--menu-open\s*\{[^}]*z-index:\s*([^;]+);/);
    expect(closedNavMatch).not.toBeNull();
    expect(openNavMatch).not.toBeNull();

    const closedNavZ = resolveZIndexValue(closedNavMatch![1], tokens);
    const openNavZ = resolveZIndexValue(openNavMatch![1], tokens);
    expect(closedNavZ).toBe(20);
    expect(navbarCss).toMatch(/\.mobile-menu\s*\{[^}]*min-height:\s*calc\(100dvh\s*-\s*var\(--measured-nav-height,\s*64px\)\)/);
    expect(navbarCss).toMatch(/\.mobile-menu\s*\{[^}]*max-height:\s*calc\(100dvh\s*-\s*var\(--measured-nav-height,\s*64px\)\)/);

    render(
      <MemoryRouter initialEntries={['/about']}>
        <CurrencyProvider>
          <BookingProvider>
            <Navbar />
            <SupportWidget />
            <CookieConsentBanner />
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );

    const cookieBanner = screen.getByTestId('cookie-consent-banner');
    const cookieZ = resolveZFromTailwindClass(cookieBanner.className, tokens);
    expect(cookieZ).toBe(60);

    // Preserve GUEST-187 44x44px (h-11 w-11) Dismiss control on CookieConsentBanner
    const dismissBtn = screen.getByTestId('cookie-consent-dismiss');
    expect(dismissBtn.className).toContain('h-11');
    expect(dismissBtn.className).toContain('w-11');

    // Measure "Chat with us" trigger z-index (z-[var(--z-floating)] = 30)
    const trigger = screen.getByTestId('support-widget-trigger');
    const triggerZ = resolveZFromTailwindClass(trigger.className, tokens);
    expect(triggerZ).toBe(30);

    // Open mobile navigation menu -> header gets .navbar-container--menu-open (z=70 > 60 > 30)
    fireEvent.click(screen.getByRole('button', { name: /toggle navigation/i }));
    expect(document.getElementById('navbar_container')!.className).toContain('navbar-container--menu-open');
    expect(openNavZ).toBeGreaterThan(cookieZ);
    expect(openNavZ).toBeGreaterThan(triggerZ);

    // Open SupportDrawer ("Need a hand?") -> layers above BOTH CookieConsentBanner (60) and SupportWidgetTrigger (30)
    fireEvent.click(trigger);
    const supportDialog = screen.getByRole('dialog', { name: /need a hand/i });
    const supportDrawerZ = resolveZFromTailwindClass(supportDialog.className, tokens);
    expect(supportDrawerZ).toBeGreaterThan(cookieZ);
    expect(supportDrawerZ).toBeGreaterThan(triggerZ);

    // Preserve DateRangePickerPopover (110), AtlasBookingCalendar (10050), and Lightbox (9999) strictly above open drawers
    const anchorRef = { current: document.createElement('button') };
    const calRef = { current: null };
    render(
      <>
        <DateRangePickerPopover
          anchorRef={anchorRef}
          calendarRef={calRef}
          contentId="guest188-cal"
          heading="Choose dates"
          labelId="guest188-cal-label"
          loadingLabel="Loading"
          onClose={() => {}}
          open
        >
          <div>Grid</div>
        </DateRangePickerPopover>
        <AtlasBookingCalendar
          open
          onClose={() => {}}
          anchorRef={anchorRef}
          value={{ startDate: null, endDate: null }}
          onChange={() => {}}
          today={new Date(2026, 11, 19)}
          minDate={new Date(2026, 11, 19)}
          maxDate={new Date(2027, 11, 19)}
          disabledDay={() => false}
          dateStatusMap={new Map()}
          calendarDailyPrices={new Map()}
          fallbackPrice={6000}
          pricingLoading={false}
          shownDate={new Date(2026, 11, 1)}
          onShownDateChange={() => {}}
        />
        <Lightbox images={['https://cdn.example.com/room.jpg']} onClose={() => {}} />
      </>,
    );

    const desktopCal = document.querySelector('.booking-calendar-popover') as HTMLElement;
    const desktopCalZ = resolveZFromTailwindClass(desktopCal.className, tokens);
    const bookingCal = document.querySelector('.bc-popover') as HTMLElement;
    const bookingCalZ = Number(bookingCal.style.zIndex);
    const lightbox = document.querySelector('[class*="z-[9999]"]') as HTMLElement;
    const lightboxZ = resolveZFromTailwindClass(lightbox.className, tokens);

    expect(desktopCalZ).toBeGreaterThan(openNavZ);
    expect(desktopCalZ).toBeGreaterThan(supportDrawerZ);
    expect(bookingCalZ).toBeGreaterThan(openNavZ);
    expect(bookingCalZ).toBeGreaterThan(supportDrawerZ);
    expect(lightboxZ).toBeGreaterThan(openNavZ);
    expect(lightboxZ).toBeGreaterThan(supportDrawerZ);
  });
});
