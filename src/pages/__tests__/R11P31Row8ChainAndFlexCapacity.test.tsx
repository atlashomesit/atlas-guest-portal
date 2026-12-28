/**
 * @vitest-environment jsdom
 *
 * R11-P31B Row 8 proving tests:
 * 1. sisterAvailabilityClient forwards adults, children, infants, childAges to
 *    /api/public/chain/sister-availability and /api/public/chain/search (and ChainSearchPage forwards them too).
 * 2. SearchPage forwards adults, children, infants, childAges to /api/availability/flexible
 *    and filters out MaxChildren=0 / MaxAdults-exceeded / infantsCountTowardGuestLimit-exceeded listings
 *    from flexMatchesByListingId display.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fetchChainSearch, fetchSisterAvailability } from '@/api/sisterAvailabilityClient';
import { CurrencyProvider } from '@/contexts/CurrencyContext';
import type { PublicListing } from '@/api/listingClient';
import ChainSearchPage from '@/pages/ChainSearchPage';
import SearchPage from '@/pages/SearchPage';
import { settle } from '@/test/settle';

const mockRooms: PublicListing[] = [
  {
    id: 500101,
    propertyId: 1,
    name: 'Adults Only Flex Loft',
    maxGuests: 4,
    maxAdults: 4,
    maxChildren: 0,
    infantsCountTowardGuestLimit: false,
    baseNightlyRate: 3000,
    propertyAddress: 'Goa',
    photoUrls: [],
    amenityCodes: [],
  } as PublicListing,
  {
    id: 500102,
    propertyId: 1,
    name: 'Two Adults Max Flex Room',
    maxGuests: 4,
    maxAdults: 2,
    maxChildren: 2,
    infantsCountTowardGuestLimit: false,
    baseNightlyRate: 3200,
    propertyAddress: 'Goa',
    photoUrls: [],
    amenityCodes: [],
  } as PublicListing,
  {
    id: 500103,
    propertyId: 1,
    name: 'Strict Infant Flex Room',
    maxGuests: 4,
    maxAdults: 4,
    maxChildren: 2,
    infantsCountTowardGuestLimit: true,
    baseNightlyRate: 3400,
    propertyAddress: 'Goa',
    photoUrls: [],
    amenityCodes: [],
  } as PublicListing,
  {
    id: 500104,
    propertyId: 1,
    name: 'Family Flex Villa',
    maxGuests: 4,
    maxAdults: 3,
    maxChildren: 2,
    infantsCountTowardGuestLimit: false,
    baseNightlyRate: 3800,
    propertyAddress: 'Goa',
    photoUrls: [],
    amenityCodes: [],
  } as PublicListing,
];

vi.mock('@/api/listingClient', () => ({
  fetchPublicListings: () => Promise.resolve(mockRooms),
}));

vi.mock('@/tenant/tenantContext', () => ({
  getTenantContext: () => ({ slug: 'royal-chain', name: 'Royal Chain' }),
}));

vi.mock('@/runtime-config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/runtime-config')>();
  return { ...actual, getApiBaseUrl: () => 'https://api.example.com', getGlobalDiscountPercent: () => 0 };
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('R11-P31B Row 8: sisterAvailabilityClient, ChainSearchPage, and SearchPage flexible-date capacity parity', () => {
  it('forwards adults, children, infants, and childAges to /api/public/chain/sister-availability and /api/public/chain/search', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/public/chain/sister-availability')) {
        return jsonResponse({
          sourceSoldOut: true,
          checkIn: '2026-12-10',
          checkOut: '2026-12-12',
          nights: 2,
          guests: 4,
          properties: [],
        });
      }
      return jsonResponse({
        checkIn: '2026-12-10',
        checkOut: '2026-12-12',
        guests: 4,
        nights: 2,
        cities: ['Goa'],
        properties: [],
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    await fetchSisterAvailability(
      10,
      '2026-12-10',
      '2026-12-12',
      4,
      'royal-chain',
      undefined,
      { adults: 3, children: 1, infants: 1, childAges: [6] },
    );

    const sisterUrl = new URL(String(fetchMock.mock.calls[0][0]));
    expect(sisterUrl.pathname).toBe('/api/public/chain/sister-availability');
    expect(sisterUrl.searchParams.get('guests')).toBe('4');
    expect(sisterUrl.searchParams.get('adults')).toBe('3');
    expect(sisterUrl.searchParams.get('children')).toBe('1');
    expect(sisterUrl.searchParams.get('infants')).toBe('1');
    expect(sisterUrl.searchParams.get('childAges')).toBe('6');

    await fetchChainSearch(
      {
        checkIn: '2026-12-10',
        checkOut: '2026-12-12',
        guests: 4,
        city: 'Goa',
        party: { adults: 3, children: 1, infants: 1, childAges: [6, 9] },
      },
      'royal-chain',
    );

    const chainUrl = new URL(String(fetchMock.mock.calls[1][0]));
    expect(chainUrl.pathname).toBe('/api/public/chain/search');
    expect(chainUrl.searchParams.get('guests')).toBe('4');
    expect(chainUrl.searchParams.get('adults')).toBe('3');
    expect(chainUrl.searchParams.get('children')).toBe('1');
    expect(chainUrl.searchParams.get('infants')).toBe('1');
    expect(chainUrl.searchParams.get('childAges')).toBe('6,9');
    expect(chainUrl.searchParams.get('city')).toBe('Goa');

    // ChainSearchPage reads URL party params and forwards them to /api/public/chain/search
    render(
      <MemoryRouter initialEntries={['/chain-search?checkIn=2026-12-10&checkOut=2026-12-12&guests=4&adults=3&children=1&infants=1&childAges=7']}>
        <ChainSearchPage />
      </MemoryRouter>,
    );
    await settle();

    const pageChainCall = fetchMock.mock.calls
      .map((c) => String(c[0]))
      .find((u) => u.includes('/api/public/chain/search') && u.includes('childAges=7'));
    expect(pageChainCall).toBeTruthy();
    const pageUrl = new URL(pageChainCall!);
    expect(pageUrl.searchParams.get('adults')).toBe('3');
    expect(pageUrl.searchParams.get('children')).toBe('1');
    expect(pageUrl.searchParams.get('infants')).toBe('1');
    expect(pageUrl.searchParams.get('childAges')).toBe('7');
  });

  it('SearchPage forwards adults, children, infants, childAges to /api/availability/flexible and filters out party-ineligible flex pills', async () => {
    const requestedUrls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes('/api/availability/flexible')) {
        // Return all 4 rooms from the server to prove client-side flex filtering ALSO guards against
        // MaxChildren=0, MaxAdults<adults, and infantsCountTowardGuestLimit!
        return jsonResponse({
          mode: 'plus_minus_1',
          matches: [
            { listingId: 500101, checkIn: '2026-12-11', checkOut: '2026-12-13', allInTotal: 6000 },
            { listingId: 500102, checkIn: '2026-12-11', checkOut: '2026-12-13', allInTotal: 6400 },
            { listingId: 500103, checkIn: '2026-12-11', checkOut: '2026-12-13', allInTotal: 6800 },
            { listingId: 500104, checkIn: '2026-12-11', checkOut: '2026-12-13', allInTotal: 7600 },
          ],
        });
      }
      return jsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <CurrencyProvider>
        <MemoryRouter initialEntries={['/search?checkIn=2026-12-10&checkOut=2026-12-12&guests=4&adults=3&children=1&infants=1&childAges=6&flex=plus_minus_1']}>
          <SearchPage />
        </MemoryRouter>
      </CurrencyProvider>,
    );
    await settle();
    await settle();

    const flexCall = requestedUrls.find((u) => u.includes('/api/availability/flexible'));
    expect(flexCall).toBeTruthy();
    const flexUrl = new URL(flexCall!);
    expect(flexUrl.searchParams.get('guests')).toBe('4');
    expect(flexUrl.searchParams.get('adults')).toBe('3');
    expect(flexUrl.searchParams.get('children')).toBe('1');
    expect(flexUrl.searchParams.get('infants')).toBe('1');
    expect(flexUrl.searchParams.get('childAges')).toBe('6');

    // Only Family Flex Villa (500104) satisfies adults=3, children=1, infants=1!
    expect(screen.getByTestId('flex-match-pill-500104')).toBeInTheDocument();
    expect(screen.queryByTestId('flex-match-pill-500101')).toBeNull(); // MaxChildren=0
    expect(screen.queryByTestId('flex-match-pill-500102')).toBeNull(); // MaxAdults=2 < 3
    expect(screen.queryByTestId('flex-match-pill-500103')).toBeNull(); // InfantsCountTowardGuestLimit: 4+1=5 > 4
  });
});
