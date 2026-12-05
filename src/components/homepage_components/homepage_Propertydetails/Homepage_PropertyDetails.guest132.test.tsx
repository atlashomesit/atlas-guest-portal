import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Suspense } from 'react';
import Homepage_PropertyDetails from './Homepage_PropertyDetails';
import HeritagePropertyDetails from '@/themes/heritage/PropertyDetails';
import { settle } from '../../../test/settle';
import {
  _clearListingTenantCacheForTests,
  _setTenantContextForTests,
} from '@/tenant/tenantContext';
import { _resetTenantResolutionForTests } from '@/tenant/tenantResolver';

vi.mock('@/components/availability/UnitBookingWidget', () => ({
  __esModule: true,
  default: () => <div data-testid="mock-booking-widget">UnitBookingWidget</div>,
}));
vi.mock('@/components/AvailabilityCalendar', () => ({
  __esModule: true,
  default: () => <div>Availability Calendar</div>,
}));
vi.mock('@/components/GuestAssistant', () => ({
  __esModule: true,
  default: () => <div>Guest Assistant</div>,
}));
vi.mock('@/utils/analytics', () => ({ trackEvent: vi.fn() }));
vi.mock('@/utils/pricing', () => ({
  calculateNightlyPrice: vi.fn(() => ({ finalNightlyPrice: 2500 })),
  inferUnitType: vi.fn(() => 'studio'),
}));
vi.mock('@/contexts/BookingContext', () => ({
  useBooking: () => ({
    booking: { propertyId: null, checkIn: null, checkOut: null, guests: 2 },
    setProperty: vi.fn(),
    setPendingScrollTarget: vi.fn(),
    updateBooking: vi.fn(),
    setDates: vi.fn(),
    setGuests: vi.fn(),
    pendingScrollTarget: null,
  }),
  BookingProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@fancyapps/ui', () => ({
  Fancybox: { bind: vi.fn(), destroy: vi.fn(), show: vi.fn() },
}));

const mockFetchListingById = vi.fn();
vi.mock('@/api/listingClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/listingClient')>();
  return {
    ...actual,
    fetchListingById: (...args: unknown[]) => mockFetchListingById(...args),
    fetchPublicListings: vi.fn().mockResolvedValue([]),
    fetchAllActiveListings: vi.fn().mockResolvedValue([]),
  };
});

const mockResolveListing = vi.fn();
vi.mock('@/utils/listingResolver', () => ({
  resolveListing: (...args: unknown[]) => mockResolveListing(...args),
}));

const mockUseTenantListings = vi.fn();
vi.mock('@/hooks/useTenantListings', () => ({
  useTenantListings: () => mockUseTenantListings(),
}));

const LIST_ROW = {
  id: 1712,
  listingId: 1712,
  propertyName: 'QA Fixture Deluxe Room',
  property_name: 'QA Fixture Deluxe Room',
  property_location: 'Hyderabad',
  property_img: ['https://cdn.example.com/room1.jpg'],
  property_amenities: [],
  property_description: 'Bright deluxe room.',
  property_price: 2500,
  property_rating: 0,
  property_reviews: 0,
  checkInTime: '14:00',
  checkOutTime: '11:00',
  status: 'Published',
};

const renderClassic = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Suspense fallback={<div>Loading...</div>}>
        <Routes>
          <Route path="/homes/:propertySlug/:unitSlug" element={<Homepage_PropertyDetails />} />
        </Routes>
      </Suspense>
    </MemoryRouter>,
  );

const renderHeritage = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Suspense fallback={<div>Loading...</div>}>
        <Routes>
          <Route path="/homes/:propertySlug/:unitSlug" element={<HeritagePropertyDetails />} />
        </Routes>
      </Suspense>
    </MemoryRouter>,
  );

