import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { settle } from '@/test/settle';
import RebookingAssistPage from './RebookingAssistPage';

describe('MKT-088: RebookingAssistPage', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('requires a signed token (?t=) before calling the server for a booking offer and shows contact-host guidance without one', async () => {
    render(
      <MemoryRouter initialEntries={['/rebooking-assist/BK-9001?city=Hyderabad&guests=2']}>
        <Routes>
          <Route path="/rebooking-assist/:bookingRef" element={<RebookingAssistPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.getByTestId('rebooking-contact-host')).toBeTruthy();
    expect(screen.queryByTestId('rebooking-request-refund')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fetches signed offer with ?t=, supports rebook transfer claim and 409 taken-nights error', async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          city: 'Hyderabad',
          checkInDate: '2026-12-10',
          checkOutDate: '2026-12-12',
          guests: 2,
          capturedAmount: 8000,
          alternatives: [
            {
              id: 201,
              title: 'Banjara Hills Luxury Villa',
              tenantName: 'Banjara Hills',
              city: 'Hyderabad',
              tenantSlug: 'atlas-homes',
              pricePerNight: 4500,
              maxGuests: 4,
            },
            {
              id: 202,
              title: 'Jubilee Courtyard Suite',
              tenantName: 'Jubilee Hills',
              city: 'Hyderabad',
              tenantSlug: 'atlas-homes',
              pricePerNight: 4000,
              maxGuests: 3,
            },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        json: async () => ({ error: 'Those nights are no longer available at the selected home.' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          action: 'rebook',
          newBookingId: 5002,
          transferredAmount: 8000,
          balanceDifference: 0,
          reused: false,
        }),
      });

    render(
      <MemoryRouter initialEntries={['/rebooking-assist/BK-9001?t=signed-tok-123']}>
        <Routes>
          <Route path="/rebooking-assist/:bookingRef" element={<RebookingAssistPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(String(fetchMock.mock.calls[0][0])).toContain('/marketplace/rebooking-assist/BK-9001?t=signed-tok-123');
    expect(screen.getByText('Banjara Hills Luxury Villa')).toBeTruthy();
    expect(screen.getByTestId('rebooking-request-refund')).toBeTruthy();

    // First stay taken -> 409 alert shown
    fireEvent.click(screen.getByTestId('rebooking-free-201'));
    await settle();
    expect(screen.getByTestId('rebooking-claim-error')).toHaveTextContent(/no longer available/i);

    // Second stay succeeds -> payment transferred
    fireEvent.click(screen.getByTestId('rebooking-free-202'));
    await settle();
    expect(screen.getByTestId('rebooking-claim-success')).toHaveTextContent('#5002');
    const claimCall = fetchMock.mock.calls[2];
    expect(String(claimCall[0])).toContain('/marketplace/rebooking-assist/BK-9001/claim?t=signed-tok-123');
    expect(JSON.parse(String((claimCall[1] as RequestInit).body))).toEqual({
      action: 'rebook',
      alternativeListingId: 202,
    });
  });

  it('requests a full refund with the signed token and displays refund confirmation', async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          city: 'Hyderabad',
          checkInDate: '2026-12-10',
          checkOutDate: '2026-12-12',
          capturedAmount: 8000,
          alternatives: [],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          action: 'refund',
          refundedAmount: 8000,
          refundReference: 'mkt-refund:1:9001',
          reused: false,
        }),
      });

    render(
      <MemoryRouter initialEntries={['/rebooking-assist/BK-9001?t=signed-tok-999']}>
        <Routes>
          <Route path="/rebooking-assist/:bookingRef" element={<RebookingAssistPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    fireEvent.click(screen.getByTestId('rebooking-request-refund'));
    await settle();
    expect(screen.getByTestId('rebooking-claim-success')).toHaveTextContent('mkt-refund:1:9001');
  });

  it('shows a helpful empty state with browse link when browsing without a bookingRef', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ listings: [] }),
    });

    render(
      <MemoryRouter initialEntries={['/rebooking-assist?city=Shimla']}>
        <Routes>
          <Route path="/rebooking-assist" element={<RebookingAssistPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await settle();
    expect(screen.getByTestId('rebooking-assist-empty')).toBeTruthy();
  });
});
