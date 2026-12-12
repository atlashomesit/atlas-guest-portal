import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Reserve from './Reserve';
import { BookingContext } from '../contexts/BookingContext';
import { mapDtoToProperty } from '../hooks/useTenantListings';
import type { PublicListing } from '../api/listingClient';

vi.mock('../api/marketplaceFunnel', () => ({
  recordMarketplaceFunnelEvent: vi.fn().mockResolvedValue(undefined),
}));

function renderWithBooking(overrides: Record<string, unknown>, updateBooking = vi.fn()) {
  const booking = {
    propertyId: 202,
    propertyName: 'Goa Backpackers Hostel Dorm',
    checkIn: '2026-12-10',
    checkOut: '2026-12-12',
    guests: 1,
    listingDetailPath: '/homes/goa-backpackers/202',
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
    ...overrides,
  };

  return render(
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
}

describe('HSL-063: Guest bunk/bed preference picker in Reserve hostel booking flow', () => {
  it('renders BunkPreferenceSelector for hostel dorm bookings and persists lower/upper bunk selection', () => {
    const updateBooking = vi.fn();
    renderWithBooking({ holdDormGenderPolicy: 'Mixed' }, updateBooking);

    expect(screen.getByTestId('reserve-hostel-bunk-section')).toBeInTheDocument();
    expect(screen.getByTestId('hsl044-bunk-preference')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: /Lower bunk/i }));
    expect(updateBooking).toHaveBeenCalledWith({ bunkPreference: 'lower' });

    fireEvent.click(screen.getByRole('radio', { name: /Upper bunk/i }));
    expect(updateBooking).toHaveBeenCalledWith({ bunkPreference: 'upper' });
  });

  it('does not render BunkPreferenceSelector for non-hostel villa bookings', () => {
    renderWithBooking({ propertyName: 'Villa Sunrise', holdDormGenderPolicy: null, holdDormMinAge: null });
    expect(screen.queryByTestId('reserve-hostel-bunk-section')).not.toBeInTheDocument();
  });

  it('HSL-109: mapDtoToProperty preserves allowGuestBunkSelection and lowerBunkSurchargePerNight', () => {
    const dto = {
      id: 701,
      name: '6-Bed Mixed Dorm',
      maxGuests: 6,
      accommodationType: 'HostelDorm',
      dormGenderPolicy: 'Mixed',
      allowGuestBunkSelection: true,
      lowerBunkSurchargePerNight: 100,
    } as PublicListing & { allowGuestBunkSelection?: boolean; lowerBunkSurchargePerNight?: number | null };

    const mapped = mapDtoToProperty(dto) as ReturnType<typeof mapDtoToProperty> & {
      allowGuestBunkSelection?: boolean;
      lowerBunkSurchargePerNight?: number | null;
    };
    expect(mapped.allowGuestBunkSelection).toBe(true);
    expect(mapped.lowerBunkSurchargePerNight).toBe(100);
  });

  it('HSL-109: passes computed lowerBunkFeeInr (surcharge * nights * beds) to BunkPreferenceSelector', () => {
    renderWithBooking({
      holdDormGenderPolicy: 'Mixed',
      holdAllowGuestBunkSelection: true,
      holdLowerBunkSurchargePerNight: 100,
      checkIn: '2026-12-10',
      checkOut: '2026-12-12', // 2 nights
      guests: 2, // 2 beds -> 100 * 2 * 2 = 400
    });

    const lowerRadio = screen.getByRole('radio', { name: /Lower bunk/i });
    expect(lowerRadio.textContent).toContain('400');
  });

  it('HSL-109: hides BunkPreferenceSelector when host disables allowGuestBunkSelection on dorm', () => {
    renderWithBooking({
      holdDormGenderPolicy: 'Mixed',
      holdAllowGuestBunkSelection: false,
      holdLowerBunkSurchargePerNight: null,
    });

    expect(screen.queryByTestId('reserve-hostel-bunk-section')).not.toBeInTheDocument();
  });

  it('HSL-109: shows free note when lowerBunkSurchargePerNight is 0', () => {
    renderWithBooking({
      holdDormGenderPolicy: 'Mixed',
      holdAllowGuestBunkSelection: true,
      holdLowerBunkSurchargePerNight: 0,
    });

    const lowerRadio = screen.getByRole('radio', { name: /Lower bunk/i });
    expect(lowerRadio.textContent).not.toContain('per stay');
  });
});
