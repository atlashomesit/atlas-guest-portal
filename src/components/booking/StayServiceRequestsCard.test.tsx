import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { settle } from '@/test/settle';
import { StayServiceRequestsCard } from './StayServiceRequestsCard';

describe('GUEST-102 / GUEST-136: StayServiceRequestsCard', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates a caretaker service request from a quick preset and displays its server-saved status', async () => {
    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return Promise.resolve({
          ok: true,
          status: 201,
          json: async () => ({
            id: 'req-101',
            category: 'cleanliness',
            title: 'Fresh towels',
            status: 'assigned',
            createdAtUtc: '2026-11-29T06:00:00Z',
          }),
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => [] });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<StayServiceRequestsCard bookingId={42} token="tok-42" hostPhone="+919876543210" />);

    fireEvent.click(screen.getByRole('button', { name: /Fresh towels/i }));

    await settle();
    expect(screen.getByTestId('service-requests-list')).toBeTruthy();
    expect(screen.getByTestId('service-request-status-req-101').textContent).toContain(
      'Assigned to caretaker',
    );
  });

  it.each([404, 405, 501])(
    'does not fake success on HTTP %i, shows call-host message with phone, and preserves typed text',
    async (status) => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: false,
          status,
          json: async () => ({}),
        }),
      );

      render(<StayServiceRequestsCard bookingId={43} token="stale-tok" hostPhone="+91 98765 43210" />);

      const input = screen.getByPlaceholderText(/Extra towels|What do you need|Request/i) as HTMLInputElement;
      const noteInput = screen.getByPlaceholderText(/Optional room/i) as HTMLInputElement;
      fireEvent.change(input, { target: { value: 'Broken geyser in bathroom' } });
      fireEvent.change(noteInput, { target: { value: 'Room 202 urgent' } });
      fireEvent.submit(screen.getByTestId('service-request-form'));

      await settle();
      expect(screen.queryByTestId('service-requests-list')).toBeNull();
      expect(screen.getByTestId('service-request-error').textContent).toContain(
        'We could not send this. Please call the host',
      );
      expect(screen.getByTestId('service-request-call-host')).toHaveAttribute('href', 'tel:+919876543210');
      expect(input.value).toBe('Broken geyser in bathroom');
      expect(noteInput.value).toBe('Room 202 urgent');
    },
  );

  it('shows call-host message and preserves typed text when offline / network fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Offline')));

    render(<StayServiceRequestsCard bookingId={44} token="tok-44" hostPhone="+919800000001" />);

    const input = screen.getByPlaceholderText(/Extra towels|What do you need|Request/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Need drinking water' } });
    fireEvent.submit(screen.getByTestId('service-request-form'));

    await settle();
    expect(screen.queryByTestId('service-requests-list')).toBeNull();
    expect(screen.getByTestId('service-request-error').textContent).toContain(
      'We could not send this. Please call the host',
    );
    expect(input.value).toBe('Need drinking water');
  });

  it('purges legacy local- fake items from localStorage cache', async () => {
    localStorage.setItem(
      'atlas_stay_requests_45',
      JSON.stringify([
        { id: 'local-12345', category: 'maintenance', title: 'Fake cached geyser', status: 'requested', createdAtUtc: '2026-12-01T00:00:00Z' },
        { id: '999', category: 'cleanliness', title: 'Real towels', status: 'requested', createdAtUtc: '2026-12-01T00:00:00Z' },
      ]),
    );
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));

    render(<StayServiceRequestsCard bookingId={45} token="tok-45" />);
    await settle();

    expect(screen.queryByText('Fake cached geyser')).toBeNull();
    expect(screen.getByText('Real towels')).toBeTruthy();
    const stored = JSON.parse(localStorage.getItem('atlas_stay_requests_45') || '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0].id).toBe('999');
  });
});
