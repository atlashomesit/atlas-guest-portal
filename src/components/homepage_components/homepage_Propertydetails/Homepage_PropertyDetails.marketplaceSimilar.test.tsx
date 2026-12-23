/**
 * MKT-113: a marketplace listing page with no host on the link shows other homes in the same city from ANY host,
 * leaves the current home out, and links each card to its own host's tenant.
 * GUEST-202: a link a host shared shows only that host's homes; browsing inside atlastays.com keeps every host's.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Homepage_PropertyDetails from './Homepage_PropertyDetails';
import { settle } from '../../../test/settle';
import { _setListingTenantContextForTests, _clearListingTenantCacheForTests } from '@/tenant/tenantContext';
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
  calculateNightlyPrice: vi.fn(() => ({ finalNightlyPrice: 1000 })),
  inferUnitType: vi.fn(() => 'test-unit'),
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
const mockFetchSimilarListings = vi.fn();
vi.mock('@/api/listingClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/listingClient')>();
  return {
    ...actual,
    fetchListingById: (...args: unknown[]) => mockFetchListingById(...args),
    fetchSimilarListings: (...args: unknown[]) => mockFetchSimilarListings(...args),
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
  id: 450,
  listingId: 450,
  propertyName: 'Comfort Cove',
  property_name: 'Comfort Cove',
  city: 'Guwahati',
  property_location: 'Guwahati, Assam',
  property_img: ['https://cdn.example.com/cove1.jpg'],
  property_amenities: [],
  property_description: 'Cozy stay in Guwahati',
  property_price: 4000,
  checkInTime: '14:00',
  checkOutTime: '11:00',
  status: 'Published',
};

const listState = (properties: unknown[]) => ({ listings: [], properties, state: 'success', refetch: vi.fn() });

const renderPage = (initialUrl: string) => (
  <MemoryRouter initialEntries={[initialUrl]}>
    <Routes>
      <Route path="/homes/:propertySlug/:unitSlug" element={<Homepage_PropertyDetails />} />
    </Routes>
  </MemoryRouter>
);

const OTHER_HOST_HOME = {
  id: 460,
  tenantSlug: 'hill-host',
  title: 'Hill Villa',
  displayName: null,
  city: 'Guwahati',
  pricePerNight: 3200,
  maxGuests: 4,
  coverImageUrl: 'https://cdn.example.com/hill.jpg',
};

describe('Homepage_PropertyDetails - MKT-113: similar homes on the marketplace', () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    _clearListingTenantCacheForTests();
    mockUseTenantListings.mockReturnValue(listState([LIST_ROW]));
    mockResolveListing.mockReturnValue(LIST_ROW);
    mockFetchListingById.mockResolvedValue(LIST_ROW);
    mockFetchSimilarListings.mockResolvedValue([]);
    fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/marketplace/listings')) {
        return { ok: true, json: async () => ({ items: [{ ...OTHER_HOST_HOME }, { ...OTHER_HOST_HOME, id: 450, tenantSlug: 'atlas', title: 'Comfort Cove' }] }) } as Response;
      }
      return { ok: true, json: async () => [] } as unknown as Response;
    }) as never);
  });

  afterEach(() => {
    cleanup();
    _clearListingTenantCacheForTests();
    _resetTenantResolutionForTests();
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/');
  });

  it('shows another host\'s home from the same city and leaves out the current home', async () => {
    _setListingTenantContextForTests('atlas', {
      slug: 'atlas',
      name: 'Atlas Homes',
      brandName: 'Atlas Homes',
      bookingMode: 'ONLINE',
      paymentProvider: 'RAZORPAY',
      whatsappBookingPhone: '9502244053',
    });

    render(renderPage('/homes/comfort-cove/450?brand=atlastays'));
    await settle();
    await settle();

    const marketplaceCalls = fetchSpy.mock.calls.map((c) => String(c[0])).filter((u) => u.includes('/marketplace/listings'));
    expect(marketplaceCalls.some((u) => u.includes('city=Guwahati') && u.includes('pageSize=24'))).toBe(true);
    expect(mockFetchSimilarListings).not.toHaveBeenCalled();

    const cards = screen.getAllByTestId('similar-stay-card');
    expect(cards).toHaveLength(1);
    expect(cards[0].getAttribute('href')).toContain('/460');
    expect(cards[0].getAttribute('href')).toContain('tenant=hill-host');
    expect(cards[0].getAttribute('href')).not.toContain('/450');
  });

  it('GUEST-202: a guest who started browsing on atlastays.com still sees other hosts, even with ?tenant= on the card link', async () => {
    window.history.replaceState(null, '', '/search?brand=atlastays');
    _setListingTenantContextForTests('atlas', { slug: 'atlas', name: 'Atlas Homes', bookingMode: 'ONLINE' });

    render(renderPage('/homes/comfort-cove/450?tenant=atlas&brand=atlastays'));
    await settle();
    await settle();

    expect(mockFetchSimilarListings).not.toHaveBeenCalled();
    expect(screen.getByTestId('similar-stay-card').getAttribute('href')).toContain('tenant=hill-host');
  });

  it('GUEST-202: on atlastays.com a link a host shared shows no other host\'s home', async () => {
    window.history.replaceState(null, '', '/homes/comfort-cove/450?tenant=atlas&brand=atlastays');
    mockFetchSimilarListings.mockResolvedValue([{ id: 451, name: 'Comfort Cove Two', city: 'Guwahati', maxGuests: 2 }]);
    _setListingTenantContextForTests('atlas', { slug: 'atlas', name: 'Atlas Homes', bookingMode: 'ONLINE' });

    render(renderPage('/homes/comfort-cove/450?tenant=atlas&brand=atlastays'));
    await settle();
    await settle();

    expect(fetchSpy.mock.calls.map((c) => String(c[0])).filter((u) => u.includes('pageSize=24'))).toHaveLength(0);
    const cards = screen.getAllByTestId('similar-stay-card');
    expect(cards).toHaveLength(1);
    expect(cards[0].getAttribute('href')).toContain('/451');
    expect(cards[0].getAttribute('href')).toContain('tenant=atlas');
  });

  it('a host own website never calls /marketplace/listings and uses the host similar list', async () => {
    _setListingTenantContextForTests('atlas', {
      slug: 'atlas',
      name: 'Atlas Homes',
      brandName: 'Atlas Homes',
      bookingMode: 'ONLINE',
      paymentProvider: 'RAZORPAY',
      whatsappBookingPhone: '9502244053',
    });

    render(renderPage('/homes/comfort-cove/450?tenant=atlas'));
    await settle();
    await settle();

    const marketplaceCalls = fetchSpy.mock.calls.map((c) => String(c[0])).filter((u) => u.includes('/marketplace/listings'));
    expect(marketplaceCalls).toHaveLength(0);
    expect(mockFetchSimilarListings).toHaveBeenCalled();
  });
});
