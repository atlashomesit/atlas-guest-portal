import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CurrencyProvider } from '@/contexts/CurrencyContext';
import { BookingProvider } from '@/contexts/BookingContext';
import { _resetTenantResolutionForTests, setMarketplaceMode } from '@/tenant/tenantResolver';
import { settle } from '@/test/settle';

vi.mock('@/api/client', () => ({
  buildApiUrl: (p: string) => `https://api.test${p}`,
  getApiHeaders: () => ({}),
}));
vi.mock('@/api/marketplaceFunnel', () => ({
  recordMarketplaceFunnelEvent: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/components/SEO', () => ({ default: () => null }));
vi.mock('@/components/map/MultiPinMap', () => ({ default: () => null }));
vi.mock('@/components/marketplace/airbnbSearch/AirbnbSearchBar', () => ({ default: () => null }));
vi.mock('@/components/ReviewSummary', () => ({ default: () => null }));
vi.mock('@/components/OwnerShareBadge', () => ({ default: () => null }));
vi.mock('@/components/ui/OptimizedImage', () => ({ default: () => null }));
vi.mock('@/components/apartments/SkeletonCard', () => ({
  default: () => <div data-testid="skeleton-card" />,
}));
vi.mock('@/utils/guestHistory', () => ({ getFavoriteIds: () => [], toggleFavorite: () => false }));
vi.mock('@/tenant/paymentRail', () => ({ hasOnlinePaymentRail: () => false, hasRazorpayRail: () => false, hasDirectUpiQrRail: () => false }));

const slowEnrichMock = vi.fn(<T,>(_items: T[]) => new Promise<T[]>(() => {
  // Intentionally never resolves during first paint assertion
}));
vi.mock('@/utils/marketplaceListingCover', () => ({
  enrichMarketplaceCoverItems: <T,>(items: T[]) => slowEnrichMock(items),
}));

import MarketplaceHomepage, {
  MARKETPLACE_FAST_PROPERTIES_FALLBACK_MS,
  MARKETPLACE_LISTINGS_TIMEOUT_MS,
} from './MarketplaceHomepage';
import CityLandingPage from './CityLandingPage';

describe('MKT-136: fast marketplace card paint, timeout retry, and 393px Hotels chip wrap', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'innerWidth', { value: 393, configurable: true });
    _resetTenantResolutionForTests();
    slowEnrichMock.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
    vi.unstubAllGlobals();
    _resetTenantResolutionForTests();
  });

  it('paints MarketplaceHomepage cards immediately without blocking on slow cover enrichment', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).includes('/marketplace/properties')) {
          return { ok: true, json: async () => [] } as unknown as Response;
        }
        return {
          ok: true,
          json: async () => ({
            items: [
              {
                id: 1501,
                tenantSlug: 'hyd-host',
                tenantName: 'Deccan Stays',
                title: 'Banjara Hills Suite',
                city: 'Hyderabad',
                pricePerNight: 3500,
                maxGuests: 2,
                slug: 'banjara-hills-suite',
              },
            ],
            total: 1,
          }),
        } as unknown as Response;
      }),
    );

    render(
      <MemoryRouter initialEntries={['/?brand=atlastays']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );

    await settle();
    expect(screen.getAllByTestId('marketplace-card')).toHaveLength(1);
    expect(screen.queryByTestId('skeleton-card')).toBeNull();
    expect(screen.getByText('Banjara Hills Suite')).toBeInTheDocument();
  });

  it('renders stay cards from /marketplace/properties within 3s when /marketplace/listings stalls', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (String(url).includes('/marketplace/properties')) {
          return Promise.resolve({
            ok: true,
            json: async () => [
              {
                propertyId: 88,
                listingId: 801,
                tenantSlug: 'hyd-host',
                propertyName: 'Jubilee Courtyard',
                propertyAddress: 'Hyderabad, Telangana',
                listingName: 'Courtyard Studio 101',
                latitude: 17.43,
                longitude: 78.41,
              },
            ],
          } as unknown as Response);
        }
        // Stall /marketplace/listings until aborted by timeout
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        });
      }),
    );

    render(
      <MemoryRouter initialEntries={['/?brand=atlastays']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );

    // Flush /marketplace/properties resolution
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getAllByTestId('skeleton-card').length).toBeGreaterThan(0);

    // Advance past fast properties fallback threshold (< 3s)
    await act(async () => {
      vi.advanceTimersByTime(MARKETPLACE_FAST_PROPERTIES_FALLBACK_MS + 50);
      await Promise.resolve();
    });

    expect(screen.queryByTestId('skeleton-card')).toBeNull();
    expect(screen.getAllByTestId('marketplace-card')).toHaveLength(1);
    expect(screen.getByText('Courtyard Studio 101')).toBeInTheDocument();
  });

  it('shows explicit retry alert when /marketplace/listings times out with no properties fallback', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (String(url).includes('/marketplace/properties')) {
          return Promise.resolve({ ok: true, json: async () => [] } as unknown as Response);
        }
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        });
      }),
    );

    render(
      <MemoryRouter initialEntries={['/?brand=atlastays']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );

    await act(async () => {
      vi.advanceTimersByTime(MARKETPLACE_LISTINGS_TIMEOUT_MS + 100);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByTestId('marketplace-load-error')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });

  it('CityLandingPage falls back to /marketplace/properties on /homestays-in-hyderabad and offers Retry on total failure', async () => {
    setMarketplaceMode(true);
    let failAll = true;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.includes('/marketplace/listings')) {
          throw new TypeError('Slow timeout');
        }
        if (u.includes('/marketplace/properties')) {
          if (failAll) return { ok: false, status: 503, json: async () => [] } as unknown as Response;
          return {
            ok: true,
            json: async () => [
              {
                propertyId: 90,
                listingId: 901,
                tenantSlug: 'hyd-host',
                propertyName: 'Kondapur Homestay',
                propertyAddress: 'Kondapur, Hyderabad',
                listingName: 'Hyderabad Terrace Suite',
              },
            ],
          } as unknown as Response;
        }
        return { ok: false, status: 404, json: async () => ({}) } as unknown as Response;
      }),
    );

    render(
      <MemoryRouter initialEntries={['/homestays-in-hyderabad?brand=atlastays']}>
        <CurrencyProvider>
          <BookingProvider>
            <Routes>
              <Route path="/homestays-in-hyderabad" element={<CityLandingPage citySlug="hyderabad" />} />
            </Routes>
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );

    await settle();
    expect(screen.getByTestId('city-landing-load-error')).toBeInTheDocument();
    const retryBtn = screen.getByTestId('city-landing-retry-btn');

    failAll = false;
    fireEvent.click(retryBtn);
    await settle();

    expect(screen.getByTestId('city-landing-listings')).toBeInTheDocument();
    expect(screen.getByText('Hyderabad Terrace Suite')).toBeInTheDocument();
  });

  it('393px mobile CSS wraps .marketplace-category-pills without clipping Hotels pill and enforces >=44px All chip width (MKT-149)', () => {
    const css = readFileSync(resolve(__dirname, 'marketplace-homepage.css'), 'utf8');
    const mobileIdx = css.indexOf('@media (max-width: 767px)');
    expect(mobileIdx).toBeGreaterThan(-1);
    const mobileBlock = css.slice(mobileIdx);
    expect(mobileBlock).toMatch(/\.marketplace-category-pills\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(mobileBlock).toMatch(/\.marketplace-category-pills\s*\{[^}]*overflow-x:\s*visible/);
    expect(mobileBlock).toMatch(/\.marketplace-category-pills\s*>\s*button\s*\{[^}]*min-width:\s*44px/);
    expect(mobileBlock).toMatch(/\.marketplace-category-pills\s*>\s*button\s*\{[^}]*min-height:\s*44px/);
  });

  it('MKT-149: marketplace-filter-all renders with min-w-[44px] and min-h-[44px] tap target classes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).includes('/marketplace/properties')) {
          return { ok: true, json: async () => [] } as unknown as Response;
        }
        return { ok: true, json: async () => ({ items: [], total: 0 }) } as unknown as Response;
      }),
    );

    render(
      <MemoryRouter initialEntries={['/?brand=atlastays']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );

    await settle();
    const allChip = screen.getByTestId('marketplace-filter-all');
    expect(allChip.className).toContain('min-w-[44px]');
    expect(allChip.className).toContain('min-h-[44px]');
  });

  it('MKT-149: CityLandingPage shows retryable error (not false empty state) when listings and fallback both return HTTP 503', async () => {
    setMarketplaceMode(true);
    let recovered = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.includes('/marketplace/listings')) {
          if (!recovered) return { ok: false, status: 503, json: async () => ({}) } as unknown as Response;
          return {
            ok: true,
            json: async () => ({
              items: [
                {
                  id: 902,
                  tenantSlug: 'hyd-host',
                  title: 'Gachibowli Courtyard Home',
                  city: 'Hyderabad',
                  pricePerNight: 2800,
                  maxGuests: 3,
                },
              ],
              total: 1,
            }),
          } as unknown as Response;
        }
        if (u.includes('/marketplace/properties')) {
          return { ok: false, status: 503, json: async () => [] } as unknown as Response;
        }
        return { ok: false, status: 404, json: async () => ({}) } as unknown as Response;
      }),
    );

    render(
      <MemoryRouter initialEntries={['/homestays-in-hyderabad?brand=atlastays']}>
        <CurrencyProvider>
          <BookingProvider>
            <Routes>
              <Route path="/homestays-in-hyderabad" element={<CityLandingPage citySlug="hyderabad" />} />
            </Routes>
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );

    await settle();
    expect(screen.getByTestId('city-landing-load-error')).toBeInTheDocument();
    expect(screen.queryByTestId('city-landing-empty')).toBeNull();

    recovered = true;
    fireEvent.click(screen.getByTestId('city-landing-retry-btn'));
    await settle();

    expect(screen.getByTestId('city-landing-listings')).toBeInTheDocument();
    expect(screen.getByText('Gachibowli Courtyard Home')).toBeInTheDocument();
  });
});
