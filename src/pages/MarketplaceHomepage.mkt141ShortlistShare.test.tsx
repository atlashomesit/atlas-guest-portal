/**
 * MKT-141 (P3): One-tap WhatsApp and copy-link shortlist share beside "Save this search"
 * preserving dates, guests, city, price band, and every active filter, and hydrating cleanly on load.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
  id: 701,
  tenantSlug: 'goa-villas',
  tenantName: 'Goa Villas',
  title: 'Palm Pool Villa',
  city: 'Goa',
  pricePerNight: 6500,
  maxGuests: 4,
  slug: '701',
  amenityCodes: ['pool', 'wifi'],
  hasFreeCancellation: true,
  petsAllowed: true,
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
          json: async () => ({ items: [LISTING], total: 1, page: 1, pageSize: 20 }),
        } as unknown as Response;
      }
      if (url.pathname === '/api/pricing/guest-breakdown') {
        return {
          ok: true,
          json: async () => ({
            baseAmount: 13000,
            discountAmount: 0,
            convenienceFeeAmount: 390,
            convenienceFeePercent: 3,
            finalAmount: 13390,
          }),
        } as unknown as Response;
      }
      return { ok: false, status: 404, json: async () => ({}), text: async () => '' } as unknown as Response;
    }),
  );
}

describe('MKT-141: Share shortlist (copy link + WhatsApp deep-link) preserving dates, guests, and all active filters (393px)', () => {
  beforeEach(() => {
    clearMarketplaceCardPriceCache();
    Object.defineProperty(window, 'innerWidth', { value: 393, writable: true, configurable: true });
    stubApi();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('serializes city, dates, guests, price band, category, amenities, and boolean filters into copied link & WhatsApp href at 393px', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
      writable: true,
    });

    const initialPath =
      '/?city=Goa&checkIn=2027-01-10&checkOut=2027-01-12&guests=4&category=villas&amenities=Pool&minPrice=3000&maxPrice=9000&freeCancellation=true&mealPlan=breakfast&priceDisplay=total';

    render(
      <MemoryRouter initialEntries={[initialPath]}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );
    await settle();
    await settle();

    // Hydrated city search input and price bounds cleanly on load
    const searchInput = screen.getByTestId('marketplace-search') as HTMLInputElement;
    expect(searchInput.value).toBe('Goa');

    // Share shortlist buttons sit beside Save this search
    const saveBtn = screen.getByTestId('save-this-search-btn');
    const copyBtn = screen.getByTestId('share-shortlist-copy-btn');
    const waBtn = screen.getByTestId('share-shortlist-whatsapp-btn') as HTMLAnchorElement;
    expect(saveBtn.parentElement).toBe(copyBtn.parentElement);
    expect(copyBtn.className).toContain('min-h-[44px]');
    expect(waBtn.className).toContain('min-h-[44px]');

    // WhatsApp deep-link preserves dates, guests, city, and all active filters
    expect(waBtn.href).toMatch(/^https:\/\/wa\.me\/\?text=/);
    const decodedWa = decodeURIComponent(waBtn.href.split('?text=')[1]);
    expect(decodedWa).toContain('Goa');
    expect(decodedWa).toContain('2027-01-10');
    expect(decodedWa).toContain('2027-01-12');
    expect(decodedWa).toContain('4 guests');
    expect(decodedWa).toContain('category=villas');
    expect(decodedWa).toContain('amenities=Pool');
    expect(decodedWa).toContain('minPrice=3000');
    expect(decodedWa).toContain('maxPrice=9000');
    expect(decodedWa).toContain('freeCancellation=true');
    expect(decodedWa).toContain('mealPlan=breakfast');
    expect(decodedWa).toContain('priceDisplay=total');

    // Clicking copy link writes exact serialized URL to clipboard and shows feedback
    fireEvent.click(copyBtn);
    await settle();

    expect(writeText).toHaveBeenCalledTimes(1);
    const copiedUrl = new URL(writeText.mock.calls[0][0]);
    expect(copiedUrl.searchParams.get('city')).toBe('Goa');
    expect(copiedUrl.searchParams.get('checkIn')).toBe('2027-01-10');
    expect(copiedUrl.searchParams.get('checkOut')).toBe('2027-01-12');
    expect(copiedUrl.searchParams.get('guests')).toBe('4');
    expect(copiedUrl.searchParams.get('category')).toBe('villas');
    expect(copiedUrl.searchParams.get('amenities')).toBe('Pool');
    expect(copiedUrl.searchParams.get('minPrice')).toBe('3000');
    expect(copiedUrl.searchParams.get('maxPrice')).toBe('9000');
    expect(copiedUrl.searchParams.get('freeCancellation')).toBe('true');
    expect(copiedUrl.searchParams.get('mealPlan')).toBe('breakfast');
    expect(copiedUrl.searchParams.get('priceDisplay')).toBe('total');
    expect(screen.getByTestId('share-shortlist-copied-feedback')).toHaveTextContent('Shortlist link copied!');
  });
});
