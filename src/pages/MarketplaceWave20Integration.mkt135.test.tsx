import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CurrencyProvider } from '@/contexts/CurrencyContext';
import { BookingProvider } from '@/contexts/BookingContext';
import { _resetTenantResolutionForTests, setMarketplaceMode } from '@/tenant/tenantResolver';
import { settle } from '@/test/settle';

vi.mock('@/api/client', () => ({
  buildApiUrl: (p: string) => `https://api.test${p}`,
  getApiHeaders: () => ({ 'X-Tenant-Slug': 'atlas' }),
  api: { get: vi.fn().mockResolvedValue({ data: [], status: 200 }), post: vi.fn() },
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
vi.mock('@/components/apartments/SkeletonCard', () => ({ default: () => null }));
vi.mock('@/utils/guestHistory', () => ({
  getFavoriteIds: () => [],
  toggleFavorite: () => false,
  addRecentlyViewed: () => {},
  isFavorite: () => false,
}));
vi.mock('@/tenant/paymentRail', () => ({ hasOnlinePaymentRail: () => true, hasRazorpayRail: () => true, hasDirectUpiQrRail: () => false }));
vi.mock('@/utils/marketplaceListingCover', () => ({
  enrichMarketplaceCoverItems: async <T,>(items: T[]) => items,
}));

import MarketplaceHomepage from './MarketplaceHomepage';
import CityLandingPage from './CityLandingPage';
import {
  computeHostResponsivenessApi,
  deriveIncludedPerksApi,
  fetchCombinedGroupSearchApi,
  fetchListingNeighborhoodSummaryApi,
  filterVerifiedReviewPhotosApi,
} from '@/api/marketplaceWave20Client';

describe('MKT-135: MarketplaceWave20Badges & /api/public/marketplace/* integration at 393px', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'innerWidth', { value: 393, configurable: true });
    _resetTenantResolutionForTests();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    _resetTenantResolutionForTests();
  });

  it('wires verified-review-photos (>=4★), host-responsiveness, included-perks, and group-search on MarketplaceHomepage', async () => {
    const called: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        called.push(url);
        if (url.includes('/marketplace/properties')) {
          return { ok: true, json: async () => [] } as unknown as Response;
        }
        if (url.includes('/marketplace/listings')) {
          return {
            ok: true,
            json: async () => ({
              items: [
                {
                  id: 301,
                  propertyId: 55,
                  propertyName: 'Hilltop Estate',
                  tenantId: 9,
                  tenantSlug: 'hilltop',
                  tenantName: 'Hilltop Stays',
                  title: 'Room A',
                  city: 'Goa',
                  pricePerNight: 4000,
                  maxGuests: 3,
                  slug: 'room-a',
                  mealPlanCode: 'CP',
                  packageInclusions: ['bonfire'],
                  replyMinutesSamples: [10, 15, 20, 22, 25],
                  confirmedBookingsCount: 10,
                  totalBookingRequestsCount: 10,
                  reviewPhotos: [
                    { reviewId: 11, rating: 5, isHidden: false, guestName: 'Ananya', photoUrl: 'https://cdn.example/5star.jpg', isPhotoHidden: false },
                    { reviewId: 12, rating: 3, isHidden: false, guestName: 'HiddenLow', photoUrl: 'https://cdn.example/3star.jpg', isPhotoHidden: false },
                  ],
                },
                {
                  id: 302,
                  propertyId: 55,
                  propertyName: 'Hilltop Estate',
                  tenantId: 9,
                  tenantSlug: 'hilltop',
                  tenantName: 'Hilltop Stays',
                  title: 'Room B',
                  city: 'Goa',
                  pricePerNight: 4200,
                  maxGuests: 3,
                  slug: 'room-b',
                },
              ],
              total: 2,
            }),
          } as unknown as Response;
        }
        if (url.includes('/api/public/marketplace/included-perks')) {
          return {
            ok: true,
            json: async () => [
              { code: 'breakfast', label: 'Breakfast included' },
              { code: 'bonfire', label: 'Bonfire included' },
            ],
          } as unknown as Response;
        }
        if (url.includes('/api/public/marketplace/host-responsiveness')) {
          return {
            ok: true,
            json: async () => ({
              tenantId: 9,
              hasSufficientSample: true,
              sampleThreadCount: 5,
              medianReplyMinutes: 20,
              confirmationRatePercent: 100,
              replySpeedBadge: 'Replies within 30 mins',
              isFastReply: true,
            }),
          } as unknown as Response;
        }
        if (url.includes('/api/public/marketplace/verified-review-photos')) {
          const body = JSON.parse(String(init?.body ?? '{}')) as {
            candidates?: Array<{ reviewId: number; rating: number; isHidden: boolean; isPhotoHidden: boolean; guestName: string; photoUrl: string }>;
          };
          const filtered = (body.candidates ?? []).filter((c) => c.rating >= 4 && !c.isHidden && !c.isPhotoHidden);
          return { ok: true, json: async () => filtered } as unknown as Response;
        }
        if (url.includes('/api/public/marketplace/group-search')) {
          return {
            ok: true,
            json: async () => [
              {
                propertyId: 55,
                propertyName: 'Hilltop Estate',
                roomsCount: 2,
                combinedMaxGuests: 6,
                combinedAllInTotalInr: 8200,
                listingIds: [301, 302],
                summaryLabel: '2 rooms fit 5 guests · ₹8,200 total',
              },
            ],
          } as unknown as Response;
        }
        return { ok: false, status: 404, json: async () => ({}) } as unknown as Response;
      }),
    );

    render(
      <MemoryRouter initialEntries={['/?brand=atlastays&guests=5']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );

    await settle();

    expect(called.some((u) => u.includes('/api/public/marketplace/included-perks'))).toBe(true);
    expect(called.some((u) => u.includes('/api/public/marketplace/host-responsiveness'))).toBe(true);
    expect(called.some((u) => u.includes('/api/public/marketplace/verified-review-photos'))).toBe(true);
    expect(called.some((u) => u.includes('/api/public/marketplace/group-search'))).toBe(true);

    expect(screen.getAllByText('Replies within 30 mins').length).toBeGreaterThan(0);
    const wave20Badges = screen.getAllByTestId('marketplace-wave20-badges');
    expect(wave20Badges.some((el) => el.textContent?.includes('Breakfast included'))).toBe(true);
    expect(wave20Badges.some((el) => el.textContent?.includes('Bonfire included'))).toBe(true);
    expect(screen.getAllByText(/2 rooms fit 5 guests · ₹8,200 total/).length).toBeGreaterThan(0);
    // Strict >= 4★ review-photo suppression: only 1 of 2 photos shown
    expect(screen.getByText('With guest photos (1)')).toBeInTheDocument();
  });

  it('mounts MarketplaceWave20Badges & VerifiedTravelerPhotoStrip on CityLandingPage', async () => {
    setMarketplaceMode(true);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/marketplace/listings')) {
          return {
            ok: true,
            json: async () => ({
              items: [
                {
                  id: 725,
                  tenantId: 12,
                  tenantSlug: 'goa-host',
                  title: 'Baga Heritage Cottage',
                  city: 'Goa',
                  pricePerNight: 4800,
                  maxGuests: 4,
                  mealPlanCode: 'CP',
                  replyMinutesSamples: [15, 20, 25, 30, 35],
                  reviewPhotos: [
                    { reviewId: 21, rating: 5, isHidden: false, guestName: 'Kiran', photoUrl: 'https://cdn.example/goa5.jpg', isPhotoHidden: false },
                  ],
                },
              ],
              total: 1,
            }),
          } as unknown as Response;
        }
        if (url.includes('/api/public/marketplace/included-perks')) {
          return { ok: true, json: async () => [{ code: 'breakfast', label: 'Breakfast included' }] } as unknown as Response;
        }
        if (url.includes('/api/public/marketplace/host-responsiveness')) {
          return {
            ok: true,
            json: async () => ({ tenantId: 12, hasSufficientSample: true, sampleThreadCount: 5, medianReplyMinutes: 25, replySpeedBadge: 'Replies within 30 mins', isFastReply: true }),
          } as unknown as Response;
        }
        if (url.includes('/api/public/marketplace/verified-review-photos')) {
          return {
            ok: true,
            json: async () => [{ reviewId: 21, rating: 5, guestName: 'Kiran', photoUrl: 'https://cdn.example/goa5.jpg' }],
          } as unknown as Response;
        }
        return { ok: false, status: 404, json: async () => ({}) } as unknown as Response;
      }),
    );

    render(
      <MemoryRouter initialEntries={['/homestays-in-goa?brand=atlastays']}>
        <CurrencyProvider>
          <BookingProvider>
            <Routes>
              <Route path="/homestays-in-goa" element={<CityLandingPage citySlug="goa" />} />
            </Routes>
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );

    await settle();
    expect(screen.getByText('Breakfast included')).toBeInTheDocument();
    expect(screen.getByText('Replies within 30 mins')).toBeInTheDocument();
    expect(screen.getByTestId('city-verified-photos-section')).toBeInTheDocument();
  });

  it('calls GET /api/public/marketplace/listings/{id}/neighborhood-summary and enforces >=4★ suppression in client helpers', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/public/marketplace/listings/88/neighborhood-summary')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              listingId: 88,
              vibeTags: ['Quiet', 'Walkable'],
              walkabilitySummary: '5 mins walk to Baga Beach',
              nearbyHighlights: ['Baga Beach'],
            }),
          } as unknown as Response;
        }
        if (url.includes('/api/public/marketplace/verified-review-photos')) {
          // Even if a buggy upstream returned a 3-star photo, client helper enforces >= 4★
          return {
            ok: true,
            status: 200,
            json: async () => [
              { reviewId: 1, rating: 5, guestName: 'Ok', photoUrl: 'https://cdn/ok.jpg' },
              { reviewId: 2, rating: 3, guestName: 'Low', photoUrl: 'https://cdn/low.jpg' },
            ],
          } as unknown as Response;
        }
        return { ok: false, status: 404, json: async () => ({}) } as unknown as Response;
      }),
    );

    const summary = await fetchListingNeighborhoodSummaryApi(88, 'goa-host');
    expect(summary?.vibeTags).toEqual(['Quiet', 'Walkable']);
    expect(summary?.walkabilitySummary).toContain('Baga Beach');

    const photos = await filterVerifiedReviewPhotosApi([
      { reviewId: 1, rating: 5, isHidden: false, guestName: 'Ok', photoUrl: 'https://cdn/ok.jpg', isPhotoHidden: false },
      { reviewId: 2, rating: 3, isHidden: false, guestName: 'Low', photoUrl: 'https://cdn/low.jpg', isPhotoHidden: false },
    ]);
    expect(photos.map((p) => p.reviewId)).toEqual([1]);

    // Sanity check empty-input guards don't fire unnecessary requests
    expect(await deriveIncludedPerksApi(null, [])).toEqual([]);
    expect(await computeHostResponsivenessApi({ hostTenantId: 1, replyMinutesSamples: [10], confirmedBookings: 1, totalBookingRequests: 1 })).toBeNull();
    expect(await fetchCombinedGroupSearchApi(1, [])).toEqual([]);
  });
});
