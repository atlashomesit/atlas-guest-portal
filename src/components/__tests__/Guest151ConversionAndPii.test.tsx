import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Suspense } from 'react';
import CookieConsentBanner from '../CookieConsentBanner';
import {
  isPhoneLikeReviewerName,
  mergeListingAndExternalReviews,
  resolveReviewerName,
  sanitizeReviewerName,
} from '../property/reviewMerge';
import { normalizeGuestFeedback } from '../property/guestFeedback';
import { getUnitPolicy } from '../../config/policyConfig';
import { resetCookieConsent } from '../../utils/cookieConsent';
import Homepage_PropertyDetails from '../homepage_components/homepage_Propertydetails/Homepage_PropertyDetails';
import { resolveEffectiveListingAddress } from '../../utils/listingAddress';
import { settle } from '../../test/settle';

vi.mock('@/components/availability/UnitBookingWidget', () => ({
  __esModule: true,
  default: () => <div data-testid="mock-booking-widget">Booking Widget</div>,
}));
vi.mock('@/components/AvailabilityCalendar', () => ({
  __esModule: true,
  default: () => <div>Availability Calendar</div>,
}));
vi.mock('@/components/GuestAssistant', () => ({
  __esModule: true,
  default: () => <div>Guest Assistant</div>,
}));
vi.mock('@/components/homepage_components/hotelBooking_form/BookingCard.tsx', () => ({
  __esModule: true,
  default: () => <div id="booking-form">Booking Form</div>,
}));
vi.mock('@/utils/analytics', () => ({ trackEvent: vi.fn() }));
vi.mock('@/utils/pricing', () => ({
  calculateNightlyPrice: vi.fn(() => ({ finalNightlyPrice: 3000 })),
  inferUnitType: vi.fn(() => '1bhk'),
}));
vi.mock('@/content/terms', () => ({
  inlinePolicySnippets: { cancellation: 'Flexible cancellation', houseRules: 'Be kind' },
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

const mockResolveListing = vi.fn();
vi.mock('@/utils/listingResolver', () => ({
  resolveListing: (...args: unknown[]) => mockResolveListing(...args),
  resolveEffectiveListingAddress: (source: unknown) => resolveEffectiveListingAddress(source),
  normalizeListingPayload: vi.fn((raw) => raw),
}));

const mockFetchListingById = vi.fn();
vi.mock('@/api/listingClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/listingClient')>();
  return {
    ...actual,
    fetchListingById: (...args: unknown[]) => mockFetchListingById(...args),
  };
});

const mockUseTenantListings = vi.fn();
vi.mock('@/hooks/useTenantListings', () => ({
  useTenantListings: () => mockUseTenantListings(),
}));

describe('GUEST-151: Direct checkout conversion, non-occlusion, 5-photo gallery, review PII masking & checkout time', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetCookieConsent();
    window.sessionStorage.clear();
  });

  it('masks raw phone numbers (>=7 digits / +91...) in native reviews, external reviews, and guest feedback', () => {
    expect(isPhoneLikeReviewerName('+917330906450')).toBe(true);
    expect(isPhoneLikeReviewerName('98765 43210')).toBe(true);
    expect(isPhoneLikeReviewerName('Priya Sharma')).toBe(false);

    expect(sanitizeReviewerName('+917330906450')).toBe('Verified Guest');
    expect(resolveReviewerName('+917330906450', null)).toBe('Verified Guest');
    expect(resolveReviewerName('+917330906450', 'Divya Reddy')).toBe('Divya Reddy');
    expect(resolveReviewerName('Guest', '+917330906450')).toBe('Guest');

    const merged = mergeListingAndExternalReviews(
      [
        {
          id: 1,
          guestName: '+917330906450',
          rating: 5,
          body: 'Spotless flat!',
          createdAt: '2026-12-01T00:00:00Z',
        },
      ],
      [
        {
          guestName: '+917330906450',
          authorName: '+91 9876543210',
          rating: 5,
          body: 'Loved the stay!',
          source: 'Google',
          reviewDate: '2026-12-02',
        },
      ],
    );
    expect(merged).toHaveLength(2);
    for (const row of merged) {
      expect(row.guestName).toBe('Verified Guest');
      expect(row.guestName).not.toContain('7330906450');
      expect(row.authorName ?? '').not.toContain('9876543210');
    }

    const feedback = normalizeGuestFeedback([
      { guestName: '+917330906450', rating: 5, comment: 'Smooth self check-in', date: '2026-12-03' },
    ]);
    expect(feedback[0].firstName).toBe('Verified Guest');
  });

  it('docks DPDP CookieConsentBanner compactly at bottom-left on desktop with pointer-events-none wrapper so Reserve is never occluded', () => {
    render(
      <MemoryRouter>
        <CookieConsentBanner />
      </MemoryRouter>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Your privacy choice' });
    expect(dialog.className).toContain('fixed');
    expect(dialog.className).toContain('pointer-events-none');
    expect(dialog.className).toContain('md:right-auto');
    expect(dialog.className).toContain('px-2');
    expect(dialog.className).toContain('pb-2');
    expect(dialog.style.bottom).toContain('--pp-sticky-bar-offset');
    expect(dialog.style.bottom).toContain('safe-area-inset-bottom');

    const innerCard = dialog.firstElementChild as HTMLElement;
    expect(innerCard.className).toContain('pointer-events-auto');
    expect(innerCard.className).toContain('max-w-md');
    expect(screen.getByRole('button', { name: 'Accept all' }).className).toBe(
      screen.getByRole('button', { name: 'Reject non-essential' }).className,
    );
  });

  it('never collapses the 5-photo hero collage down to 1 photo when catalog apiProperties re-hydrates with only a cover image', async () => {
    const eightPhotos = Array.from({ length: 8 }, (_, i) => `https://cdn.example.com/atlas101-${i + 1}.jpg`);
    mockFetchListingById.mockResolvedValue({
      id: 1,
      name: 'Atlas 101',
      propertyName: 'Atlas Homes',
      coverPhotoUrl: eightPhotos[0],
      photoUrls: eightPhotos,
      checkInTime: '14:00',
      checkOutTime: '12:00 PM',
      maxGuests: 4,
    });

    // Render 1: initial catalog has 8 photos
    mockUseTenantListings.mockReturnValue({
      listings: [],
      properties: [
        {
          id: 1,
          listingId: 1,
          property_name: 'Atlas 101',
          propertyName: 'Atlas Homes',
          property_location: 'Hyderabad',
          property_img: eightPhotos,
          property_amenities: [],
          property_description: 'Cozy 1BHK',
          property_rating: 4.9,
          property_reviews: 20,
          property_price: 3200,
          checkInTime: '14:00',
          checkOutTime: null,
        },
      ],
      state: 'success',
      refetch: vi.fn(),
    });

    const { rerender } = render(
      <MemoryRouter initialEntries={['/homes/atlas-homes/1']}>
        <Suspense fallback={<div>Loading...</div>}>
          <Routes>
            <Route path="/homes/:propertySlug/:unitSlug" element={<Homepage_PropertyDetails />} />
          </Routes>
        </Suspense>
      </MemoryRouter>,
    );

    await settle();
    await waitFor(() => {
      const gallery = screen.getByTestId('property-photo-gallery');
      expect(gallery.querySelectorAll('img').length).toBe(5);
      expect(
        screen.queryByTestId('property-check-out-time') ?? screen.queryByTestId('property-check-out-pending'),
      ).toHaveTextContent('12:00 PM');
    });

    // Render 2: public catalog returns only 1 cover photo (the bug that previously collapsed the collage to 1!)
    mockUseTenantListings.mockReturnValue({
      listings: [],
      properties: [
        {
          id: 1,
          listingId: 1,
          property_name: 'Atlas 101',
          propertyName: 'Atlas Homes',
          property_location: 'Hyderabad',
          property_img: [eightPhotos[0]],
          property_amenities: [],
          property_description: 'Cozy 1BHK',
          property_rating: 4.9,
          property_reviews: 20,
          property_price: 3200,
          checkInTime: '14:00',
          checkOutTime: null,
        },
      ],
      state: 'success',
      refetch: vi.fn(),
    });

    rerender(
      <MemoryRouter initialEntries={['/homes/atlas-homes/1']}>
        <Suspense fallback={<div>Loading...</div>}>
          <Routes>
            <Route path="/homes/:propertySlug/:unitSlug" element={<Homepage_PropertyDetails />} />
          </Routes>
        </Suspense>
      </MemoryRouter>,
    );

    await settle();
    const galleryAfter = screen.getByTestId('property-photo-gallery');
    expect(galleryAfter.querySelectorAll('img').length).toBe(5);
    expect(screen.getByText('View all 8 photos')).toBeInTheDocument();
    // Canonical checkout time is 12:00 PM (never spurious 09:00)
    const checkOutNode =
      screen.queryByTestId('property-check-out-time') ?? screen.getByTestId('property-check-out-pending');
    expect(checkOutNode.textContent).toBe('12:00 PM');
    expect(checkOutNode.textContent).not.toContain('09:00');
    expect(getUnitPolicy('101').checkOut).toBe('12:00 PM');
  });
});
