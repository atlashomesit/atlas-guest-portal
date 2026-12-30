/**
 * TASK-10300106 (P0): Render regression test verifying Homepage_PropertyDetails
 * renders ZERO "Razorpay" and ZERO "cards, netbanking" copy for a UPI_QR-only ONLINE host,
 * while showing honest direct UPI QR copy.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Suspense } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Homepage_PropertyDetails from './Homepage_PropertyDetails';
import { settle } from '../../../test/settle';
import { _clearListingTenantCacheForTests, _setTenantContextForTests } from '@/tenant/tenantContext';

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
  calculateNightlyPrice: vi.fn(() => ({ finalNightlyPrice: 25000 })),
  inferUnitType: vi.fn(() => 'villa'),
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
  id: 501,
  listingId: 501,
  propertyName: 'Destiny Villa',
  property_name: 'Destiny Villa',
  property_location: 'Lonavala, Maharashtra',
  property_img: ['https://cdn.example.com/destiny1.jpg'],
  property_amenities: [],
  property_description: 'Private pool villa in Lonavala',
  property_price: 25000,
  property_rating: 4.9,
  property_reviews: 8,
  checkInTime: '14:00',
  checkOutTime: '11:00',
  status: 'Published',
};

describe('TASK-10300106: Homepage_PropertyDetails trust band on UPI_QR-only host', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _clearListingTenantCacheForTests();
    mockUseTenantListings.mockReturnValue({ listings: [], properties: [LIST_ROW], state: 'success', refetch: vi.fn() });
    mockResolveListing.mockResolvedValue({
      id: 501,
      propertyId: 88,
      name: 'Destiny Villa',
      propertyName: 'Destiny Villa',
    });
    mockFetchListingById.mockResolvedValue({
      id: 501,
      propertyName: 'Destiny Villa',
      shortDescription: 'Private pool villa',
      longDescription: 'Private pool villa in Lonavala',
    });
  });

  afterEach(() => {
    cleanup();
    _setTenantContextForTests(null);
  });

  it('UPI_QR ONLINE tenant renders direct UPI QR copy with ZERO Razorpay and ZERO cards/netbanking mention', async () => {
    _setTenantContextForTests({
      slug: 'destinyleisure',
      name: 'Destiny Leisure',
      brandName: 'Destiny Leisure',
      bookingMode: 'ONLINE',
      paymentProvider: 'UPI_QR',
    });

    const { container } = render(
      <MemoryRouter initialEntries={['/homes/destiny-villa/501']}>
        <Suspense fallback={<div>Loading...</div>}>
          <Routes>
            <Route path="/homes/:propertySlug/:unitSlug" element={<Homepage_PropertyDetails />} />
          </Routes>
        </Suspense>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    const trustBand = screen.getByTestId('property-trust-band');
    expect(trustBand).toBeInTheDocument();
    expect(trustBand.textContent).toMatch(/UPI QR/i);
    expect(trustBand.textContent).toMatch(/Zero payment gateway fee/i);
    expect(container.textContent).not.toMatch(/razorpay/i);
    expect(container.textContent).not.toMatch(/cards,\s*netbanking/i);
  });
});
