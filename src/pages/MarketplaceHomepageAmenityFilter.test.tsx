// MKT-026 - the amenity pill must reach GET /marketplace/listings as `amenities=` (so the server
// filters before pagination and page 2+ is filtered too), and the title/text guess must only run
// for an older API or a pill with no server code (Pet Friendly).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/api/client', () => ({ buildApiUrl: (p: string) => `https://api.test${p}` }));
vi.mock('@/api/marketplaceFunnel', () => ({ recordMarketplaceFunnelEvent: vi.fn().mockResolvedValue(undefined) }));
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
import {
  isFamilyFriendlyPill,
  isPetFriendlyPill,
  serverAccessibilityCodeFor,
  serverAccessibilityCodesFor,
  serverAmenityCodesFor,
} from '@/utils/amenityFilters';
import { settle } from '../test/settle';

function listing(id: number, title: string, amenityCodes?: string[]) {
  return {
    id, tenantSlug: 'atlas', tenantName: 'Atlas', title, city: 'Testville', pricePerNight: 5000,
    maxGuests: 2, slug: String(id), hasVerifiedPhotos: true, ...(amenityCodes ? { amenityCodes } : {}),
  };
}

let requests: string[] = [];
let respond: (u: URL) => unknown;

beforeEach(() => {
  requests = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const u = String(url);
      if (u.includes('/marketplace/properties') || u.includes('/marketplace/funnel')) {
        return { ok: true, json: async () => [] } as unknown as Response;
      }
      const parsed = new URL(u, 'https://api.test');
      if (parsed.pathname !== '/marketplace/listings' || parsed.searchParams.get('pageSize') === '50') {
        return { ok: true, json: async () => ({ items: [], total: 0, page: 1, pageSize: 50 }) } as unknown as Response;
      }
      requests.push(u);
      return { ok: true, json: async () => respond(parsed) } as unknown as Response;
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const renderPage = () =>
  render(
    <MemoryRouter>
      <MarketplaceHomepage />
    </MemoryRouter>,
  );

describe('MKT-026 marketplace amenity filter is forwarded to the API', () => {
  it('maps pills to master codes; Pet Friendly stays client-only', () => {
    expect(serverAmenityCodesFor('Pool')).toEqual(['swimming_pool', 'pool_private']);
    expect(serverAmenityCodesFor('Mountain View')).toEqual(['mountain_view']);
    expect(serverAmenityCodesFor('Pet Friendly')).toEqual([]);
    expect(serverAmenityCodesFor(null)).toEqual([]);
  });

  it('sends amenities=... on the refetch and shows server-matched villas whose title has no "pool"', async () => {
    respond = (u) =>
      u.searchParams.get('amenities')
        ? { items: [listing(1, 'Villa Azure', ['swimming_pool'])], total: 1, page: 1, pageSize: 20 }
        : { items: [listing(1, 'Villa Azure', ['swimming_pool']), listing(2, 'Heritage Retreat', ['wifi'])], total: 2, page: 1, pageSize: 20 };
    renderPage();
    await settle();
    expect(requests[0]).not.toContain('amenities=');

    fireEvent.click(screen.getByTestId('marketplace-amenity-pool'));
    await settle();

    // The destinations strip counts cities with its own pageSize=50 request.
    const last = new URL(requests.filter((r) => !r.includes('pageSize=50')).at(-1)!);
    expect(last.searchParams.get('amenityGroups')).toBe('swimming_pool,pool_private');
    expect(last.searchParams.get('page')).toBe('1');
    // Pre-fix the client text-guess dropped "Villa Azure" (no 'pool' in the title).
    expect(screen.getAllByTestId('marketplace-card')).toHaveLength(1);
    expect(screen.getByText('Villa Azure')).toBeInTheDocument();
  });

  it('keeps the text fallback for an older API that ignores the parameter and sends no amenityCodes', async () => {
    respond = () => ({
      items: [listing(1, 'Pool House', undefined), listing(2, 'Heritage Retreat', undefined)],
      total: 2, page: 1, pageSize: 20,
    });
    renderPage();
    await settle();
    fireEvent.click(screen.getByTestId('marketplace-amenity-pool'));
    await settle();
    expect(screen.getAllByTestId('marketplace-card')).toHaveLength(1);
    expect(screen.getByText('Pool House')).toBeInTheDocument();
  });

  it('MKT-104: Pet Friendly sends petFriendly=true (no amenities=) and shows the server result without a title guess', async () => {
    const pets = (id: number, title: string) => ({ ...listing(id, title, ['wifi']), petsAllowed: true, petRuleSummary: 'Pets welcome, no fee' });
    respond = (u) => u.searchParams.get('petFriendly') === 'true'
      ? { items: [pets(1, 'Villa Azure'), pets(2, 'Heritage Retreat')], total: 2, page: 1, pageSize: 20 }
      : { items: [listing(1, 'Villa Azure', ['wifi']), listing(2, 'Heritage Retreat', ['wifi'])], total: 2, page: 1, pageSize: 20 };
    renderPage();
    await settle();
    fireEvent.click(screen.getByTestId('marketplace-amenity-pet-friendly'));
    await settle();
    // The destinations strip counts cities with its own pageSize=50 request.
    const last = new URL(requests.filter((r) => !r.includes('pageSize=50')).at(-1)!);
    expect(last.searchParams.get('petFriendly')).toBe('true');
    expect(requests.every((r) => !r.includes('amenities='))).toBe(true);
    // Neither title says "pet": the server's own pet policy decides, so both homes stay.
    expect(screen.getAllByTestId('marketplace-card')).toHaveLength(2);
    expect(screen.getAllByTestId('marketplace-pets-badge')[0]).toHaveTextContent('Pets welcome, no fee');
  });

  it('MKT-105/108: cards show Family & kids and Step-free badges only from host-declared amenityCodes', async () => {
    respond = () => ({
      items: [listing(1, 'Villa Azure', ['crib', 'step_free_entrance']), listing(2, 'Heritage Retreat', ['wifi'])],
      total: 2, page: 1, pageSize: 20,
    });
    renderPage();
    await settle();
    expect(screen.getAllByTestId('marketplace-family-badge')).toHaveLength(1);
    expect(screen.getAllByTestId('marketplace-stepfree-badge')).toHaveLength(1);
  });

  it('MKT-108: Family friendly sends familyFriendly=true (no amenities=) and no title guess', async () => {
    respond = (u) => u.searchParams.get('familyFriendly') === 'true'
      ? { items: [listing(1, 'Villa Azure', ['crib'])], total: 1, page: 1, pageSize: 20 }
      : { items: [listing(1, 'Villa Azure', ['crib']), listing(2, 'Heritage Retreat', ['wifi'])], total: 2, page: 1, pageSize: 20 };
    renderPage();
    await settle();
    fireEvent.click(screen.getByTestId('marketplace-amenity-family-friendly'));
    await settle();
    // The destinations strip counts cities with its own pageSize=50 request.
    const last = new URL(requests.filter((r) => !r.includes('pageSize=50')).at(-1)!);
    expect(last.searchParams.get('familyFriendly')).toBe('true');
    expect(requests.every((r) => !r.includes('amenities='))).toBe(true);
    expect(screen.getAllByTestId('marketplace-card')).toHaveLength(1);
  });

  it('MKT-105: Step-free sends accessibility=step_free_entrance and no amenities=', async () => {
    respond = () => ({ items: [listing(1, 'Villa Azure', ['step_free_entrance'])], total: 1, page: 1, pageSize: 20 });
    renderPage();
    await settle();
    fireEvent.click(screen.getByTestId('marketplace-amenity-step-free'));
    await settle();
    // The destinations strip counts cities with its own pageSize=50 request.
    const last = new URL(requests.filter((r) => !r.includes('pageSize=50')).at(-1)!);
    expect(last.searchParams.get('accessibility')).toBe('step_free_entrance');
    expect(requests.every((r) => !r.includes('amenities='))).toBe(true);
  });
});

describe('MKT-105 multi accessibility pills', () => {
  it('sends several host-declared codes comma-joined and shows only declared badges', async () => {
    respond = () => ({
      items: [listing(1, 'Villa Azure', ['ground_floor', 'wheelchair_accessible'])],
      total: 1, page: 1, pageSize: 20,
    });
    renderPage();
    await settle();
    fireEvent.click(screen.getByTestId('marketplace-amenity-ground-floor'));
    await settle();
    fireEvent.click(screen.getByTestId('marketplace-amenity-wheelchair-accessible'));
    await settle();
    // The destinations strip counts cities with its own pageSize=50 request.
    const last = new URL(requests.filter((r) => !r.includes('pageSize=50')).at(-1)!);
    expect(last.searchParams.get('accessibility')).toBe('ground_floor,wheelchair_accessible');
    expect(requests.every((r) => !r.includes('amenities='))).toBe(true);
    expect(screen.getAllByTestId('marketplace-access-badge-ground_floor')).toHaveLength(1);
    expect(screen.getAllByTestId('marketplace-access-badge-wheelchair_accessible')).toHaveLength(1);
    expect(screen.queryByTestId('marketplace-stepfree-badge')).toBeNull();
  });

  it('MKT-105: Wide doorways pill sends accessibility=wide_doorways and badges declared homes', async () => {
    respond = () => ({ items: [listing(1, 'Villa Azure', ['wide_doorways'])], total: 1, page: 1, pageSize: 20 });
    renderPage();
    await settle();
    fireEvent.click(screen.getByTestId('marketplace-amenity-wide-doorways'));
    await settle();
    expect(new URL(requests.filter((r) => !r.includes('pageSize=50')).at(-1)!).searchParams.get('accessibility')).toBe('wide_doorways');
    expect(screen.getAllByTestId('marketplace-access-badge-wide_doorways')).toHaveLength(1);
    const box = screen.getByTestId('marketplace-amenity-wide-doorways') as HTMLInputElement;
    expect(box.type).toBe('checkbox');
    expect(box.checked).toBe(true);
    expect(screen.getByTestId('marketplace-accessibility-filters').closest('[data-testid="marketplace-secondary-filters"]')).not.toBeNull();
  });

  it('maps pills to codes and de-duplicates', () => {
    expect(serverAccessibilityCodesFor(['Step-free', 'Ground floor', 'Pool', 'Step-free'])).toEqual(['step_free_entrance', 'ground_floor']);
  });
});

describe('MKT-105 / MKT-108 pills are recognised as server filters', () => {
  it('matches the family and step-free pills only', () => {
    expect(isFamilyFriendlyPill('Family friendly')).toBe(true);
    expect(isFamilyFriendlyPill('family-friendly')).toBe(true);
    expect(isFamilyFriendlyPill('Pool')).toBe(false);
    expect(serverAccessibilityCodeFor('Step-free')).toBe('step_free_entrance');
    expect(serverAccessibilityCodeFor('Pool')).toBeNull();
    expect(serverAccessibilityCodeFor(null)).toBeNull();
  });
});

describe('MKT-104 pet pill is recognised as the server pet filter', () => {
  it('matches the pill label and key only', () => {
    expect(isPetFriendlyPill('Pet Friendly')).toBe(true);
    expect(isPetFriendlyPill('pet-friendly')).toBe(true);
    expect(isPetFriendlyPill('Pool')).toBe(false);
    expect(isPetFriendlyPill(null)).toBe(false);
  });
});
