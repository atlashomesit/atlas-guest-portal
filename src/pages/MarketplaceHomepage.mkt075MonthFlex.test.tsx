// MKT-075: A Month choice must not fabricate made-up dates or nightly price * 28 totals
// when the API has not returned a verified matched window / monthly total.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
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
vi.mock('@/utils/guestHistory', () => ({ getFavoriteIds: () => [], toggleFavorite: () => {} }));
vi.mock('@/tenant/paymentRail', () => ({ hasOnlinePaymentRail: () => false, hasRazorpayRail: () => false, hasDirectUpiQrRail: () => false }));
vi.mock('@/utils/marketplaceListingCover', () => ({
  enrichMarketplaceCoverItems: async <T,>(items: T[]) => items,
}));

import MarketplaceHomepage from './MarketplaceHomepage';
import { clearMarketplaceCardPriceCache } from '@/hooks/useMarketplaceCardPrices';
import { settle } from '../test/settle';

let requests: URL[] = [];

function stubListings(items: unknown[]) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const url = new URL(String(input));
      requests.push(url);
      if (url.pathname === '/marketplace/properties') {
        return { ok: true, json: async () => [] } as unknown as Response;
      }
      if (url.pathname === '/marketplace/listings') {
        return {
          ok: true,
          json: async () => ({ items, total: items.length, page: 1, pageSize: 20 }),
        } as unknown as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as unknown as Response;
    }),
  );
}

const baseListing = {
  id: 501,
  tenantSlug: 'atlas-homes',
  tenantName: 'Atlas Homes',
  title: 'Monthly Loft 501',
  city: 'Hyderabad',
  pricePerNight: 3500,
  maxGuests: 2,
  slug: '501',
};

describe('MarketplaceHomepage flexible Month search (MKT-075)', () => {
  beforeEach(() => {
    requests = [];
    clearMarketplaceCardPriceCache();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('does not fabricate made-up dates or 28x nightly totals when API omits matched window', async () => {
    stubListings([baseListing]);

    render(
      <MemoryRouter initialEntries={['/?flexLength=month&flexMonths=2026-12']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );
    await settle();

    const listingsReq = requests.find((u) => u.pathname === '/marketplace/listings' && u.searchParams.get('pageSize') !== '50');
    expect(listingsReq?.searchParams.get('flexLength')).toBe('month');
    expect(listingsReq?.searchParams.get('flexMonths')).toBe('2026-12');

    expect(screen.getByTestId('marketplace-card')).toBeTruthy();
    expect(screen.queryByTestId('marketplace-matched-window')).toBeNull();
    expect(screen.queryByTestId('marketplace-matched-total')).toBeNull();
  });

  it('renders API-verified matched monthly window, monthly total, and monthly discount when provided', async () => {
    stubListings([
      {
        ...baseListing,
        matchedCheckIn: '2026-12-01',
        matchedCheckOut: '2026-12-29',
        matchedTotalPrice: 75000,
        monthlyDiscountPercent: 20,
      },
    ]);

    render(
      <MemoryRouter initialEntries={['/?flexLength=month&flexMonths=2026-12']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );
    await settle();

    const badge = screen.getByTestId('marketplace-matched-window');
    expect(badge.textContent).toContain('1–29 Dec · 28 nights');

    const total = screen.getByTestId('marketplace-matched-total');
    expect(total.textContent).toContain('75,000');
    expect(total.textContent).toContain('monthly total');

    const discount = screen.getByTestId('marketplace-monthly-discount');
    expect(discount.textContent).toContain('20% monthly off');
  });

  it('does not fabricate fallback weekend dates when API omits matchedCheckIn', async () => {
    stubListings([baseListing]);

    render(
      <MemoryRouter initialEntries={['/?flexLength=weekend&flexMonths=2026-12']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );
    await settle();

    expect(screen.getByTestId('marketplace-card')).toBeTruthy();
    expect(screen.queryByTestId('marketplace-matched-window')).toBeNull();
    expect(screen.queryByTestId('marketplace-matched-total')).toBeNull();
  });
});
