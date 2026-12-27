import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CurrencyProvider } from '@/contexts/CurrencyContext';
import { BookingProvider } from '@/contexts/BookingContext';
import type { PublicListing } from '@/api/listingClient';

vi.mock('@/api/listingClient', async () => {
  const actual = await vi.importActual<typeof import('@/api/listingClient')>('@/api/listingClient');
  return {
    ...actual,
    fetchPublicListings: vi.fn(),
  };
});

vi.mock('@/api/client', () => ({
  buildApiUrl: (p: string) => `https://api.test${p}`,
  getApiHeaders: () => ({}),
}));

vi.mock('@/runtime-config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/runtime-config')>();
  return { ...actual, getApiBaseUrl: () => 'https://api.test', getGlobalDiscountPercent: () => 0 };
});

vi.mock('@/hooks/useMarketplaceCardPrices', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useMarketplaceCardPrices')>();
  return {
    ...actual,
    useMarketplaceCardPrices: (items: { id: number }[]) =>
      new Map(
        items.map((i) => [
          i.id,
          {
            status: 'ready' as const,
            display: { standardNightly: null, realNightly: 4500, savingsPercent: 0, total: 4500, nights: 1 },
          },
        ]),
      ),
  };
});

vi.mock('@/api/availabilitySummaryClient', () => ({
  fetchAvailabilitySummary: vi.fn().mockResolvedValue([]),
}));

import { fetchPublicListings } from '@/api/listingClient';
import { _resetTenantResolutionForTests } from '@/tenant/tenantResolver';
import * as useTenantListingsModule from '@/hooks/useTenantListings';
import { mergeHydratedGuestReadyBadge } from '@/components/property/GuestReadyHostBadge';
import CityLandingPage from '@/pages/CityLandingPage';
import HomePage_Locations from '@/components/homepage_components/homepage_locations/HomePage_Locations';
import { settle } from '@/test/settle';

const readyBadge = {
  code: 'guest_ready_host',
  label: 'Guest-Ready Host',
  description: 'Verified property setup, online checkout ready, and active host communication.',
};

const goaReadyListing: PublicListing = {
  id: 801,
  maxGuests: 4,
  propertyName: 'Palm Coast Villa',
  propertyAddress: 'Near Calangute Beach, North Goa, India',
  name: 'Garden-view room',
  displayName: 'Garden-view room',
  baseNightlyRate: 4500,
  photoUrls: [],
  coverPhotoUrl: null,
  propertyRating: 4.9,
  reviewCount: 15,
  wifiSpeedMbps: 50,
  isGuestReadyHost: true,
  engagementBadge: readyBadge,
};

describe('HENG-012-FIX direct storefront Guest-Ready Host badge parity', () => {
  beforeEach(() => {
    _resetTenantResolutionForTests();
    vi.mocked(fetchPublicListings).mockReset();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }) as unknown as Response),
    );
  });

  afterEach(() => {
    _resetTenantResolutionForTests();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('mergeHydratedGuestReadyBadge does NOT clobber existing true badge when detail payload omits isGuestReadyHost', () => {
    const prev = { isGuestReadyHost: true, engagementBadge: readyBadge };
    const updates = mergeHydratedGuestReadyBadge(prev, { isGuestReadyHost: undefined, engagementBadge: undefined });
    expect(updates.isGuestReadyHost).toBeUndefined();
    expect(updates.engagementBadge).toBeUndefined();

    const explicitFalse = mergeHydratedGuestReadyBadge(prev, { isGuestReadyHost: false });
    expect(explicitFalse.isGuestReadyHost).toBe(false);

    const hydrated = mergeHydratedGuestReadyBadge({}, { isGuestReadyHost: true, engagementBadge: readyBadge });
    expect(hydrated.isGuestReadyHost).toBe(true);
    expect(hydrated.engagementBadge).toEqual(readyBadge);
  });

  it('mapDtoToProperty preserves isGuestReadyHost and engagementBadge from PublicListing', () => {
    const mapped = useTenantListingsModule.mapDtoToProperty(goaReadyListing);
    expect(mapped.isGuestReadyHost).toBe(true);
    expect(mapped.engagementBadge).toEqual(readyBadge);
  });

  it('CityLandingPage forwards isGuestReadyHost and engagementBadge to ListingCard with zero Atlas branding', async () => {
    vi.mocked(fetchPublicListings).mockResolvedValue([goaReadyListing]);

    render(
      <MemoryRouter>
        <CurrencyProvider>
          <BookingProvider>
            <CityLandingPage citySlug="goa" />
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );

    await settle();
    const badge = await screen.findByTestId('guest-ready-host-badge');
    expect(badge).toHaveTextContent('Guest-Ready Host');
    expect(badge.textContent).not.toMatch(/atlas/i);
  });

  it('HomePage_Locations renders GuestReadyHostBadge on direct storefront home listing cards with zero Atlas branding', async () => {
    vi.spyOn(useTenantListingsModule, 'useTenantListings').mockReturnValue({
      listings: [{ id: '801', title: 'Garden-view room' }] as never,
      properties: [useTenantListingsModule.mapDtoToProperty(goaReadyListing)],
      state: 'success',
      fetchErrorMessage: null,
      refetch: vi.fn(),
    });

    render(
      <MemoryRouter>
        <CurrencyProvider>
          <BookingProvider>
            <HomePage_Locations />
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );

    await settle();
    const badge = await screen.findByTestId('guest-ready-host-badge');
    expect(badge).toHaveTextContent('Guest-Ready Host');
    expect(badge.textContent).not.toMatch(/atlas/i);
  });
});
