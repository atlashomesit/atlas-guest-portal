import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import GroupPickupPage from './GroupPickupPage';

vi.mock('@/tenant/tenantContext', () => ({
  getTenantContext: () => ({ slug: 'backpacker-hub' }),
}));

describe('GroupPickupPage (HSL-084)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('loads group allotment, calculates bed total, and submits pickup claim decrementing remaining beds', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          pickupCode: 'COLLEGE-2026',
          groupName: 'IIT Trekking Club',
          propertyName: 'Backpacker Hub Manali',
          listingName: '8-Bed Mixed Dorm',
          checkIn: '2026-12-15',
          checkOut: '2026-12-17',
          nights: 2,
          bedsHeld: 8,
          bedsPickedUp: 2,
          bedsRemaining: 6,
          cutoffDateUtc: '2026-12-10T00:00:00Z',
          status: 'Confirmed',
          pricePerBedInr: 650,
        }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          bookingId: 901,
          bookingRef: 'BK-901',
          bedsBooked: 2,
          bedsRemaining: 4,
          totalAmountInr: 2600,
        }),
      } as Response);

    render(
      <MemoryRouter initialEntries={['/group-pickup/COLLEGE-2026']}>
        <Routes>
          <Route path="/group-pickup/:code" element={<GroupPickupPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('group-pickup-name')).toHaveTextContent('IIT Trekking Club');
    });

    expect(screen.getByTestId('group-pickup-status-badge')).toHaveTextContent('6 of 8 beds left');
    expect(screen.getByTestId('group-pickup-total')).toHaveTextContent('1,300');

    fireEvent.click(screen.getByTestId('group-pickup-beds-increase'));
    expect(screen.getByTestId('group-pickup-beds-count')).toHaveTextContent('2');
    expect(screen.getByTestId('group-pickup-total')).toHaveTextContent('2,600');

    fireEvent.change(screen.getByTestId('group-pickup-guest-name'), { target: { value: 'Rohan Mehta' } });
    fireEvent.change(screen.getByTestId('group-pickup-guest-phone'), { target: { value: '+91 9876543210' } });
    fireEvent.click(screen.getByTestId('group-pickup-submit'));

    await waitFor(() => {
      expect(screen.getByTestId('group-pickup-confirmation')).toHaveTextContent('Booked 2 beds');
    });
    expect(screen.getByTestId('group-pickup-status-badge')).toHaveTextContent('4 of 8 beds left');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('shows closed banner when cut-off date has passed and allotment is released', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        pickupCode: 'EXPIRED-01',
        groupName: 'Expired Group',
        listingName: '6-Bed Dorm',
        checkIn: '2026-12-15',
        checkOut: '2026-12-16',
        nights: 1,
        bedsHeld: 6,
        bedsPickedUp: 2,
        bedsRemaining: 0,
        cutoffDateUtc: '2026-12-01T00:00:00Z',
        status: 'Released',
        pricePerBedInr: 500,
      }),
    } as Response);

    render(
      <MemoryRouter initialEntries={['/group-pickup/EXPIRED-01']}>
        <Routes>
          <Route path="/group-pickup/:code" element={<GroupPickupPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('group-pickup-closed-banner')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('group-pickup-form')).not.toBeInTheDocument();
  });
});
