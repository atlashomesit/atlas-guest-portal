import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { settle } from '@/test/settle';
import { StaffTipCard } from './StaffTipCard';

describe('StaffTipCard (GUEST-108 / GUEST-133)', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('hides the card completely when no tip UPI ID is set (server returns enabled=false)', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ enabled: false, allowedRoles: [], tips: [] }),
    }) as unknown as typeof fetch;

    render(<StaffTipCard bookingId={42} token="tok-abc" propertyName="Villa Breeze" />);
    await settle();

    expect(screen.queryByTestId('staff-tip-card')).toBeNull();
  });

  it('renders allowed roles, builds real UPI link & QR, and shows honest status "UPI link opened"', async () => {
    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              id: 'tip-101',
              recipientRole: 'cook',
              amountInr: 200,
              note: 'Great hospitality!',
              upiUri: 'upi://pay?pa=chef%40okhdfcbank&pn=Villa%20Breeze&am=200.00&cu=INR&tn=Staff%20Tip',
              qrPayload: 'upi://pay?pa=chef%40okhdfcbank&pn=Villa%20Breeze&am=200.00&cu=INR&tn=Staff%20Tip',
              status: 'upi_link_opened',
              statusLabel: 'UPI link opened',
              createdAtUtc: '2026-12-07T10:00:00Z',
            }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            enabled: true,
            allowedRoles: ['caretaker', 'cook'],
            tips: [],
          }),
      });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<StaffTipCard bookingId={42} token="tok-abc" propertyName="Villa Breeze" />);
    await settle();

    expect(screen.getByTestId('staff-tip-card')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /caretaker/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /cook/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /housekeeping/i })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /cook/i }));
    fireEvent.click(screen.getByRole('button', { name: '₹200' }));
    fireEvent.change(screen.getByPlaceholderText(/thank you note/i), {
      target: { value: 'Great hospitality!' },
    });
    fireEvent.click(screen.getByTestId('staff-tip-submit'));

    await settle();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/public/bookings/42/staff-tips?t=tok-abc'),
      expect.objectContaining({ method: 'POST' }),
    );

    expect(screen.getByTestId('staff-tip-upi-link')).toHaveAttribute(
      'href',
      'upi://pay?pa=chef%40okhdfcbank&pn=Villa%20Breeze&am=200.00&cu=INR&tn=Staff%20Tip',
    );
    expect(screen.getByTestId('staff-tip-upi-qr')).toBeInTheDocument();
    expect(screen.getByTestId('staff-tip-status-badge')).toHaveTextContent('UPI link opened');
    expect(screen.getByTestId('staff-tip-confirmation').textContent).not.toMatch(/\b(paid|received)\b/i);
  });

  it('validates minimum custom tip amount before calling the API', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ enabled: true, allowedRoles: ['caretaker'], tips: [] }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<StaffTipCard bookingId={42} token="tok-abc" />);
    await settle();

    const customInput = screen.getByLabelText(/custom amount/i);
    fireEvent.change(customInput, { target: { value: '0' } });
    fireEvent.click(screen.getByTestId('staff-tip-submit'));

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
