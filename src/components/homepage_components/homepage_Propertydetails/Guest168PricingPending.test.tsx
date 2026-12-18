/**
 * GUEST-168 (P1): Listing page on a phone must never show a provisional/made-up total
 * (e.g. "₹1 total") while `pricingPending` is true. Both the classic mobile stay summary
 * ("Your stay & price breakdown") and the sticky bar across classic + heritage themes must
 * render "Calculating…", never a number, until the real quote resolves.
 */
import React, { Suspense } from 'react';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BookingStickySummary } from '@/components/availability/UnitBookingWidget';
import Homepage_PropertyDetails from './Homepage_PropertyDetails';
import HeritagePropertyDetails from '@/themes/heritage/PropertyDetails';
import { PropertyMobileStickyBar } from '@/components/property/PropertyMobileStickyBar';
import { settle } from '@/test/settle';
import {
  _clearListingTenantCacheForTests,
  _setTenantContextForTests,
} from '@/tenant/tenantContext';
import { _resetTenantResolutionForTests } from '@/tenant/tenantResolver';

let capturedStickyCb: ((summary: BookingStickySummary) => void) | null = null;

vi.mock('@/components/availability/UnitBookingWidget', () => ({
  __esModule: true,
  default: ({ onStickySummaryChange }: { onStickySummaryChange?: (s: BookingStickySummary) => void }) => {
    capturedStickyCb = onStickySummaryChange ?? null;
    return <div data-testid="mock-booking-widget">UnitBookingWidget</div>;
  },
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
  calculateNightlyPrice: vi.fn(() => ({ finalNightlyPrice: 3500 })),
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
  id: 4,
  listingId: 4,
  propertyName: 'Atlas 202',
  property_name: 'Atlas 202',
  property_location: 'Hyderabad',
  property_img: ['https://cdn.example.com/room1.jpg'],
  property_amenities: [],
  property_description: 'Bright 2BHK suite.',
  property_price: 3500,
  property_rating: 4.9,
  property_reviews: 12,
  checkInTime: '14:00',
  checkOutTime: '11:00',
  status: 'Published',
};

describe('GUEST-168: listing page on phone shows "Calculating…" and never a provisional total while pricingPending=true', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedStickyCb = null;
    _clearListingTenantCacheForTests();
    _resetTenantResolutionForTests();
    _setTenantContextForTests({
      slug: 'atlas',
      name: 'Atlas Homes',
      brandName: 'Atlas Homes',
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
      id: 4,
      propertyId: 1,
      name: 'Atlas 202',
      propertyName: 'Atlas 202',
    });
    mockFetchListingById.mockResolvedValue({
      id: 4,
      propertyName: 'Atlas 202',
      shortDescription: 'Bright 2BHK suite.',
      longDescription: 'Bright 2BHK suite.',
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => '[]',
        json: async () => ({ averageRating: 4.9, totalCount: 12, reviews: [] }),
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    _resetTenantResolutionForTests();
  });

  it('classic theme: mobile stay summary and sticky bar show "Calculating…" instead of provisional ₹1 while pricingPending is true, then show real ₹7,121 once settled', async () => {
    render(
      <MemoryRouter initialEntries={['/homes/atlas202/4?checkIn=2027-02-10&checkOut=2027-02-12&guests=2']}>
        <Suspense fallback={<div>Loading...</div>}>
          <Routes>
            <Route path="/homes/:propertySlug/:unitSlug" element={<Homepage_PropertyDetails />} />
          </Routes>
        </Suspense>
      </MemoryRouter>,
    );
    await settle();
    expect(capturedStickyCb).toBeTruthy();

    // Even if a stale/provisional totalAmount: 1 arrives alongside pricingPending: true, never render ₹1.
    act(() => {
      capturedStickyCb?.({
        hasCompleteDates: true,
        canReviewBooking: false,
        totalAmount: 1,
        pricingPending: true,
        freeCancelUntil: null,
        stayLabel: '10–12 Feb · 2 guests',
      });
    });

    const summaryCard = screen.getByTestId('mobile-top-stay-price-summary');
    expect(screen.getByTestId('mobile-top-stay-calculating')).toHaveTextContent('Calculating…');
    expect(screen.getByTestId('mobile-top-stay-detail-calculating')).toHaveTextContent('Calculating…');
    expect(screen.queryByTestId('mobile-top-stay-total')).toBeNull();
    expect(summaryCard.textContent).not.toContain('₹1');

    expect(screen.getByTestId('mobile-sticky-calculating')).toHaveTextContent('Calculating…');
    expect(screen.queryByTestId('mobile-sticky-total')).toBeNull();

    // Once real server quote arrives, show ₹7,121.
    act(() => {
      capturedStickyCb?.({
        hasCompleteDates: true,
        canReviewBooking: true,
        totalAmount: 7121,
        pricingPending: false,
        freeCancelUntil: null,
        stayLabel: '10–12 Feb · 2 guests',
      });
    });

    expect(screen.getByTestId('mobile-top-stay-total')).toHaveTextContent('₹7,121');
    expect(screen.getByTestId('mobile-sticky-total')).toHaveTextContent('₹7,121');
  });

  it('heritage theme: sticky bar shows "Calculating…" and never a provisional ₹1 or nightly rate while pricingPending is true', async () => {
    render(
      <MemoryRouter initialEntries={['/homes/atlas202/4?checkIn=2027-02-10&checkOut=2027-02-12&guests=2']}>
        <Suspense fallback={<div>Loading...</div>}>
          <Routes>
            <Route path="/homes/:propertySlug/:unitSlug" element={<HeritagePropertyDetails />} />
          </Routes>
        </Suspense>
      </MemoryRouter>,
    );
    await settle();
    expect(capturedStickyCb).toBeTruthy();

    act(() => {
      capturedStickyCb?.({
        hasCompleteDates: true,
        canReviewBooking: false,
        totalAmount: 1,
        pricingPending: true,
        freeCancelUntil: null,
        stayLabel: '10–12 Feb · 2 guests',
      });
    });

    const bar = screen.getByTestId('mobile-reserve-bar');
    expect(screen.getByTestId('mobile-sticky-calculating')).toHaveTextContent('Calculating…');
    expect(screen.queryByTestId('mobile-sticky-total')).toBeNull();
    expect(bar.textContent).not.toContain('₹1');

    act(() => {
      capturedStickyCb?.({
        hasCompleteDates: true,
        canReviewBooking: true,
        totalAmount: 7121,
        pricingPending: false,
        freeCancelUntil: null,
        stayLabel: '10–12 Feb · 2 guests',
      });
    });

    expect(screen.getByTestId('mobile-sticky-total')).toHaveTextContent('₹7,121');
  });

  it('PropertyMobileStickyBar shows "Calculating…" even when UnitBookingWidget emits totalAmount: null with pricingPending: true', () => {
    render(
      <PropertyMobileStickyBar
        bookable
        nightlyFallback={3500}
        nightlyIsSynthetic={false}
        summary={{
          hasCompleteDates: true,
          canReviewBooking: false,
          totalAmount: null,
          pricingPending: true,
          freeCancelUntil: null,
        }}
        onReserveClick={() => {}}
      />,
    );

    const bar = screen.getByTestId('mobile-reserve-bar');
    expect(screen.getByTestId('mobile-sticky-calculating')).toHaveTextContent('Calculating…');
    expect(screen.queryByTestId('mobile-sticky-total')).toBeNull();
    expect(bar.textContent).not.toContain('₹3,500');
  });
});
