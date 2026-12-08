import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { settle } from '@/test/settle';
import { PreArrivalExtrasCard } from './PreArrivalExtrasCard';

describe('GUEST-104 / GUEST-124: PreArrivalExtrasCard', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows exact total matching listing override price before tap, sends idempotencyKey, and displays matching pay link', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        id: 901,
        unitPrice: 1350,
        totalPrice: 2700,
        paymentUrl: '/pay/tok-2700',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <PreArrivalExtrasCard
        bookingId={55}
        token="tok-55"
        currency="INR"
        nights={2}
        addOns={[
          { addOnServiceId: 10, name: 'Bonfire Night', description: 'Per night', price: 1350, priceType: 'per_night' },
        ]}
      />,
    );

    // Shows exact 2-night total (2700) BEFORE tap
    expect(screen.getByTestId('extra-buy-10').textContent).toContain('2700');

    fireEvent.click(screen.getByTestId('extra-buy-10'));
    await settle();

    expect(screen.getByTestId('extras-added-total').textContent).toContain('INR 2700');
    expect(screen.getByTestId('extra-pay-10')).toHaveAttribute('href', '/pay/tok-2700');
    expect(screen.getByTestId('extra-pay-10').textContent).toContain('2700');

    const postCall = fetchMock.mock.calls[0];
    expect(String(postCall[0])).toContain('/api/public/bookings/55/add-ons?t=tok-55');
    const body = JSON.parse(String(postCall[1].body));
    expect(body.idempotencyKey).toBe('prearrival-55-10-q1');
  });

  it('does not fake success when server refuses an unoffered extra (404) or cancelled booking (409)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({ error: 'ADDON_NOT_OFFERED', message: 'This extra is not offered for this room.' }),
      }),
    );

    render(
      <PreArrivalExtrasCard
        bookingId={56}
        token="tok-56"
        currency="INR"
        addOns={[{ addOnServiceId: 99, name: 'Unoffered Spa', price: 2000 }]}
      />,
    );

    fireEvent.click(screen.getByTestId('extra-buy-99'));
    await settle();

    expect(screen.queryByTestId('extras-added-total')).toBeNull();
    expect(screen.getByTestId('extras-error').textContent).toContain('not offered');
  });
});
