import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Suspense } from 'react';
import HeritagePropertyDetails from './PropertyDetails';
import ClassicPropertyDetails from '@/components/homepage_components/homepage_Propertydetails/Homepage_PropertyDetails';
import { settle } from '@/test/settle';
import { _resetTenantContextForTests } from '@/tenant/tenantContext';

vi.mock('@/components/availability/UnitBookingWidget', () => ({
  __esModule: true,
  default: () => <div>Booking Widget</div>,
}));

vi.mock('@/components/AvailabilityCalendar', () => ({
  __esModule: true,
  default: () => <div>Availability Calendar</div>,
}));

vi.mock('@/components/GuestAssistant', () => ({
  __esModule: true,
  default: () => <div>Guest Assistant</div>,
}));

vi.mock('@/utils/analytics', () => ({
  trackEvent: vi.fn(),
}));

vi.mock('@/utils/pricing', () => ({
  calculateNightlyPrice: vi.fn(() => ({ finalNightlyPrice: 12000 })),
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
  Fancybox: {
    bind: vi.fn(),
    destroy: vi.fn(),
    show: vi.fn(),
  },
}));

const mockResolveListing = vi.fn();
vi.mock('@/utils/listingResolver', () => ({
  resolveListing: (...args: unknown[]) => mockResolveListing(...args),
  resolveListingFromRoute: (...args: unknown[]) => mockResolveListing(...args),
}));

const mockUseTenantListings = vi.fn();
vi.mock('@/hooks/useTenantListings', () => ({
  useTenantListings: () => mockUseTenantListings(),
}));

const TAGGED_PHOTOS = [
  {
    url: 'https://cdn.example.com/pool-deck.jpg',
    altText: 'Pool deck',
    roomTag: 'Pool Deck',
    roomBedSummary: null,
    sortOrder: 2,
  },
  {
    url: 'https://cdn.example.com/master-bed.jpg',
    altText: 'Master bedroom',
    roomTag: 'Master Bedroom',
    roomBedSummary: '1 King Bed',
    sortOrder: 1,
  },
];

describe('CLU-135: PhotoTourSection on Heritage & Classic PropertyDetails', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _resetTenantContextForTests();
    mockResolveListing.mockResolvedValue({ id: 701, propertyId: 701 });
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/reviews')) {
          return Promise.resolve(
            new Response(JSON.stringify({ averageRating: 0, totalCount: 0, reviews: [] }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
          );
        }
        return Promise.resolve(
          new Response(JSON.stringify({ externalReviews: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('Heritage PropertyDetails preserves photos from useTenantListings and renders PhotoTourSection even with 0 reviews', async () => {
    mockUseTenantListings.mockReturnValue({
      listings: [],
      properties: [
        {
          id: 701,
          listingId: 701,
          propertyName: 'Goa Palms Estate',
          property_name: 'Whole Villa',
          property_location: 'Goa',
          property_img: [
            'https://cdn.example.com/master-bed.jpg',
            'https://cdn.example.com/pool-deck.jpg',
          ],
          photos: TAGGED_PHOTOS,
          property_amenities: [],
          property_description: 'Private villa',
          property_rating: 0,
          property_reviews: 0,
          property_price: 15000,
        },
      ],
      state: 'success',
      refetch: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={['/property/701']}>
        <Suspense fallback={<div>Loading</div>}>
          <Routes>
            <Route path="/property/:id" element={<HeritagePropertyDetails />} />
          </Routes>
        </Suspense>
      </MemoryRouter>,
    );

    await settle();

    expect(screen.getByTestId('photo-tour-section')).toBeInTheDocument();
    expect(screen.getByText('Explore photo tour')).toBeInTheDocument();
    expect(screen.getByTestId('photo-tour-pill-0')).toHaveTextContent('Master Bedroom (1)');
    expect(screen.getByTestId('photo-tour-pill-1')).toHaveTextContent('Pool Deck (1)');
  });

  it('Classic Homepage_PropertyDetails preserves photos and renders PhotoTourSection even when listing has 0 reviews', async () => {
    mockUseTenantListings.mockReturnValue({
      listings: [],
      properties: [
        {
          id: 701,
          listingId: 701,
          propertyName: 'Goa Palms Estate',
          property_name: 'Whole Villa',
          property_location: 'Goa',
          property_img: [
            'https://cdn.example.com/master-bed.jpg',
            'https://cdn.example.com/pool-deck.jpg',
          ],
          photos: TAGGED_PHOTOS,
          property_amenities: [],
          property_description: 'Private villa',
          property_rating: 0,
          property_reviews: 0,
          property_price: 15000,
        },
      ],
      state: 'success',
      refetch: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={['/property/701']}>
        <Suspense fallback={<div>Loading</div>}>
          <Routes>
            <Route path="/property/:id" element={<ClassicPropertyDetails />} />
          </Routes>
        </Suspense>
      </MemoryRouter>,
    );

    await settle();

    expect(screen.getByTestId('photo-tour-section')).toBeInTheDocument();
    expect(screen.getByTestId('photo-tour-pill-0')).toHaveTextContent('Master Bedroom (1)');
    expect(screen.getByTestId('photo-tour-pill-1')).toHaveTextContent('Pool Deck (1)');
  });

  it('Heritage PropertyDetails omits PhotoTourSection cleanly when photos carry no roomTag', async () => {
    mockUseTenantListings.mockReturnValue({
      listings: [],
      properties: [
        {
          id: 702,
          listingId: 702,
          propertyName: 'Plain Cottage',
          property_name: 'Plain Cottage',
          property_location: 'Coorg',
          property_img: ['https://cdn.example.com/plain.jpg'],
          photos: [{ url: 'https://cdn.example.com/plain.jpg', roomTag: null, sortOrder: 1 }],
          property_amenities: [],
          property_description: 'Quiet cottage',
          property_rating: 0,
          property_reviews: 0,
          property_price: 5000,
        },
      ],
      state: 'success',
      refetch: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={['/property/702']}>
        <Suspense fallback={<div>Loading</div>}>
          <Routes>
            <Route path="/property/:id" element={<HeritagePropertyDetails />} />
          </Routes>
        </Suspense>
      </MemoryRouter>,
    );

    await settle();

    expect(screen.queryByTestId('photo-tour-section')).not.toBeInTheDocument();
  });
});
