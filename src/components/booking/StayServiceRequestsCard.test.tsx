import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { StayServiceRequestsCard } from './StayServiceRequestsCard';

describe('GUEST-102: StayServiceRequestsCard', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates a caretaker service request from a quick preset and displays its status', async () => {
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

    render(<StayServiceRequestsCard bookingId={42} token="tok-42" />);

    fireEvent.click(screen.getByRole('button', { name: /Fresh towels/i }));

    await waitFor(() => {
      expect(screen.getByTestId('service-requests-list')).toBeTruthy();
    });

    expect(screen.getByTestId('service-request-status-req-101').textContent).toContain(
      'Assigned to caretaker',
    );
  });

  it('falls back cleanly when service-requests endpoint returns 404', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({}),
      }),
    );

    render(<StayServiceRequestsCard bookingId={43} token="tok-43" />);

    fireEvent.click(screen.getByRole('button', { name: /Drinking water/i }));

    await waitFor(() => {
      expect(screen.getByTestId('service-requests-list')).toBeTruthy();
    });

    expect(screen.getByText('Requested')).toBeTruthy();
  });
});
