import { settle } from '@/test/settle';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PreArrivalFormPage from './PreArrivalFormPage';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/pre-arrival" element={<PreArrivalFormPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('PreArrivalFormPage (UI-003)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows role="status" on loading and confirmation, and formats ISO stay dates for en-IN', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      if (init?.method === 'POST') {
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          bookingId: 55,
          propertyName: 'Palm Retreat',
          listingName: 'Garden Room',
          checkInDate: '2026-12-20',
          checkOutDate: '2026-12-23',
          estimatedArrivalTime: '15:00',
          guestCount: 2,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    renderAt('/pre-arrival?bookingId=55&token=abc');
    expect(screen.getByRole('status')).toHaveTextContent(/loading your stay details/i);

    await settle();
      expect(screen.getByText(/Palm Retreat/i)).toBeInTheDocument();
    ;

    expect(screen.getByText(/20 Dec 2026 to 23 Dec 2026/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /save arrival details/i }));

    const confirmed = (await settle(), screen.getByTestId('pre-arrival-confirmed'));
    expect(confirmed).toHaveAttribute('role', 'status');
    expect(confirmed).toHaveTextContent(/pre-arrival details have been saved/i);
  });

  it('shows role="alert" for missing or invalid link params without calling fetch', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    renderAt('/pre-arrival?bookingId=0&token=');

    expect((await settle(), screen.getByRole('alert'))).toHaveTextContent(/invalid or incomplete/i);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
