/**
 * GUEST-190 (P1): Public Marketplace Mobile Ergonomics (Android 360px + iPhone 390px):
 * 1. iOS >=16px mobile font-size (text-base sm:text-sm) on airbnb-search-destination,
 *    marketplace-search, marketplace-new-wishlist-name, #marketplace-min-price, #marketplace-max-price.
 * 2. Mobile "Filters" control >=44px opening a visible bottom sheet / modal drawer with sticky
 *    Apply / Close footer, backdrop, and Escape dismissal.
 * 3. >=44px touch targets on Compare, meal-plan pills, mobile Map toggle, and mobile category pills
 *    with zero horizontal overflow at 360px/390px.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AirbnbSearchBar from '@/components/marketplace/airbnbSearch/AirbnbSearchBar';
import PriceRangeHistogram from '@/components/marketplace/PriceRangeHistogram';
import { settle } from '@/test/settle';

vi.mock('@/api/client', () => ({
  buildApiUrl: (p: string) => `https://api.test${p}`,
  getApiHeaders: (t?: string | null) => (t ? { 'X-Tenant-Slug': t } : { 'X-Tenant-Slug': 'atlas' }),
}));
vi.mock('@/api/publicCities', () => ({
  fetchPublicCities: vi.fn().mockResolvedValue([]),
}));
vi.mock('@/components/SEO', () => ({ default: () => null }));
vi.mock('@/components/map/MultiPinMap', () => ({ default: () => null }));
vi.mock('@/components/ReviewSummary', () => ({ default: () => null }));
vi.mock('@/components/OwnerShareBadge', () => ({ default: () => null }));
vi.mock('@/components/ui/OptimizedImage', () => ({ default: () => null }));
vi.mock('@/components/apartments/SkeletonCard', () => ({ default: () => null }));
vi.mock('@/utils/guestHistory', () => ({
  getFavoriteIds: () => [],
  toggleFavorite: () => true,
}));
vi.mock('@/tenant/paymentRail', () => ({ hasOnlinePaymentRail: () => true, hasRazorpayRail: () => true, hasDirectUpiQrRail: () => false }));
vi.mock('@/utils/marketplaceListingCover', () => ({
  enrichMarketplaceCoverItems: async <T,>(items: T[]) => items,
}));

import MarketplaceHomepage from './MarketplaceHomepage';
import { clearMarketplaceCardPriceCache } from '@/hooks/useMarketplaceCardPrices';

const marketplaceCss = fs.readFileSync(path.resolve(__dirname, 'marketplace-homepage.css'), 'utf8');

const SAMPLE_LISTING = {
  id: 777,
  propertyId: 44,
  propertyName: 'Coastal Retreat',
  tenantSlug: 'coastal-retreat',
  tenantName: 'Coastal Retreat',
  title: 'Sea View Studio',
  city: 'Goa',
  pricePerNight: 4200,
  maxGuests: 2,
  slug: '777',
  rating: 4.9,
  reviewCount: 14,
  amenityCodes: ['wifi', 'ac'],
};

const SAMPLE_PROPERTIES = [
  {
    propertyId: 44,
    listingId: 777,
    tenantSlug: 'coastal-retreat',
    propertyName: 'Coastal Retreat',
    propertyAddress: 'Anjuna, Goa',
    listingName: 'Sea View Studio',
    latitude: 15.5736,
    longitude: 73.7407,
  },
];

describe('GUEST-190: Public Marketplace mobile ergonomics (360px & 390px)', () => {
  const originalWidth = window.innerWidth;

  beforeEach(() => {
    clearMarketplaceCardPriceCache();
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 390 });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/marketplace/properties')) {
          return { ok: true, json: async () => SAMPLE_PROPERTIES } as unknown as Response;
        }
        if (url.includes('/marketplace/listings')) {
          return {
            ok: true,
            json: async () => ({ items: [SAMPLE_LISTING], total: 1, page: 1, pageSize: 20 }),
          } as unknown as Response;
        }
        return { ok: true, json: async () => ({}) } as unknown as Response;
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: originalWidth });
  });

  it('uses text-base sm:text-sm (>=16px mobile) on all four marketplace text/numeric inputs to prevent iOS Safari auto-zoom', async () => {
    // 1. AirbnbSearchBar destination input
    const { unmount: unmountSearch } = render(
      <MemoryRouter>
        <AirbnbSearchBar />
      </MemoryRouter>,
    );
    const destInput = screen.getByTestId('airbnb-search-destination');
    expect(destInput.className).toContain('text-base');
    expect(destInput.className).toContain('sm:text-sm');
    unmountSearch();

    // 2. PriceRangeHistogram min & max inputs
    const { unmount: unmountPrice } = render(
      <PriceRangeHistogram
        histogram={null}
        minPriceInput=""
        maxPriceInput=""
        onMinPriceChange={() => {}}
        onMaxPriceChange={() => {}}
        onClear={() => {}}
      />,
    );
    const minInput = document.getElementById('marketplace-min-price') as HTMLInputElement;
    const maxInput = document.getElementById('marketplace-max-price') as HTMLInputElement;
    expect(minInput.className).toContain('text-base');
    expect(minInput.className).toContain('sm:text-sm');
    expect(maxInput.className).toContain('text-base');
    expect(maxInput.className).toContain('sm:text-sm');
    unmountPrice();

    // 3. MarketplaceHomepage search-by-city + wishlist name inputs
    render(
      <MemoryRouter initialEntries={['/?brand=atlastays']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );
    await settle();

    const cityInput = screen.getByTestId('marketplace-search');
    expect(cityInput.className).toContain('text-base');
    expect(cityInput.className).toContain('sm:text-sm');

    // Tap heart button to open trip wishlist modal and check wishlist name input
    fireEvent.click(screen.getByRole('button', { name: /save listing/i }));
    const wishlistInput = screen.getByTestId('marketplace-new-wishlist-name');
    expect(wishlistInput.className).toContain('text-base');
    expect(wishlistInput.className).toContain('sm:text-sm');
  });

  it('opens mobile Filters as an accessible modal bottom sheet with backdrop, sticky Apply/Close footer, and Escape dismissal', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 360 });
    render(
      <MemoryRouter initialEntries={['/?brand=atlastays']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );
    await settle();

    const disclosure = screen.getByTestId('marketplace-secondary-filters');
    const trigger = screen.getByTestId('marketplace-mobile-filters-chip');
    expect(disclosure).not.toHaveAttribute('open');

    // Open filter sheet
    fireEvent.click(trigger);
    expect(disclosure).toHaveAttribute('open');

    const backdrop = screen.getByTestId('marketplace-filters-backdrop');
    expect(backdrop).not.toHaveAttribute('hidden');

    const sheet = screen.getByTestId('marketplace-filters-sheet');
    expect(sheet).toHaveAttribute('role', 'dialog');
    expect(sheet).toHaveAttribute('aria-modal', 'true');

    const applyBtn = screen.getByTestId('marketplace-filters-apply');
    const closeBtn = screen.getByTestId('marketplace-filters-close');
    expect(applyBtn.className).toContain('min-h-[44px]');
    expect(closeBtn.className).toContain('min-h-[44px]');

    // Dismiss via Escape key
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(disclosure).not.toHaveAttribute('open');
    expect(backdrop).toHaveAttribute('hidden');

    // Reopen and dismiss via Apply button
    fireEvent.click(trigger);
    expect(disclosure).toHaveAttribute('open');
    fireEvent.click(applyBtn);
    expect(disclosure).not.toHaveAttribute('open');

    // Reopen and dismiss via backdrop click
    fireEvent.click(trigger);
    expect(disclosure).toHaveAttribute('open');
    fireEvent.click(backdrop);
    expect(disclosure).not.toHaveAttribute('open');
  });

  it('enforces >=44px mobile touch heights on Filters, Compare, Map, meal-plan pills, and category pills with bottom-sheet CSS and zero horizontal overflow', async () => {
    render(
      <MemoryRouter initialEntries={['/?brand=atlastays']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );
    await settle();

    // Compare button >= 44px
    const compareBtn = screen.getByTestId('marketplace-compare-toggle-777');
    expect(compareBtn.className).toContain('min-h-[44px]');
    expect(compareBtn.className).not.toContain('min-h-[36px]');

    // All meal-plan filter pills >= 44px
    const mealWrap = screen.getByTestId('marketplace-meal-plan-filters');
    const mealButtons = mealWrap.querySelectorAll('button');
    expect(mealButtons.length).toBeGreaterThan(0);
    for (const btn of Array.from(mealButtons)) {
      expect(btn.className).toContain('min-h-[44px]');
      expect(btn.className).not.toContain('min-h-[36px]');
    }

    // Mobile CSS assertions (<=767px)
    const mobileIdx = marketplaceCss.indexOf('@media (max-width: 767px)');
    expect(mobileIdx).toBeGreaterThan(-1);
    const mobileBlock = marketplaceCss.slice(mobileIdx);

    // Filters summary >= 44px on mobile
    expect(mobileBlock).toMatch(/\.marketplace-secondary\s*>\s*summary\s*\{[^}]*min-height:\s*44px/);
    // Category pills >= 44px on mobile (and still wrapped without overflow)
    expect(mobileBlock).toMatch(/\.marketplace-category-pills\s*>\s*button\s*\{[^}]*min-height:\s*44px/);
    expect(mobileBlock).toMatch(/\.marketplace-category-pills\s*\{[^}]*flex-wrap:\s*wrap/);
    // Map toggle >= 44px on mobile
    expect(mobileBlock).toMatch(/\[data-testid="marketplace-map-toggle"\]\s*\{[^}]*min-height:\s*44px/);
    // Mobile filter bottom sheet positioning + sticky footer
    expect(mobileBlock).toMatch(/\.marketplace-secondary-content\s*\{[^}]*position:\s*fixed/);
    expect(mobileBlock).toMatch(/\.marketplace-filters-sheet-footer\s*\{/);
  });

  it('keeps mobile Map toggle directly reachable (never display:none), offers a synced >=44px 16px Sort control inside the mobile Filters sheet, and guards Escape against sibling interactive dialogs', async () => {
    // 1. Mobile Map toggle must NOT be hidden via display:none inside the <=767px media block
    const mobileIdx = marketplaceCss.indexOf('@media (max-width: 767px)');
    expect(mobileIdx).toBeGreaterThan(-1);
    const mobileBlock = marketplaceCss.slice(mobileIdx);
    const hiddenBlockMatch = mobileBlock.match(/([^{}]*\[data-testid="marketplace-map-toggle"\][^{}]*)\{\s*display:\s*none\s*;/);
    expect(hiddenBlockMatch).toBeNull();

    // 2. Render marketplace homepage at 390px and open Filters bottom sheet
    render(
      <MemoryRouter initialEntries={['/?brand=atlastays']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );
    await settle();

    const disclosure = screen.getByTestId('marketplace-secondary-filters');
    const trigger = screen.getByTestId('marketplace-mobile-filters-chip');
    fireEvent.click(trigger);
    expect(disclosure).toHaveAttribute('open');

    // Synced mobile sheet Sort select (>=44px, text-base >=16px)
    const sheet = screen.getByTestId('marketplace-filters-sheet');
    const mobileSort = sheet.querySelector('[data-testid="marketplace-mobile-sheet-sort"]') as HTMLSelectElement | null;
    expect(mobileSort).not.toBeNull();
    expect(mobileSort!.className).toContain('min-h-[44px]');
    expect(mobileSort!.className).toContain('text-base');
    fireEvent.change(mobileSort!, { target: { value: 'price_asc' } });
    expect((screen.getByTestId('marketplace-sort-select') as HTMLSelectElement).value).toBe('price_asc');

    // 3. When another interactive dialog (e.g. SupportDrawer) is open, Escape must NOT close Filters
    const externalDialog = document.createElement('div');
    externalDialog.setAttribute('role', 'dialog');
    externalDialog.setAttribute('aria-label', 'Need a hand?');
    document.body.appendChild(externalDialog);
    try {
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(disclosure).toHaveAttribute('open');
    } finally {
      externalDialog.remove();
    }

    // 4. Passive CookieConsentBanner (role="dialog" + data-testid="cookie-consent-banner") must NOT block Escape on Filters
    const passiveCookie = document.createElement('div');
    passiveCookie.setAttribute('role', 'dialog');
    passiveCookie.setAttribute('data-testid', 'cookie-consent-banner');
    document.body.appendChild(passiveCookie);
    try {
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(disclosure).not.toHaveAttribute('open');
    } finally {
      passiveCookie.remove();
    }
  });
});
