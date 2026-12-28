import fs from 'node:fs';
import path from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AirbnbSearchBar from '@/components/marketplace/airbnbSearch/AirbnbSearchBar';
import { resetCookieConsent } from '@/utils/cookieConsent';
import { _resetTenantResolutionForTests, setMarketplaceMode } from '@/tenant/tenantResolver';
import { _setTenantContextForTests } from '@/tenant/tenantContext';
import { BookingProvider } from '@/contexts/BookingContext';

vi.mock('@/utils/analytics', () => ({ trackEvent: vi.fn() }));
vi.mock('@/hooks/useTenantListings', () => ({
  useTenantListings: () => ({ listings: [], properties: [], state: 'success', refetch: vi.fn() }),
}));

const readSrc = (relPath: string) =>
  fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');

describe('CRO Tri-Device Anti-Churn UX Fixes (2026-12-27)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
    resetCookieConsent();
    _resetTenantResolutionForTests();
    _setTenantContextForTests(null);
  });

  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    _resetTenantResolutionForTests();
    _setTenantContextForTests(null);
  });

  it('enforces >=44px touch targets (min-h-11) on AirbnbSearchBar When, Guests, and Clear all buttons', () => {
    setMarketplaceMode(true);
    render(
      <MemoryRouter initialEntries={['/search?brand=atlastays&city=Hyderabad']}>
        <BookingProvider>
          <AirbnbSearchBar />
        </BookingProvider>
      </MemoryRouter>,
    );

    const whenBtn = screen.getByTestId('airbnb-search-when');
    const guestsBtn = screen.getByTestId('airbnb-search-guests-trigger');
    const clearBtn = screen.getByTestId('airbnb-search-clear');

    expect(whenBtn.className).toContain('min-h-11');
    expect(guestsBtn.className).toContain('min-h-11');
    expect(clearBtn.className).toContain('min-h-11');

    // Interactive contract preserved: Clear all remains clickable without error
    fireEvent.click(clearBtn);
  });

  it('renders DPDP CookieConsentBanner inline on /search and keeps AirbnbSearchBar in static flow (no mobile H1 overlap)', () => {
    const appSrc = readSrc('App.tsx');
    expect(appSrc).toContain("const isSearchConsentRoute = location.pathname === '/search';");
    expect(appSrc).toMatch(/isInlineConsentRoute\s*=\s*isCheckoutConsentRoute\s*\|\|\s*isListingDetailConsentRoute\s*\|\|\s*isSearchConsentRoute/);

    const searchSrc = readSrc('pages/SearchPage.tsx');
    expect(searchSrc).toContain('data-testid="search-inline-cookie-consent"');
    expect(searchSrc).toContain('<CookieConsentBanner inline />');
    expect(searchSrc).toContain('data-testid="search-marketplace-bar-wrap"');
    expect(searchSrc).not.toContain('sticky top-[var(--nav-height)]');
    expect(searchSrc).toMatch(/min-h-11 max-w-full items-center gap-1 rounded-full/);
  });

  it('prevents 360px date-year clipping, enforces 16px mobile search inputs, stacks laptop card title-row, and tightens <=520px hero rhythm', () => {
    const searchCss = readSrc('pages/search-page.css');
    expect(searchCss).toContain('.search-filters__row--scope input { min-height: 44px; font-size: 16px; padding-inline: 8px; }');
    expect(searchCss).toContain('@media (min-width: 440px) and (max-width: 600px)');
    expect(searchCss).not.toContain('@media (min-width: 360px) and (max-width: 600px)');
    expect(searchCss).toContain('.search-card__title-row { grid-template-columns: 1fr; gap: 0.35rem; }');
    expect(searchCss).toContain('.search-card__loc { justify-self: start; max-width: 100%; }');

    const homeCss = readSrc('components/homepage_components/home-first-glance.css');
    expect(homeCss).toContain('.home-first-glance [data-testid=home-direct-booking-promo] {padding:8px 12px;}');
    expect(homeCss).toContain('.home-first-glance .field-card {min-height:52px;padding:6px 8px;gap:2px;}');

    const destStripSrc = readSrc('components/marketplace/ExploreDestinationsStrip.tsx');
    expect(destStripSrc).toContain('inline-flex min-h-11 items-center');
  });
});
