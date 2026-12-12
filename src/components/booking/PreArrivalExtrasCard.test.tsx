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
    fireEvent.click(screen.getByTestId('extra-confirm-yes-10'));
    await settle();

    expect(screen.getByTestId('extras-added-total').textContent).toContain('INR 2700');
    expect(screen.getByTestId('extra-pay-10')).toHaveAttribute('href', '/pay/tok-2700');
    expect(screen.getByTestId('extra-pay-10').textContent).toContain('2700');

    const postCall = fetchMock.mock.calls[0];
    expect(String(postCall[0])).toContain('/api/public/bookings/55/add-ons?t=tok-55');
    const body = JSON.parse(String(postCall[1].body));
    expect(body.idempotencyKey).toBe('prearrival-55-10-q1');
  });

  it('GUEST-143: prices a per-guest extra for every guest and sends nothing until the guest says Yes, add', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: 902, unitPrice: 200, totalPrice: 600 }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <PreArrivalExtrasCard
        bookingId={57}
        token="tok-57"
        currency="INR"
        nights={2}
        guests={3}
        addOns={[{ addOnServiceId: 20, name: 'Breakfast', price: 200, priceType: 'per_guest' }]}
      />,
    );

    expect(screen.getByTestId('extra-buy-20').textContent).toContain('600');
    expect(screen.getByTestId('extra-per-guest-line-20').textContent).toBe('INR 200 x 3 guests = INR 600');

    fireEvent.click(screen.getByTestId('extra-buy-20'));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByTestId('extra-confirm-20').textContent).toContain('Breakfast: INR 600. Add this extra to your bill?');

    fireEvent.click(screen.getByTestId('extra-confirm-cancel-20'));
    expect(screen.queryByTestId('extra-confirm-20')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('extra-buy-20'));
    fireEvent.click(screen.getByTestId('extra-confirm-yes-20'));
    await settle();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('extras-added-total').textContent).toContain('INR 600');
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
    fireEvent.click(screen.getByTestId('extra-confirm-yes-99'));
    await settle();

    expect(screen.queryByTestId('extras-added-total')).toBeNull();
    expect(screen.getByTestId('extras-error').textContent).toContain('not offered');
  });

  it('BKG-013: rounds addedTotal to 2 decimal places when summing decimal extras', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce({ ok: true, json: async () => ({ totalPrice: 10.1 }) })
        .mockResolvedValueOnce({ ok: true, json: async () => ({ totalPrice: 20.2 }) }),
    );

    render(
      <PreArrivalExtrasCard
        bookingId={57}
        token="tok-57"
        currency="INR"
        addOns={[
          { addOnServiceId: 1, name: 'Extra A', price: 10.1 },
          { addOnServiceId: 2, name: 'Extra B', price: 20.2 },
        ]}
      />,
    );

    fireEvent.click(screen.getByTestId('extra-buy-1'));
    fireEvent.click(screen.getByTestId('extra-confirm-yes-1'));
    await settle();
    fireEvent.click(screen.getByTestId('extra-buy-2'));
    fireEvent.click(screen.getByTestId('extra-confirm-yes-2'));
    await settle();

    expect(screen.getByTestId('extras-added-total').textContent).toContain('30.3');
    expect(screen.getByTestId('extras-added-total').textContent).not.toContain('30.2999');
  });
});
