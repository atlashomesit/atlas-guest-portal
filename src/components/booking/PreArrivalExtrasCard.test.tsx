import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { settle } from '@/test/settle';
import { PreArrivalExtrasCard } from './PreArrivalExtrasCard';

describe('GUEST-104: PreArrivalExtrasCard', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('adds a paid extra in one tap and shows running extras total', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: 901, status: 'added' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <PreArrivalExtrasCard
        bookingId={55}
        token="tok-55"
        currency="INR"
        addOns={[
          { addOnServiceId: 10, name: 'Airport Pickup', description: 'Private sedan', price: 1200 },
          { addOnServiceId: 11, name: 'Early Check-in', price: 500 },
        ]}
      />,
    );

    fireEvent.click(screen.getByTestId('extra-buy-10'));

    await settle();
    expect(screen.getByTestId('extras-added-total').textContent).toContain('INR 1200');

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/public/bookings/55/add-ons?t=tok-55'),
      expect.objectContaining({ method: 'POST' }),
    );
  });
});
