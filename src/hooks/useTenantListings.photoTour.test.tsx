import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchPublicListings,
  invalidatePublicListingsCache,
  type PublicListing,
} from '@/api/listingClient';
import { mapDtoToProperty } from '@/hooks/useTenantListings';
import PhotoTourSection, { buildPhotoTourSpaces } from '@/components/property/PhotoTourSection';

vi.mock('@/api/client', () => ({
  buildApiUrl: (path: string) => `https://api.test${path}`,
  getApiHeaders: () => ({ 'X-Tenant-Slug': 'villa-showcase' }),
}));

describe('CLU-135: preserve roomTag photo metadata through listingClient -> useTenantListings -> PhotoTourSection', () => {
  beforeEach(() => {
    invalidatePublicListingsCache();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    invalidatePublicListingsCache();
  });

  it('normalizePublicListing / fetchPublicListings preserves photos[].roomTag, roomBedSummary, altText, sortOrder and filters blank/invalid URLs', async () => {
    const apiPayload = [
      {
        id: 401,
        propertyId: 10,
        propertyName: 'Goa Palms Estate',
        name: 'Whole 4BHK Villa',
        maxGuests: 8,
        baseNightlyRate: 18000,
        coverPhotoUrl: 'https://cdn.example.com/pool.jpg',
        photoUrls: [
          'https://cdn.example.com/pool.jpg',
          'https://cdn.example.com/master.jpg',
          'https://cdn.example.com/kitchen.jpg',
        ],
        photos: [
          {
            url: 'https://cdn.example.com/kitchen.jpg',
            altText: 'Chef kitchen',
            roomTag: 'Kitchen',
            roomBedSummary: null,
            sortOrder: 3,
          },
          {
            url: 'https://cdn.example.com/master.jpg',
            altText: 'Master suite view',
            roomTag: 'Master Bedroom',
            roomBedSummary: '1 King Bed',
            sortOrder: 1,
          },
          {
            url: 'https://cdn.example.com/pool.jpg',
            altText: 'Infinity pool',
            roomTag: 'Pool Deck',
            roomBedSummary: null,
            sortOrder: 2,
          },
          {
            url: 'https://cdn.example.com/untagged.jpg',
            altText: 'Exterior',
            roomTag: null,
            roomBedSummary: null,
            sortOrder: 4,
          },
          // Invalid/blank URL entries must be dropped safely
          { url: '   ', roomTag: 'Ghost Room', sortOrder: 5 },
          { url: 'javascript:alert(1)', roomTag: 'Bad Scheme', sortOrder: 6 },
        ],
      },
    ];

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify(apiPayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    const listings = await fetchPublicListings(undefined, { bypassCache: true });
    expect(listings).toHaveLength(1);

    const dto = listings[0];
    // Keep photoUrls intact for hero carousels
    expect(dto.photoUrls).toEqual([
      'https://cdn.example.com/pool.jpg',
      'https://cdn.example.com/master.jpg',
      'https://cdn.example.com/kitchen.jpg',
    ]);

    // Preserve structured photos with roomTag metadata and filter invalid URLs
    expect(dto.photos).toHaveLength(4);
    expect(dto.photos).toEqual([
      {
        url: 'https://cdn.example.com/kitchen.jpg',
        altText: 'Chef kitchen',
        roomTag: 'Kitchen',
        roomBedSummary: null,
        sortOrder: 3,
      },
      {
        url: 'https://cdn.example.com/master.jpg',
        altText: 'Master suite view',
        roomTag: 'Master Bedroom',
        roomBedSummary: '1 King Bed',
        sortOrder: 1,
      },
      {
        url: 'https://cdn.example.com/pool.jpg',
        altText: 'Infinity pool',
        roomTag: 'Pool Deck',
        roomBedSummary: null,
        sortOrder: 2,
      },
      {
        url: 'https://cdn.example.com/untagged.jpg',
        altText: 'Exterior',
        roomTag: null,
        roomBedSummary: null,
        sortOrder: 4,
      },
    ]);

    // End-to-end: DTO -> mapDtoToProperty -> buildPhotoTourSpaces -> PhotoTourSection
    const property = mapDtoToProperty(dto);
    expect(property.property_img).toEqual(dto.photoUrls);
    expect(property.photos).toEqual(dto.photos);

    const spaces = buildPhotoTourSpaces(null, property.photos);
    expect(spaces.map((s) => s.spaceLabel)).toEqual([
      'Master Bedroom',
      'Pool Deck',
      'Kitchen',
    ]);

    render(<PhotoTourSection photoTour={spaces} />);
    expect(screen.getByTestId('photo-tour-section')).toBeInTheDocument();
    expect(screen.getByText('Explore photo tour')).toBeInTheDocument();
    expect(screen.getByTestId('photo-tour-pill-0')).toHaveTextContent('Master Bedroom (1)');
    expect(screen.getByTestId('photo-tour-pill-1')).toHaveTextContent('Pool Deck (1)');
    expect(screen.getByTestId('photo-tour-pill-2')).toHaveTextContent('Kitchen (1)');
  });

  it('never invents fake room tags when photos have null/empty roomTag so PhotoTourSection renders cleanly as null', () => {
    const dto: PublicListing = {
      id: 402,
      name: 'Studio Loft',
      maxGuests: 2,
      photoUrls: ['https://cdn.example.com/a.jpg'],
      photos: [
        { url: 'https://cdn.example.com/a.jpg', altText: 'Living', roomTag: null, roomBedSummary: null, sortOrder: 1 },
        { url: 'https://cdn.example.com/b.jpg', altText: 'Balcony', roomTag: '   ', roomBedSummary: null, sortOrder: 2 },
      ],
    };

    const property = mapDtoToProperty(dto);
    expect(property.photos).toHaveLength(2);
    const spaces = buildPhotoTourSpaces(null, property.photos);
    expect(spaces).toEqual([]);

    render(<PhotoTourSection photoTour={spaces} />);
    expect(screen.queryByTestId('photo-tour-section')).not.toBeInTheDocument();
  });
});
