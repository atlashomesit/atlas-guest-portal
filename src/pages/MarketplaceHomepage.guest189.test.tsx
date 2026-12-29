/**
 * GUEST-189 (P0): Public Marketplace (atlastays.com/) desktop 1366px + mobile 360px/390px:
 * 1. Desktop "Filters" collapsed by default behind >=44px trigger with active filter count.
 * 2. Single primary search bar above the fold (Navbar hides navbar-search-pill on marketplace home;
 *    marketplace-search stays inside collapsed Filters).
 * 3. Card badges deduplicate Wi-Fi/Wifi and cap visible feature chips to <=3 + "+N more" overflow,
 *    preserving >=4★ review suppression.
 * 4. Map toggle and trust strip clarify mapped properties/locations vs total listings.
 * 5. a0.muscache.com ORB fix: same-origin /img proxy allowlist (strict HTTPS + raster Content-Type,
 *    SSRF-safe), referrerPolicy="no-referrer", and secondary fallback photo support in OptimizedImage.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { BookingProvider } from '@/contexts/BookingContext';
import { CurrencyProvider } from '@/contexts/CurrencyContext';
import Navbar from '@/components/commonComponents/navbar/Navbar';
import OptimizedImage from '@/components/ui/OptimizedImage';
import { CompareStaysDrawer } from '@/components/marketplace/CompareStaysDrawer';
import SplitStayPairCard from '@/components/marketplace/SplitStayPairCard';
import {
  buildGuestImageSrcSet,
  GUEST_IMAGE_PROXY_PATH,
  toTransformedGuestImageUrl,
} from '@/utils/guestImageUrl';
import * as guestImageProxy from '../../functions/_lib/guestImageProxy';
import { onRequest as imgProxyOnRequest } from '../../functions/img';
import { _resetTenantResolutionForTests, setMarketplaceMode } from '@/tenant/tenantResolver';
import { _setTenantContextForTests } from '@/tenant/tenantContext';
import { settle } from '@/test/settle';

vi.mock('@/api/client', () => ({
  buildApiUrl: (p: string) => `https://api.test${p}`,
  getApiHeaders: (t?: string | null) => (t ? { 'X-Tenant-Slug': t } : { 'X-Tenant-Slug': 'atlas' }),
}));
vi.mock('@/components/SEO', () => ({ default: () => null }));
vi.mock('@/components/map/MultiPinMap', () => ({ default: () => <div data-testid="mock-map" /> }));
vi.mock('@/components/ReviewSummary', () => ({ default: () => null }));
vi.mock('@/components/OwnerShareBadge', () => ({ default: () => null }));
vi.mock('@/components/apartments/SkeletonCard', () => ({ default: () => null }));
vi.mock('@/utils/guestHistory', () => ({ getFavoriteIds: () => [], toggleFavorite: () => false }));
vi.mock('@/tenant/paymentRail', () => ({ hasOnlinePaymentRail: () => true, hasRazorpayRail: () => true, hasDirectUpiQrRail: () => false }));
vi.mock('@/utils/marketplaceListingCover', () => ({
  enrichMarketplaceCoverItems: async <T,>(items: T[]) => items,
}));

import MarketplaceHomepage from './MarketplaceHomepage';
// The strip loads its city counter lazily; loading it up front lets settle() drain the whole chain.
import '@/utils/cityStayCounts';
import { clearMarketplaceCardPriceCache } from '@/hooks/useMarketplaceCardPrices';

const marketplaceCss = fs.readFileSync(path.resolve(__dirname, 'marketplace-homepage.css'), 'utf8');

const MUSCACHE_URL = 'https://a0.muscache.com/im/pictures/hosting/Hosting-123/original/cover.jpeg';
const FALLBACK_BLOB_URL =
  'https://atlashomestorage.blob.core.windows.net/atlas-media/atlas/5/fallback.jpg';

const BADGE_HEAVY_LISTING = {
  id: 901,
  propertyId: 11,
  propertyName: 'Atlas Residency',
  tenantSlug: 'atlas-homes',
  tenantName: 'Atlas Homes',
  title: 'Executive Suite 302',
  city: 'Hyderabad',
  pricePerNight: 3200,
  maxGuests: 3,
  slug: '302',
  coverImageUrl: MUSCACHE_URL,
  rating: 4.8,
  reviewCount: 22,
  isInstantBookable: true,
  hasSelfCheckIn: true,
  selfCheckInMethod: 'smart_lock',
  hasDedicatedWorkspace: true,
  wifiSpeedMbps: 150,
  couplesWelcome: true,
  localIdAccepted: true,
  paymentTiming: 'pay_at_property' as const,
  hasFreeCancellation: true,
  hasBreakfastIncluded: true,
  isGstRegistered: true,
  isEcoCertified: true,
  amenityCodes: ['wifi', 'Wi-Fi', 'workspace_dedicated', 'smart_lock', 'ac', 'parking', 'kitchen'],
  amenities: ['Wifi', 'Free Wi-Fi', 'Air Conditioning'],
};

const LOW_RATED_LISTING = {
  id: 902,
  propertyId: 11,
  propertyName: 'Atlas Residency',
  tenantSlug: 'atlas-homes',
  tenantName: 'Atlas Homes',
  title: 'Compact Room 303',
  city: 'Hyderabad',
  pricePerNight: 2100,
  maxGuests: 2,
  slug: '303',
  rating: 3.4,
  reviewCount: 4,
  amenityCodes: ['wifi', 'ac'],
};

const SECOND_PROPERTY_LISTINGS = [
  {
    id: 903,
    propertyId: 12,
    propertyName: 'Goa Palm Villa',
    tenantSlug: 'goa-palm',
    tenantName: 'Goa Palm',
    title: 'Palm Pool Room A',
    city: 'Goa',
    pricePerNight: 5200,
    maxGuests: 4,
    slug: '903',
    rating: 4.6,
    reviewCount: 9,
    amenityCodes: ['wifi'],
  },
  {
    id: 904,
    propertyId: 12,
    propertyName: 'Goa Palm Villa',
    tenantSlug: 'goa-palm',
    tenantName: 'Goa Palm',
    title: 'Palm Pool Room B',
    city: 'Goa',
    pricePerNight: 5400,
    maxGuests: 4,
    slug: '904',
    rating: 4.7,
    reviewCount: 6,
    amenityCodes: ['wifi'],
  },
  {
    id: 905,
    propertyId: 12,
    propertyName: 'Goa Palm Villa',
    tenantSlug: 'goa-palm',
    tenantName: 'Goa Palm',
    title: 'Palm Garden Room C',
    city: 'Goa',
    pricePerNight: 4900,
    maxGuests: 2,
    slug: '905',
    rating: 4.5,
    reviewCount: 5,
    amenityCodes: ['wifi'],
  },
];

const MOCK_PROPERTIES = [
  {
    propertyId: 11,
    listingId: 901,
    tenantSlug: 'atlas-homes',
    propertyName: 'Atlas Residency',
    propertyAddress: 'Hyderabad, Telangana',
    listingName: 'Executive Suite 302',
    latitude: 17.4319,
    longitude: 78.4071,
  },
  {
    propertyId: 11,
    listingId: 902,
    tenantSlug: 'atlas-homes',
    propertyName: 'Atlas Residency',
    propertyAddress: 'Hyderabad, Telangana',
    listingName: 'Compact Room 303',
    latitude: 17.4319,
    longitude: 78.4071,
  },
  {
    propertyId: 12,
    listingId: 903,
    tenantSlug: 'goa-palm',
    propertyName: 'Goa Palm Villa',
    propertyAddress: 'Calangute, Goa',
    listingName: 'Palm Pool Room A',
    latitude: 15.5439,
    longitude: 73.7553,
  },
];

function stubMarketplaceApi(items = [BADGE_HEAVY_LISTING, LOW_RATED_LISTING, ...SECOND_PROPERTY_LISTINGS]) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/marketplace/properties')) {
        return { ok: true, json: async () => MOCK_PROPERTIES } as unknown as Response;
      }
      if (url.includes('/marketplace/listings')) {
        return {
          ok: true,
          json: async () => ({ items, total: items.length, page: 1, pageSize: 20 }),
        } as unknown as Response;
      }
      return { ok: true, json: async () => ({}) } as unknown as Response;
    }),
  );
}

describe('GUEST-189: Public Marketplace above-the-fold layout, single search bar, deduped/capped badges, map clarity & muscache ORB fix', () => {
  const originalWidth = window.innerWidth;

  beforeEach(() => {
    clearMarketplaceCardPriceCache();
    _resetTenantResolutionForTests();
    _setTenantContextForTests(null);
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1366 });
    stubMarketplaceApi();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    _resetTenantResolutionForTests();
    _setTenantContextForTests(null);
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: originalWidth });
  });

  it('defaults desktop (1366px) Filters panel to collapsed behind a visible >=44px trigger with active filter count badge', async () => {
    render(
      <MemoryRouter initialEntries={['/?brand=atlastays']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );
    await settle();

    const disclosure = screen.getByTestId('marketplace-secondary-filters');
    expect(disclosure).not.toHaveAttribute('open');

    const trigger = screen.getByTestId('marketplace-mobile-filters-chip');
    expect(trigger).toBeInTheDocument();
    expect(trigger).toHaveTextContent(/Filters/i);

    // Desktop CSS must NOT hide the summary button with display: none
    expect(marketplaceCss).not.toMatch(/@media\s*\(min-width:\s*768px\)\s*\{\s*\.marketplace-secondary\s*>\s*summary\s*\{\s*display:\s*none;/);

    // Clicking the trigger expands the panel; toggling a filter increments the active count badge
    fireEvent.click(trigger);
    expect(disclosure).toHaveAttribute('open');

    fireEvent.click(screen.getByTestId('marketplace-filter-free-cancellation'));
    await settle();
    expect(trigger).toHaveTextContent(/\(1\)/);
  });

  it('suppresses duplicate desktop navbar-search-pill on the marketplace homepage while preserving it on inner pages', () => {
    setMarketplaceMode(true);
    const { unmount } = render(
      <MemoryRouter initialEntries={['/?brand=atlastays']}>
        <CurrencyProvider>
          <BookingProvider>
            <Navbar />
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('navbar-search-pill')).toBeNull();
    expect(screen.queryByTestId('mobile-search-pill')).toBeNull();
    unmount();

    render(
      <MemoryRouter initialEntries={['/homes/atlas302/901?brand=atlastays']}>
        <CurrencyProvider>
          <BookingProvider>
            <Navbar />
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('navbar-search-pill')).toBeInTheDocument();
  });

  it('deduplicates Wi-Fi/Wifi card chips, caps visible feature badges to <=3 with +N overflow, and enforces >=4★ suppression across 1366px/360px/390px', async () => {
    for (const width of [1366, 360, 390]) {
      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width });
      const { unmount } = render(
        <MemoryRouter initialEntries={['/?brand=atlastays']}>
          <MarketplaceHomepage />
        </MemoryRouter>,
      );
      await settle();

      const cards = screen.getAllByTestId('marketplace-card');
      expect(cards.length).toBe(5);

      const heavyCard = cards[0];
      // Zero duplicate Wi-Fi / Wifi amenity chips alongside marketplace-wifi-badge
      const amenityChips = within(heavyCard).queryAllByTestId('marketplace-amenity-chip');
      const wifiAmenityDupes = amenityChips.filter((el) => /wi-?fi/i.test(el.textContent ?? ''));
      expect(wifiAmenityDupes).toHaveLength(0);

      // Visible feature badges are strictly capped at <= 3, with +N overflow indicator
      const visibleBadges = within(heavyCard).getAllByTestId('marketplace-card-visible-badge');
      expect(visibleBadges.length).toBeLessThanOrEqual(3);
      expect(visibleBadges.length).toBeGreaterThan(0);

      const overflowPill = within(heavyCard).getByTestId('marketplace-card-badges-overflow');
      expect(overflowPill.textContent).toMatch(/^\+\d+\s+more$/i);

      const overflowList = within(heavyCard).getByTestId('marketplace-card-badges-overflow-list');
      expect(overflowList).toHaveAttribute('hidden');

      // Founder guardrail: <4★ rating (3.4) suppressed; >=4★ rating (4.8) shown
      expect(within(heavyCard).getByText('4.8')).toBeInTheDocument();
      const lowCard = cards[1];
      expect(within(lowCard).queryByText('3.4')).toBeNull();

      unmount();
    }
  });

  it('clarifies mapped property locations vs total listings in both the trust strip and Map toggle button', async () => {
    render(
      <MemoryRouter initialEntries={['/?brand=atlastays']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );
    await settle();

    // 2 mapped properties across 5 listings
    const trustStrip = screen.getByTestId('marketplace-trust-strip');
    expect(trustStrip).toHaveTextContent('2 properties');
    expect(trustStrip).toHaveTextContent('5 listings');

    const mapBtn = screen.getByTestId('marketplace-map-toggle');
    expect(mapBtn).toHaveTextContent('Map (2)');
    expect(mapBtn).toHaveTextContent(/locations/i);
  });

  it('proxies a0.muscache.com safely through /img (SSRF-safe, strict HTTPS + raster Content-Type) and sets referrerPolicy="no-referrer" + secondary photo fallback on OptimizedImage', async () => {
    // 1. Client URL rewriter + srcset route a0.muscache.com through same-origin /img
    const transformed = toTransformedGuestImageUrl(MUSCACHE_URL, 768);
    expect(transformed).toBeDefined();
    expect(transformed!.startsWith(`${GUEST_IMAGE_PROXY_PATH}?`)).toBe(true);
    expect(transformed).toContain(encodeURIComponent(MUSCACHE_URL));

    const srcset = buildGuestImageSrcSet(MUSCACHE_URL);
    expect(srcset).toBeDefined();
    expect(srcset).toContain('/img?');
    expect(srcset).toContain('480w');

    // 2. Proxy allowlist accepts https://a0.muscache.com and blocks SSRF / http / creds / non-allowlisted hosts
    const isAllowedProxy = (guestImageProxy as Record<string, unknown>).isAllowedProxyImageUrl as
      | ((raw: string) => boolean)
      | undefined;
    expect(typeof isAllowedProxy).toBe('function');
    expect(isAllowedProxy!(MUSCACHE_URL)).toBe(true);
    expect(isAllowedProxy!(FALLBACK_BLOB_URL)).toBe(true);
    expect(isAllowedProxy!('http://a0.muscache.com/im/pictures/1.jpg')).toBe(false);
    expect(isAllowedProxy!('https://user:pass@a0.muscache.com/im/pictures/1.jpg')).toBe(false);
    expect(isAllowedProxy!('https://a0.muscache.com:8443/im/pictures/1.jpg')).toBe(false);
    expect(isAllowedProxy!('https://evil.muscache.com/im/pictures/1.jpg')).toBe(false);
    expect(isAllowedProxy!('https://169.254.169.254/latest/meta-data/')).toBe(false);

    // 3. Cloudflare Pages Function /img proxies a0.muscache.com JPEG and rejects non-raster HTML / SVG / redirects
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('html-trap')) {
        return new Response('<html>blocked</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      }
      if (String(url).includes('redirect-trap')) {
        return new Response(null, { status: 302, headers: { Location: 'https://127.0.0.1/' } });
      }
      return new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const okRes = await imgProxyOnRequest({
      request: new Request(`https://atlastays.com/img?u=${encodeURIComponent(MUSCACHE_URL)}&w=768`),
    });
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('Content-Type')).toBe('image/jpeg');
    expect(okRes.headers.get('X-Atlas-Image-Proxy')).toBe('1');

    const htmlRes = await imgProxyOnRequest({
      request: new Request(
        `https://atlastays.com/img?u=${encodeURIComponent('https://a0.muscache.com/im/html-trap.jpg')}`,
      ),
    });
    expect(htmlRes.status).toBe(502);

    const redirRes = await imgProxyOnRequest({
      request: new Request(
        `https://atlastays.com/img?u=${encodeURIComponent('https://a0.muscache.com/im/redirect-trap.jpg')}`,
      ),
    });
    expect(redirRes.status).toBe(400);

    // 4. OptimizedImage sets referrerPolicy="no-referrer" and falls back to secondary photo if primary fails
    const { container } = render(
      <OptimizedImage
        src={MUSCACHE_URL}
        fallbackSrcs={[FALLBACK_BLOB_URL]}
        alt="Executive Suite 302"
      />,
    );
    const img = container.querySelector('img') as HTMLImageElement;
    expect(img).toBeTruthy();
    expect(img.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(img.getAttribute('src')).toContain('/img?');

    // Primary proxy fails -> retries raw primary -> fails again -> falls back to secondary photo
    fireEvent.error(img);
    expect(img.getAttribute('src')).toBe(MUSCACHE_URL);
    expect(img.getAttribute('referrerpolicy')).toBe('no-referrer');

    fireEvent.error(img);
    expect(img.getAttribute('src')).toContain(encodeURIComponent(FALLBACK_BLOB_URL));
  });

  it('keeps ExploreDestinationsStrip outside collapsed Filters (below the grid) and proxies a0.muscache.com photos with no-referrer in ExploreDestinationsStrip, CompareStaysDrawer, and SplitStayPairCard', async () => {
    render(
      <MemoryRouter initialEntries={['/?brand=atlastays']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );
    await settle();

    const disclosure = screen.getByTestId('marketplace-secondary-filters');
    expect(disclosure).not.toHaveAttribute('open');

    const strip = screen.getByTestId('marketplace-destinations-strip');
    // Must NOT be trapped inside the collapsed Filters disclosure
    expect(strip.closest('[data-testid="marketplace-secondary-filters"]')).toBeNull();

    // Must render AFTER marketplace-grid so stays remain above the 768px laptop fold
    const grid = screen.getByTestId('marketplace-grid');
    expect(Boolean(grid.compareDocumentPosition(strip) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);

    // Hyderabad destination chip borrows BADGE_HEAVY_LISTING's muscache cover -> must proxy via /img + no-referrer
    const hydChip = within(strip).getByTestId('marketplace-destination-chip-hyderabad');
    const hydThumb = within(hydChip).getByTestId('marketplace-destination-thumb');
    expect(hydThumb.getAttribute('src')).toContain(`${GUEST_IMAGE_PROXY_PATH}?`);
    expect(hydThumb.getAttribute('src')).toContain(encodeURIComponent(MUSCACHE_URL));
    expect(hydThumb.getAttribute('referrerpolicy')).toBe('no-referrer');

    cleanup();

    // CompareStaysDrawer tray & modal table images must proxy muscache + set referrerPolicy="no-referrer"
    const { container: compareContainer, unmount: unmountCompare } = render(
      <MemoryRouter>
        <CompareStaysDrawer
          items={[
            {
              id: 901,
              title: 'Executive Suite 302',
              location: 'Hyderabad',
              imageUrl: MUSCACHE_URL,
              allInTotalLabel: '₹3,200 / night',
              maxGuests: 3,
              href: '/homes/atlas302/901',
            },
            {
              id: 903,
              title: 'Palm Pool Room A',
              location: 'Goa',
              imageUrl: FALLBACK_BLOB_URL,
              allInTotalLabel: '₹5,200 / night',
              maxGuests: 4,
              href: '/homes/goa/903',
            },
          ]}
          open
          onOpen={() => {}}
          onClose={() => {}}
          onRemove={() => {}}
          onClear={() => {}}
        />
      </MemoryRouter>,
    );
    const compareImgs = Array.from(compareContainer.querySelectorAll('img'));
    expect(compareImgs.length).toBeGreaterThanOrEqual(4);
    const muscacheCompareImgs = compareImgs.filter((el) =>
      (el.getAttribute('src') ?? '').includes(encodeURIComponent(MUSCACHE_URL)),
    );
    expect(muscacheCompareImgs.length).toBe(2);
    for (const el of muscacheCompareImgs) {
      expect(el.getAttribute('src')).toContain(`${GUEST_IMAGE_PROXY_PATH}?`);
      expect(el.getAttribute('referrerpolicy')).toBe('no-referrer');
    }
    unmountCompare();

    // SplitStayPairCard images must proxy muscache + set referrerPolicy="no-referrer"
    const { container: splitContainer } = render(
      <MemoryRouter>
        <SplitStayPairCard
          pair={{
            id: 'pair-1',
            combinedTotal: 12000,
            changeoverDate: '2027-01-12',
            distanceKm: 1.5,
            leg1: {
              listingId: 901,
              title: 'Executive Suite 302',
              city: 'Hyderabad',
              tenantSlug: 'atlas-homes',
              slug: '302',
              imageUrl: MUSCACHE_URL,
              checkIn: '2027-01-10',
              checkOut: '2027-01-12',
              nights: 2,
              totalPrice: 6400,
            },
            leg2: {
              listingId: 903,
              title: 'Palm Pool Room A',
              city: 'Goa',
              tenantSlug: 'goa-palm',
              slug: '903',
              imageUrl: FALLBACK_BLOB_URL,
              checkIn: '2027-01-12',
              checkOut: '2027-01-14',
              nights: 2,
              totalPrice: 5600,
            },
          }}
          guests={2}
        />
      </MemoryRouter>,
    );
    const splitImgs = Array.from(splitContainer.querySelectorAll('img'));
    expect(splitImgs.length).toBe(2);
    expect(splitImgs[0].getAttribute('src')).toContain(`${GUEST_IMAGE_PROXY_PATH}?`);
    expect(splitImgs[0].getAttribute('src')).toContain(encodeURIComponent(MUSCACHE_URL));
    expect(splitImgs[0].getAttribute('referrerpolicy')).toBe('no-referrer');
  });

  it('HENG-012: keeps Guest-Ready Host badge inside the 3 visible card slots even on badge-heavy listings (never hidden in overflow)', async () => {
    const readyHeavy = {
      ...BADGE_HEAVY_LISTING,
      dealLabel: '15% off',
      topHost: true,
      isGuestReadyHost: true,
      engagementBadge: {
        code: 'guest_ready_host',
        label: 'Guest-Ready Host',
        description: 'Verified property setup, online checkout ready, and active host communication.',
      },
    };
    stubMarketplaceApi([readyHeavy, LOW_RATED_LISTING]);
    render(
      <MemoryRouter initialEntries={['/?brand=atlastays']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );
    await settle();

    const card = screen.getAllByTestId('marketplace-card')[0];
    const visibleSlots = within(card).getAllByTestId('marketplace-card-visible-badge');
    expect(visibleSlots.length).toBeLessThanOrEqual(3);
    expect(visibleSlots.some((slot) => Boolean(within(slot).queryByTestId('guest-ready-host-badge')))).toBe(true);
    const overflowList = within(card).getByTestId('marketplace-card-badges-overflow-list');
    expect(within(overflowList).queryByTestId('guest-ready-host-badge')).toBeNull();
  });
});
