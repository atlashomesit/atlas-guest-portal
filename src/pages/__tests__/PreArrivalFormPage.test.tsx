import { settle } from '@/test/settle';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import PreArrivalFormPage from '../PreArrivalFormPage';

describe('NOTIF-174: PreArrivalFormPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('loads pre-arrival context, submits all 4 fields, and renders confirmation', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (!init?.method || init.method === 'GET') {
        expect(url).toContain('/api/public/pre-arrival');
        expect(url).toContain('bookingId=404');
        expect(url).toContain('token=sig_tok_1');
        return new Response(
          JSON.stringify({
            bookingId: 404,
            guestName: 'Meera Nair',
            propertyName: 'Cedar Retreat',
            listingName: 'Valley Suite',
            checkInDate: '2026-12-22',
            checkOutDate: '2026-12-25',
            estimatedArrivalTime: '14:00',
            guestCount: 2,
            roomPreference: '',
            dietaryNotes: '',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      const body = JSON.parse(String(init.body ?? '{}'));
      expect(body).toEqual({
        bookingId: 404,
        token: 'sig_tok_1',
        estimatedArrivalTime: '15:30',
        guestCount: 3,
        roomPreference: 'High floor quiet room',
        dietaryNotes: 'Vegetarian, no peanuts',
      });
      return new Response(JSON.stringify({ saved: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(
      <MemoryRouter initialEntries={['/pre-arrival?bookingId=404&token=sig_tok_1']}>
        <Routes>
          <Route path="/pre-arrival" element={<PreArrivalFormPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect((await settle(), screen.getByText(/Cedar Retreat/i))).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Estimated arrival time/i), { target: { value: '15:30' } });
    fireEvent.change(screen.getByLabelText(/Number of guests/i), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText(/Room preference/i), { target: { value: 'High floor quiet room' } });
    fireEvent.change(screen.getByLabelText(/Dietary notes/i), { target: { value: 'Vegetarian, no peanuts' } });

    fireEvent.click(screen.getByRole('button', { name: /Save arrival details/i }));

    await settle();
      expect(screen.getByTestId('pre-arrival-confirmed')).toBeTruthy();
    ;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
