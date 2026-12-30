/** GUEST-200: atlastays.com listing cards show no percentage against the hidden earlier price. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/api/client', () => ({
  buildApiUrl: (p: string) => `https://api.test${p}`,
  getApiHeaders: (t?: string | null) => (t ? { 'X-Tenant-Slug': t } : { 'X-Tenant-Slug': 'atlas' }),
}));
vi.mock('@/components/SEO', () => ({ default: () => null }));
vi.mock('@/components/map/MultiPinMap', () => ({ default: () => null }));
vi.mock('@/components/ReviewSummary', () => ({ default: () => null }));
vi.mock('@/components/OwnerShareBadge', () => ({ default: () => null }));
vi.mock('@/components/ui/OptimizedImage', () => ({ default: () => null }));
vi.mock('@/components/apartments/SkeletonCard', () => ({ default: () => null }));
vi.mock('@/utils/guestHistory', () => ({ getRecentlyViewed: () => [], getFavoriteIds: () => [], toggleFavorite: () => {} }));
vi.mock('@/tenant/paymentRail', () => ({ hasOnlinePaymentRail: () => false, hasRazorpayRail: () => false, hasDirectUpiQrRail: () => false }));
vi.mock('@/utils/marketplaceListingCover', () => ({
  enrichMarketplaceCoverItems: async <T,>(items: T[]) => items,
}));

import MarketplaceHomepage from './MarketplaceHomepage';
import SearchPage from './SearchPage';
import { _resetTenantResolutionForTests, setMarketplaceMode } from '@/tenant/tenantResolver';
import { clearMarketplaceCardPriceCache } from '@/hooks/useMarketplaceCardPrices';
import { settle } from '../test/settle';

// Atlas Homes Studio 302 as the marketplace row carries it: the stale standard rate.
const atlas302 = {
  id: 302,
  tenantSlug: 'atlas-homes',
  tenantName: 'Atlas Homes',
  title: 'Studio 302',
  city: 'Hyderabad',
  pricePerNight: 3500,
  maxGuests: 2,
  slug: '302',
  isGstRegistered: false,
  chargesOnlinePaymentFee: true,
  convenienceFeePercent: 3,
};

// The checkout quote for 28–30 Oct, 2 guests (GET /api/pricing/guest-breakdown): standard ₹7,056,
// 25% direct-booking discount ₹1,764, 3% payment fee ₹159 → ₹5,451 all in.
const quote2Nights = {
  baseAmount: 7056,
  discountAmount: 1764,
  globalDiscountPercent: 25,
  convenienceFeeAmount: 159,
  convenienceFeePercent: 3,
  touristTaxAmount: 0,
  finalAmount: 5451,
};

type Route = (url: URL, init?: RequestInit) => { ok: boolean; status?: number; body: unknown } | null;
let calls: { url: URL; headers: Record<string, string> }[] = [];

function stubApi(items: unknown[], route: Route) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(String(input));
      calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
      if (url.pathname === '/marketplace/properties') {
        return { ok: true, json: async () => [] } as unknown as Response;
      }
      if (url.pathname === '/marketplace/listings') {
        return { ok: true, json: async () => ({ items, total: items.length, page: 1, pageSize: 20 }) } as unknown as Response;
      }
      const r = route(url, init);
      if (!r) return { ok: false, status: 404, json: async () => ({}), text: async () => '' } as unknown as Response;
      return {
        ok: r.ok,
        status: r.status ?? 200,
        json: async () => r.body,
        text: async () => JSON.stringify(r.body),
        headers: new Headers(),
        clone() {
          return this;
        },
      } as unknown as Response;
    }),
  );
}

beforeEach(() => {
  calls = [];
  clearMarketplaceCardPriceCache();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  _resetTenantResolutionForTests();
});

const PAGES = [
  { name: 'marketplace homepage', Page: MarketplaceHomepage, path: '/', badge: 'marketplace-card-deal-badge' },
  { name: 'search', Page: SearchPage, path: '/search', badge: 'guest-listing-deal-badge' },
];

describe.each(PAGES)('GUEST-200: promotion badge on $name', ({ Page, path, badge }) => {
  const show = async () => {
    stubApi([atlas302], (url) =>
      url.pathname === '/api/pricing/guest-breakdown'
        ? { ok: true, body: { ...quote2Nights, appliedPromotionLabel: 'Monsoon (25% off)' } }
        : null,
    );
    render(
      <MemoryRouter initialEntries={[`${path}?checkIn=2027-10-28&checkOut=2027-10-30&guests=2`]}>
        <Page />
      </MemoryRouter>,
    );
    await settle();
    await settle();
  };

  it('names the promotion without a percentage on atlastays.com', async () => {
    setMarketplaceMode(true);
    await show();
    expect(screen.getByTestId(badge)).toHaveTextContent(/^Monsoon$/);
  });

  it("keeps the percentage on a host's own website", async () => {
    await show();
    expect(screen.getAllByTestId(badge)[0]).toHaveTextContent('Monsoon (25% off)');
  });
});
