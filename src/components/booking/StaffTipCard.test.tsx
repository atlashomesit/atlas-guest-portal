import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { StaffTipCard } from './StaffTipCard';

describe('StaffTipCard (GUEST-108)', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('renders staff role options, preset UPI tip amounts, and submits a tip to the API', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              id: 'tip-101',
              recipientRole: 'caretaker',
              amountInr: 200,
              note: 'Great hospitality!',
              upiUri: 'upi://pay?pa=host@upi&pn=Atlas&am=200&cu=INR',
              status: 'initiated',
              createdAtUtc: '2026-12-02T10:00:00Z',
            }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve([]),
      });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<StaffTipCard bookingId={42} token="tok-abc" propertyName="Villa Breeze" />);

    expect(screen.getByTestId('staff-tip-card')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /caretaker/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /cook/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /housekeeping/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '₹200' }));
    fireEvent.change(screen.getByPlaceholderText(/thank you note/i), {
      target: { value: 'Great hospitality!' },
    });
    fireEvent.click(screen.getByTestId('staff-tip-submit'));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/public/bookings/42/staff-tips?t=tok-abc'),
        expect.objectContaining({
          method: 'POST',
        }),
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId('staff-tip-upi-link')).toHaveAttribute(
        'href',
        'upi://pay?pa=host@upi&pn=Atlas&am=200&cu=INR',
      );
    });
  });

  it('validates minimum custom tip amount before calling the API', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve([]),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<StaffTipCard bookingId={42} token="tok-abc" />);

    const customInput = screen.getByLabelText(/custom amount/i);
    fireEvent.change(customInput, { target: { value: '0' } });
    fireEvent.click(screen.getByTestId('staff-tip-submit'));

    expect(screen.getByRole('alert')).toBeInTheDocument();
    // Only the initial GET was called, no POST
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('shows an honest unavailable notice if the server endpoint is not yet enabled (404)', async () => {
    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return Promise.resolve({
          ok: false,
          status: 404,
          json: () => Promise.resolve({}),
        });
      }
      return Promise.resolve({
        ok: false,
        status: 404,
        json: () => Promise.resolve({}),
      });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<StaffTipCard bookingId={42} token="tok-abc" />);

    fireEvent.click(screen.getByRole('button', { name: '₹100' }));
    fireEvent.click(screen.getByTestId('staff-tip-submit'));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/not enabled yet/i);
    });
  });
});
