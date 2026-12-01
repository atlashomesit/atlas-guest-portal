import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Reserve from './Reserve';
import { BookingContext } from '../contexts/BookingContext';

const mockFetchGuestPriceBreakdown = vi.fn();

vi.mock('../api/marketplaceFunnel', () => ({
  recordMarketplaceFunnelEvent: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../api/pricingClient', () => ({
  fetchGuestPriceBreakdown: (...args: unknown[]) => mockFetchGuestPriceBreakdown(...args),
}));

describe('MRP-064/MRP-071: Reserve child count & child ages input', () => {
  beforeEach(() => {
    mockFetchGuestPriceBreakdown.mockReset();
    mockFetchGuestPriceBreakdown.mockResolvedValue({
      baseAmount: 5000,
      discountAmount: 0,
      losDiscountAmount: 0,
      lastMinuteDiscountAmount: 0,
      repeatGuestDiscountAmount: 0,
      longStayDiscountAmount: 0,
      convenienceFeeAmount: 0,
      convenienceFeePercent: 0,
      touristTaxAmount: 0,
      gstPercent: 12,
      gstAmount: 600,
      finalAmount: 5600,
    });
  });

  it('allows adding children, setting child ages, and passes childAges to pricing breakdown', async () => {
    const updateBooking = vi.fn();
    const booking = {
      propertyId: 101,
      propertyName: 'Villa Sunrise',
      checkIn: '2026-12-10',
      checkOut: '2026-12-12',
      guests: 2,
      listingDetailPath: '/homes/villa-sunrise/101',
      paymentHoldBookingId: null,
      paymentHoldToken: null,
      holdExpiresAt: null,
      holdId: null,
      holdToken: null,
      holdPropertySlug: null,
      holdUnitSlug: null,
      holdTenantSlug: null,
      holdPriceBreakdown: null,
      holdListingId: null,
      holdListingName: null,
      holdCancellationTier: null,
      holdCancellationWindowHours: null,
      holdGraceHours: null,
    };

    render(
      <MemoryRouter>
        <BookingContext.Provider
          value={{
            booking,
            updateBooking,
            setProperty: vi.fn(),
            setDates: vi.fn(),
            setGuests: vi.fn(),
            pendingScrollTarget: null,
            setPendingScrollTarget: vi.fn(),
          }}
        >
          <Reserve />
        </BookingContext.Provider>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('reserve-children-count')).toHaveTextContent('0');

    fireEvent.click(screen.getByRole('button', { name: 'Increase children' }));
    expect(screen.getByTestId('reserve-children-count')).toHaveTextContent('1');

    const ageSelect = screen.getByTestId('reserve-child-age-0');
    fireEvent.change(ageSelect, { target: { value: '6' } });

    expect(updateBooking).toHaveBeenLastCalledWith({ children: 1, childAges: [6] });

    await waitFor(() => {
      expect(mockFetchGuestPriceBreakdown).toHaveBeenCalledWith(
        101,
        '2026-12-10',
        '2026-12-12',
        expect.any(AbortSignal),
        null,
        2,
        null,
        null,
        null,
        [6],
      );
    });
  });
});
