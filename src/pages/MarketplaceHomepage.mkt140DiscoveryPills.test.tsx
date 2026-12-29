/**
 * MKT-140 (P2): One-tap "Available tonight" and "Monthly stays (28+ nights)" discovery pills
 * on MarketplaceHomepage at 393px — setting real date ranges and highlighting real long-stay
 * discounts & workspace/Wi-Fi tags without ever fabricating discounts.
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
import { getMonthlyStayDateRange, getTonightDateRange } from '@/utils/marketplaceDiscoveryPills';
import { settle } from '../test/settle';

const WORKATION_LISTING = {
  id: 501,
  tenantSlug: 'atlas-homes',
  tenantName: 'Atlas Homes',
  title: 'Penthouse 501',
  city: 'Hyderabad',
  pricePerNight: 4000,
  maxGuests: 4,
  slug: '501',
  amenityCodes: ['wifi', 'dedicated_workspace'],
  hasDedicatedWorkspace: true,
  wifiSpeedMbps: 150,
  monthlyDiscountPercent: 20,
  chargesOnlinePaymentFee: true,
  convenienceFeePercent: 3,
};

const NO_DISCOUNT_LISTING = {
  id: 502,
  tenantSlug: 'atlas-homes',
  tenantName: 'Atlas Homes',
  title: 'Simple Room 502',
  city: 'Hyderabad',
  pricePerNight: 2000,
  maxGuests: 2,
  slug: '502',
  amenityCodes: [],
  monthlyDiscountPercent: null,
  chargesOnlinePaymentFee: true,
  convenienceFeePercent: 3,
};

let requestedUrls: URL[] = [];

async function settleUntil(predicate: () => boolean, maxTicks = 10): Promise<void> {
  for (let i = 0; i < maxTicks; i += 1) {
    if (predicate()) return;
    await settle();
  }
}

function stubApi() {
  requestedUrls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const url = new URL(String(input));
      requestedUrls.push(url);
      if (url.pathname === '/marketplace/properties') {
        return { ok: true, json: async () => [] } as unknown as Response;
      }
      if (url.pathname === '/marketplace/listings') {
        return {
          ok: true,
          json: async () => ({
            items: [WORKATION_LISTING, NO_DISCOUNT_LISTING],
            total: 2,
            page: 1,
            pageSize: 20,
          }),
        } as unknown as Response;
      }
      if (url.pathname === '/api/pricing/guest-breakdown') {
        const lid = Number(url.searchParams.get('listingId'));
        if (lid === 501) {
          return {
            ok: true,
            json: async () => ({
              baseAmount: 112000,
              discountAmount: 22400,
              convenienceFeeAmount: 2688,
              convenienceFeePercent: 3,
              finalAmount: 92288,
            }),
          } as unknown as Response;
        }
        return {
          ok: true,
          json: async () => ({
            baseAmount: 56000,
            discountAmount: 0,
            convenienceFeeAmount: 1680,
            convenienceFeePercent: 3,
            finalAmount: 57680,
          }),
        } as unknown as Response;
      }
      if (url.pathname === '/api/pricing/daily-summary') {
        return {
          ok: true,
          json: async () => ({
            date: getTonightDateRange().checkIn,
            listings: [
              { listingId: 501, listingName: 'Penthouse 501', baseAmount: 4000, discountAmount: 0, convenienceFeePercent: 3, finalAmount: 4120 },
              { listingId: 502, listingName: 'Simple Room 502', baseAmount: 2000, discountAmount: 0, convenienceFeePercent: 3, finalAmount: 2060 },
            ],
          }),
        } as unknown as Response;
      }
      return { ok: false, status: 404, json: async () => ({}), text: async () => '' } as unknown as Response;
    }),
  );
}

function isPrimaryListingsRequest(url: URL): boolean {
  return url.pathname === '/marketplace/listings' && url.searchParams.get('pageSize') !== '50';
}

describe('MKT-140: Available tonight and Monthly stays (28+ nights) discovery pills (393px)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 28, 12, 0, 0));
    clearMarketplaceCardPriceCache();
    Object.defineProperty(window, 'innerWidth', { value: 393, writable: true, configurable: true });
    stubApi();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('sets tonight..tomorrow dates when clicking "Available tonight" and clears on second tap', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );
    await settle();
    await settle();

    const tonightPill = screen.getByTestId('marketplace-pill-available-tonight');
    expect(tonightPill).toHaveTextContent('Available tonight');
    expect(tonightPill).toHaveAttribute('aria-pressed', 'false');
    expect(tonightPill.className).toContain('min-h-[44px]');

    const expectedTonight = getTonightDateRange();
    fireEvent.click(tonightPill);
    await settleUntil(
      () => requestedUrls.filter(isPrimaryListingsRequest).at(-1)?.searchParams.get('checkIn') === expectedTonight.checkIn,
    );
    await settle();

    expect(tonightPill).toHaveAttribute('aria-pressed', 'true');
    const lastListingCall = requestedUrls.filter(isPrimaryListingsRequest).at(-1);
    expect(lastListingCall?.searchParams.get('checkIn')).toBe(expectedTonight.checkIn);
    expect(lastListingCall?.searchParams.get('checkOut')).toBe(expectedTonight.checkOut);

    // Clicking again clears the tonight filter
    fireEvent.click(tonightPill);
    await settle();
    expect(tonightPill).toHaveAttribute('aria-pressed', 'false');
  });

  it('sets 28-night window when clicking "Monthly stays (28+ nights)" and highlights real long-stay discounts & workspace/Wi-Fi tags only', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );
    await settle();
    await settle();

    const monthlyPill = screen.getByTestId('marketplace-pill-monthly-stays');
    expect(monthlyPill).toHaveTextContent('Monthly stays (28+ nights)');
    expect(monthlyPill).toHaveAttribute('aria-pressed', 'false');

    const expectedMonthly = getMonthlyStayDateRange();
    fireEvent.click(monthlyPill);
    await settleUntil(
      () => requestedUrls.filter(isPrimaryListingsRequest).at(-1)?.searchParams.get('checkIn') === expectedMonthly.checkIn,
    );
    await settle();

    expect(monthlyPill).toHaveAttribute('aria-pressed', 'true');
    const lastListingCall = requestedUrls.filter(isPrimaryListingsRequest).at(-1);
    expect(lastListingCall?.searchParams.get('checkIn')).toBe(expectedMonthly.checkIn);
    expect(lastListingCall?.searchParams.get('checkOut')).toBe(expectedMonthly.checkOut);

    const cards = screen.getAllByTestId('marketplace-card');
    expect(cards.length).toBe(2);

    // Listing 501 has real 20% monthly discount + workspace + Wi-Fi -> highlighted
    const card501 = cards[0];
    expect(within(card501).getByTestId('marketplace-monthly-stay-discount-highlight')).toHaveTextContent('20%');
    expect(within(card501).getByTestId('marketplace-workation-badges')).toHaveAttribute('data-monthly-highlighted', 'true');
    expect(within(card501).getByTestId('marketplace-monthly-workation-highlight')).toBeInTheDocument();

    // Listing 502 has NO discount and NO workspace/Wi-Fi -> never fabricates badges
    const card502 = cards[1];
    expect(within(card502).queryByTestId('marketplace-monthly-stay-discount-highlight')).toBeNull();
    expect(within(card502).queryByTestId('marketplace-monthly-workation-highlight')).toBeNull();
  });
});
