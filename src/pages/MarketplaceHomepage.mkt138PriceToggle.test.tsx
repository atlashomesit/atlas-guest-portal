/**
 * MKT-138 (P2): Search header toggle between per-night price and all-in stay total
 * on MarketplaceHomepage when dates are selected. Both display modes derive directly
 * from the server-quoted all-in total (including GST and fees, never dropping taxes).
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
import { settle } from '../test/settle';

const LISTING = {
  id: 302,
  tenantSlug: 'atlas-homes',
  tenantName: 'Atlas Homes',
  title: 'Studio 302',
  city: 'Hyderabad',
  pricePerNight: 3500,
  maxGuests: 2,
  slug: '302',
  isGstRegistered: true,
  chargesOnlinePaymentFee: true,
  convenienceFeePercent: 3,
};

const QUOTE_2_NIGHTS = {
  baseAmount: 7056,
  discountAmount: 1764,
  globalDiscountPercent: 25,
  convenienceFeeAmount: 159,
  convenienceFeePercent: 3,
  touristTaxAmount: 0,
  finalAmount: 5451,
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
          json: async () => ({ items: [LISTING], total: 1, page: 1, pageSize: 20 }),
        } as unknown as Response;
      }
      if (url.pathname === '/api/pricing/guest-breakdown') {
        return { ok: true, json: async () => QUOTE_2_NIGHTS } as unknown as Response;
      }
      if (url.pathname === '/api/pricing/daily-summary') {
        return {
          ok: true,
          json: async () => ({
            date: '2026-12-20',
            listings: [
              {
                listingId: 302,
                listingName: 'Studio 302',
                baseAmount: 3528,
                discountAmount: 882,
                convenienceFeePercent: 3,
                finalAmount: 2725,
              },
            ],
          }),
        } as unknown as Response;
      }
      return { ok: false, status: 404, json: async () => ({}), text: async () => '' } as unknown as Response;
    }),
  );
}

describe('MKT-138: Marketplace search header Per night / Display total price toggle (393px)', () => {
  beforeEach(() => {
    clearMarketplaceCardPriceCache();
    Object.defineProperty(window, 'innerWidth', { value: 393, writable: true, configurable: true });
    stubApi();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('stays hidden when no stay dates are chosen', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );
    await settle();
    await settle();
    expect(screen.queryByTestId('marketplace-price-display-toggle')).toBeNull();
  });

  it('switches cleanly between per-night and all-in stay total derived from server quote at 393px without dropping taxes/fees', async () => {
    render(
      <MemoryRouter initialEntries={['/?checkIn=2026-12-20&checkOut=2026-12-22&guests=2']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );
    await settle();
    await settle();

    const toggle = screen.getByTestId('marketplace-price-display-toggle');
    expect(toggle).toBeInTheDocument();
    const perNightBtn = screen.getByTestId('marketplace-price-mode-per-night');
    const totalBtn = screen.getByTestId('marketplace-price-mode-total');
    expect(perNightBtn).toHaveAttribute('aria-pressed', 'true');
    expect(totalBtn).toHaveAttribute('aria-pressed', 'false');
    expect(perNightBtn.className).toContain('min-h-[44px]');
    expect(totalBtn.className).toContain('min-h-[44px]');

    const card = screen.getByTestId('marketplace-card');
    expect(within(card).getByTestId('marketplace-card-real-price')).toHaveTextContent('₹2,646');
    expect(within(card).getByTestId('marketplace-card-total')).toHaveTextContent('₹5,451 total · 2 nights · all fees included');

    // Toggle to all-in total display
    fireEvent.click(totalBtn);
    expect(totalBtn).toHaveAttribute('aria-pressed', 'true');
    expect(perNightBtn).toHaveAttribute('aria-pressed', 'false');

    // Primary price shows exact server all-in ₹5,451 incl. taxes & fees; secondary shows derived all-in per-night avg ₹2,726
    expect(within(card).getByTestId('marketplace-card-total-primary')).toHaveTextContent('₹5,451');
    expect(within(card).getByTestId('marketplace-card-price')).toHaveTextContent(/incl\. taxes & fees/i);
    expect(within(card).getByTestId('marketplace-card-total')).toHaveTextContent('₹2,726');
    expect(within(card).getByTestId('marketplace-card-total')).toHaveTextContent('all fees included');

    // Toggle back to per-night
    fireEvent.click(perNightBtn);
    expect(within(card).getByTestId('marketplace-card-real-price')).toHaveTextContent('₹2,646');
    expect(within(card).getByTestId('marketplace-card-total')).toHaveTextContent('₹5,451 total · 2 nights · all fees included');
  });
});
