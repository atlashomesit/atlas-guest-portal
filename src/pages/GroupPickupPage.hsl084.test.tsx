import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { settle } from '@/test/settle';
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
          remainingBeds: 6,
          cutoffDate: '2026-12-10T00:00:00Z',
          allotmentStatus: 'Confirmed',
          bedNightlyRateInr: 650,
        }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          bookingId: 901,
          bookingRef: 'BK-901',
          bedsBooked: 2,
          remainingBeds: 4,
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

    await settle();
    expect(screen.getByText('IIT Trekking Club')).toBeInTheDocument();
    expect(screen.getByTestId('group-pickup-pricing')).toHaveTextContent('1,300');

    const bedsInput = screen.getByRole('spinbutton');
    fireEvent.change(bedsInput, { target: { value: '2' } });
    expect(screen.getByTestId('group-pickup-pricing')).toHaveTextContent('2,600');

    fireEvent.change(screen.getByPlaceholderText(/Full name/i), { target: { value: 'Rohan Mehta' } });
    fireEvent.change(screen.getByPlaceholderText(/Email/i), { target: { value: 'rohan@example.com' } });
    fireEvent.change(screen.getByPlaceholderText(/Phone/i), { target: { value: '+91 9876543210' } });
    fireEvent.click(screen.getByRole('button', { name: /Book bed from group/i }));

    await settle();
    expect(screen.getByRole('status')).toHaveTextContent('2 bed(s)');
    expect(screen.getByRole('status')).toHaveTextContent('4');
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
        remainingBeds: 0,
        cutoffDate: '2026-12-01T00:00:00Z',
        allotmentStatus: 'Released',
        isClosed: true,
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

    await settle();
    expect(screen.getByTestId('group-pickup-closed-banner')).toBeInTheDocument();
    expect(screen.queryByTestId('group-pickup-form')).not.toBeInTheDocument();
  });
});