describe('GUEST-132: tenant storefront listing page avoids /marketplace/properties 404s and empty Guest reviews box', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _clearListingTenantCacheForTests();
    _resetTenantResolutionForTests();
    _setTenantContextForTests({
      slug: 'atlas',
      name: 'Atlas Homes',
      brandName: 'Atlas Homes',
      isMarketplaceRoot: true,
      bookingMode: 'ONLINE',
      paymentProvider: 'RAZORPAY',
    });

    mockUseTenantListings.mockReturnValue({
      listings: [],
      properties: [LIST_ROW],
      state: 'success',
      refetch: vi.fn(),
    });
    mockResolveListing.mockResolvedValue({
      id: 1712,
      propertyId: 99,
      name: 'QA Fixture Deluxe Room',
      propertyName: 'QA Fixture Deluxe Room',
    });
    mockFetchListingById.mockResolvedValue({
      id: 1712,
      propertyName: 'QA Fixture Deluxe Room',
      shortDescription: 'Bright deluxe room.',
      longDescription: 'Bright deluxe room.',
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    _resetTenantResolutionForTests();
  });

  it('classic: does not call /marketplace/properties/{id} on single-tenant storefront even when tenant context has isMarketplaceRoot=true or ?tenant= param', async () => {
    const fetchMock = vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/listings/1712/reviews')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ averageRating: 0, totalCount: 0, reviews: [] }),
        });
      }
      if (url.includes('/api/public/listings/1712')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ externalReviews: [] }),
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderClassic('/homes/qa-fixture-deluxe-room/1712?tenant=qa-fixture-hotel');
    await settle();

    const marketplaceCalls = fetchMock.mock.calls
      .map((call) => String(call[0]))
      .filter((u) => u.includes('/marketplace/properties/'));
    expect(marketplaceCalls).toEqual([]);
  });

  it('classic: DOES call /marketplace/properties/{id} when in marketplace mode (?brand=atlastays)', async () => {
    const fetchMock = vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/marketplace/properties/1712')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ listingId: 1712, hostIdentityVerified: true }),
        });
      }
      if (url.includes('/api/listings/1712/reviews')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ averageRating: 0, totalCount: 0, reviews: [] }),
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderClassic('/homes/qa-fixture-deluxe-room/1712?brand=atlastays');
    await settle();

    const marketplaceCalls = fetchMock.mock.calls
      .map((call) => String(call[0]))
      .filter((u) => u.includes('/marketplace/properties/1712'));
    expect(marketplaceCalls.length).toBeGreaterThan(0);
  });

  it('classic: never renders an empty beige Guest reviews placeholder while loading or when only <4★ reviews exist', async () => {
    let resolveReviews: ((value: unknown) => void) | null = null;
    const pendingReviews = new Promise((res) => {
      resolveReviews = res;
    });

    const fetchMock = vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/listings/1712/reviews')) {
        return pendingReviews;
      }
      if (url.includes('/api/public/listings/1712')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ externalReviews: [] }),
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = renderClassic('/homes/qa-fixture-deluxe-room/1712');
    await settle();

    // While loading: no empty beige Guest reviews section/box
    expect(container.querySelector('section[aria-label="Guest reviews"]')).toBeNull();
    expect(screen.queryByTestId('reviews-section')).toBeNull();

    // Resolve with only a 3-star review (suppressed under >=4★ rule) -> still collapsed, zero empty box
    resolveReviews?.({
      ok: true,
      status: 200,
      json: async () => ({
        averageRating: 3,
        totalCount: 1,
        reviews: [{ id: 1, guestName: 'Test', rating: 3, body: 'Sub-four review', createdAt: '2026-12-01T00:00:00Z' }],
      }),
    });
    await settle();

    expect(container.querySelector('section[aria-label="Guest reviews"]')).toBeNull();
    expect(screen.queryByTestId('reviews-section')).toBeNull();
  });

  it('heritage: does not call /marketplace/properties/{id} on single-tenant storefront and renders no empty Guest reviews box', async () => {
    let resolveReviews: ((value: unknown) => void) | null = null;
    const pendingReviews = new Promise((res) => {
      resolveReviews = res;
    });

    const fetchMock = vi.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/listings/1712/reviews')) {
        return pendingReviews;
      }
      if (url.includes('/api/public/listings/1712')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ externalReviews: [] }),
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = renderHeritage('/homes/qa-fixture-deluxe-room/1712');
    await settle();

    const marketplaceCalls = fetchMock.mock.calls
      .map((call) => String(call[0]))
      .filter((u) => u.includes('/marketplace/properties/'));
    expect(marketplaceCalls).toEqual([]);
    expect(container.querySelector('section[aria-label="Guest reviews"]')).toBeNull();

    resolveReviews?.({
      ok: true,
      status: 200,
      json: async () => ({ averageRating: 0, totalCount: 0, reviews: [] }),
    });
    await settle();
    expect(container.querySelector('section[aria-label="Guest reviews"]')).toBeNull();
  });
});
