import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { settle } from '@/test/settle';
import { SelfCheckoutCard } from './SelfCheckoutCard';

describe('GUEST-105: SelfCheckoutCard balance settlement & cleaner notification', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows remaining balance banner, settles it, and notifies housekeeping on checkout', async () => {
    const openMock = vi.fn();
    vi.stubGlobal('open', openMock);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ guestReportedCheckoutAtUtc: '2026-11-29T06:30:00Z' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <SelfCheckoutCard
        bookingId={88}
        token="tok-88"
        status="CheckedIn"
        checkoutDateIso="2026-11-29"
        balanceDue={1500}
        currency="INR"
        paymentUrl="https://rzp.io/i/settle-88"
        now={new Date('2026-11-29T05:00:00Z')}
      />,
    );

    expect(screen.getByTestId('self-checkout-balance-banner')).toBeTruthy();
    fireEvent.click(screen.getByTestId('self-checkout-settle-btn'));

    await settle();
    expect(openMock).toHaveBeenCalledWith('https://rzp.io/i/settle-88', '_blank', 'noopener,noreferrer');
    expect(screen.queryByTestId('self-checkout-balance-banner')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /I have checked out/i }));

    await settle();
    expect(screen.getByTestId('housekeeping-notified-badge')).toBeTruthy();

    const checkoutCall = fetchMock.mock.calls.find((c) => String(c[0]).includes('/guest-checkout'));
    expect(checkoutCall).toBeTruthy();
    const payload = JSON.parse(String(checkoutCall![1].body));
    expect(payload.notifyHousekeeping).toBe(true);
    expect(payload.balanceSettled).toBe(true);
  });
});
