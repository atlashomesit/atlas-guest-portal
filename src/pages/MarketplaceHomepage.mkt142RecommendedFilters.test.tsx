/**
 * MKT-142 (P3): "Recommended for you" filter shortcuts inside the marketplace filter drawer
 * backed by safe, zero-PII localStorage preference tracking, verified at 393px.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/api/client', () => ({
  buildApiUrl: (p: string) => `https://api.test${p}`,
  getApiHeaders: (t?: string | null) => (t ? { 'X-Tenant-Slug': t } : { 'X-Tenant-Slug': 'atlas' }),
}));
vi.mock('@/components/SEO', () => ({ default: () => null }));
vi.mock('@/components/map/MultiPinMap', () => ({ default: () => null }));
vi.mock('@/components/marketplace/airbnbSearch/AirbnbSearchBar', () => ({ default: () => null }));
vi.mock('@/components/ReviewSummary', () => ({ default: () => null }));
vi.mock('@/components/OwnerShareBadge', () => ({ default: () => null }));
vi.mock('@/components/ui/OptimizedImage', () => ({ default: () => null }));
vi.mock('@/components/apartments/SkeletonCard', () => ({ default: () => null }));
vi.mock('@/utils/guestHistory', () => ({ getFavoriteIds: () => [], toggleFavorite: () => false }));
vi.mock('@/tenant/paymentRail', () => ({ hasOnlinePaymentRail: () => true, hasRazorpayRail: () => true, hasDirectUpiQrRail: () => false }));
vi.mock('@/utils/marketplaceListingCover', () => ({
  enrichMarketplaceCoverItems: async <T,>(items: T[]) => items,
}));

import MarketplaceHomepage from './MarketplaceHomepage';
import { clearMarketplaceCardPriceCache } from '@/hooks/useMarketplaceCardPrices';
import {
  clearRecentFilterPrefs,
  MARKETPLACE_FILTER_PREFS_STORAGE_KEY,
  recordFilterPref,
} from '@/utils/marketplaceFilterPrefs';
import { settle } from '../test/settle';

const POOL_PET_LISTING = {
  id: 801,
  tenantSlug: 'coorg-estates',
  tenantName: 'Coorg Estates',
  title: 'Coffee Estate Pool Villa',
  city: 'Coorg',
  pricePerNight: 7000,
  maxGuests: 4,
  slug: '801',
  amenityCodes: ['swimming_pool', 'wifi'],
  petsAllowed: true,
  hasBreakfastIncluded: true,
  hasFreeCancellation: true,
  chargesOnlinePaymentFee: true,
  convenienceFeePercent: 3,
};

function stubApi() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const url = new URL(String(input));
      if (url.pathname === '/marketplace/properties') {
        return { ok: true, json: async () => [] } as unknown as Response;
      }
      if (url.pathname === '/marketplace/listings') {
        return {
          ok: true,
          json: async () => ({ items: [POOL_PET_LISTING], total: 1, page: 1, pageSize: 20 }),
        } as unknown as Response;
      }
      if (url.pathname === '/api/pricing/daily-summary') {
        return {
          ok: true,
          json: async () => ({
            date: '2026-12-20',
            listings: [
              {
                listingId: 801,
                listingName: 'Coffee Estate Pool Villa',
                baseAmount: 7000,
                discountAmount: 0,
                convenienceFeePercent: 3,
                finalAmount: 7210,
              },
            ],
          }),
        } as unknown as Response;
      }
      return { ok: false, status: 404, json: async () => ({}), text: async () => '' } as unknown as Response;
    }),
  );
}

describe('MKT-142: "Recommended for you" filter shortcuts inside marketplace filter drawer (393px)', () => {
  beforeEach(() => {
    clearMarketplaceCardPriceCache();
    clearRecentFilterPrefs();
    Object.defineProperty(window, 'innerWidth', { value: 393, writable: true, configurable: true });
    stubApi();
  });

  afterEach(() => {
    cleanup();
    clearRecentFilterPrefs();
    vi.unstubAllGlobals();
  });

  it('hides "Recommended for you" when no filter preferences exist, and records preferences safely (zero PII) when user toggles filters', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );
    await settle();
    await settle();

    expect(screen.queryByTestId('marketplace-recommended-filters')).toBeNull();

    // Open mobile filter drawer and click Free Cancellation
    fireEvent.click(screen.getByTestId('marketplace-mobile-filters-chip'));
    const freeCancelBtn = screen.getByTestId('marketplace-filter-free-cancellation');
    fireEvent.click(freeCancelBtn);
    await settle();

    // Preference recorded in localStorage with allowlisted id only (zero PII)
    const raw = window.localStorage.getItem(MARKETPLACE_FILTER_PREFS_STORAGE_KEY);
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!);
    expect(parsed).toEqual([
      expect.objectContaining({ id: 'free_cancellation', count: 1 }),
    ]);
    expect(Object.keys(parsed[0]).sort()).toEqual(['count', 'id', 'lastUsedAt']);

    // Recommended row now appears at top of filter drawer
    const recRow = screen.getByTestId('marketplace-recommended-filters');
    expect(recRow).toHaveTextContent('Recommended for you');
    expect(within(recRow).getByTestId('marketplace-recommended-chip-free_cancellation')).toHaveAttribute('aria-pressed', 'true');
  });

  it('renders saved preference chips at the top of the filter drawer at 393px and reapplies them in one tap', async () => {
    recordFilterPref('pet_friendly', 1000);
    recordFilterPref('breakfast', 2000);
    recordFilterPref('pool', 3000);
    recordFilterPref('pool', 4000); // highest count -> sorted first

    render(
      <MemoryRouter initialEntries={['/']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );
    await settle();
    await settle();

    const drawer = screen.getByTestId('marketplace-secondary-filters');
    const recRow = within(drawer).getByTestId('marketplace-recommended-filters');
    expect(recRow).toHaveTextContent('Recommended for you');

    const chips = within(recRow).getAllByRole('button');
    expect(chips.map((c) => c.getAttribute('data-testid'))).toEqual([
      'marketplace-recommended-chip-pool',
      'marketplace-recommended-chip-breakfast',
      'marketplace-recommended-chip-pet_friendly',
    ]);
    for (const chip of chips) {
      expect(chip.className).toContain('min-h-[44px]');
      expect(chip).toHaveAttribute('aria-pressed', 'false');
    }

    // One-tap reapply "Breakfast included" and "Pool"
    fireEvent.click(screen.getByTestId('marketplace-recommended-chip-breakfast'));
    await settle();
    expect(screen.getByTestId('marketplace-recommended-chip-breakfast')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByTestId('marketplace-recommended-chip-pool'));
    await settle();
    expect(screen.getByTestId('marketplace-recommended-chip-pool')).toHaveAttribute('aria-pressed', 'true');
  });
});
