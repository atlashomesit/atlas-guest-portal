import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { settle } from '@/test/settle';
import { SelfCheckoutCard } from './SelfCheckoutCard';

describe('GUEST-105 / GUEST-135: SelfCheckoutCard real server balance settlement', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opening pay link keeps balance unsettled until server confirms balanceDue === 0', async () => {
    const openMock = vi.fn();
    vi.stubGlobal('open', openMock);
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes('/guest-checkout')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            guestReportedCheckoutAtUtc: '2026-11-29T06:30:00Z',
            balanceDue: 0,
            balanceSettled: true,
            balanceDueAtCheckout: false,
            hostAlerted: false,
          }),
        });
      }
      // Re-fetch booking summary after payment completes on Razorpay/UPI
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ bookingId: 88, balanceDue: 0 }),
      });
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
    // GUEST-135: Opening the payment link MUST NOT mark balance settled!
    expect(screen.getByTestId('self-checkout-balance-banner')).toBeTruthy();
    expect(screen.getByTestId('self-checkout-payment-pending-note')).toBeTruthy();

    // Only after re-checking with server returning balanceDue=0 does it become settled
    fireEvent.click(screen.getByTestId('self-checkout-refresh-balance'));
    await settle();
    expect(screen.queryByTestId('self-checkout-balance-banner')).toBeNull();
    expect(screen.getByTestId('self-checkout-balance-settled-badge')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /I have checked out/i }));
    await settle();
    expect(screen.getByTestId('housekeeping-notified-badge')).toBeTruthy();
    expect(screen.queryByTestId('self-checkout-unpaid-notice')).toBeNull();
  });

  it('allows checkout with unpaid balance without blocking, and displays honest unpaid notice', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        guestReportedCheckoutAtUtc: '2026-11-29T06:30:00Z',
        balanceDue: 1500,
        balanceSettled: false,
        balanceDueAtCheckout: true,
        hostAlerted: true,
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <SelfCheckoutCard
        bookingId={89}
        token="tok-89"
        status="CheckedIn"
        checkoutDateIso="2026-11-29"
        balanceDue={1500}
        currency="INR"
        now={new Date('2026-11-29T05:00:00Z')}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /I have checked out/i }));
    await settle();

    expect(screen.getByTestId('self-checkout-confirmed')).toBeTruthy();
    expect(screen.getByTestId('self-checkout-unpaid-notice').textContent).toContain('INR 1500');
    const checkoutCall = fetchMock.mock.calls.find((c) => String(c[0]).includes('/guest-checkout'));
    const payload = JSON.parse(String(checkoutCall![1].body));
    expect(payload.balanceSettled).toBeUndefined();
  });

  it('shows zero balance banner for OTA-prepaid booking (balanceDue === 0)', () => {
    render(
      <SelfCheckoutCard
        bookingId={90}
        token="tok-90"
        status="CheckedIn"
        checkoutDateIso="2026-11-29"
        balanceDue={0}
        currency="INR"
        now={new Date('2026-11-29T05:00:00Z')}
      />,
    );
    expect(screen.queryByTestId('self-checkout-balance-banner')).toBeNull();
  });

  it('BKG-009: rejects unsafe paymentUrl schemes instead of calling window.open', () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    render(
      <SelfCheckoutCard
        bookingId={42}
        status="Confirmed"
        checkoutDateIso="2026-11-29"
        balanceDue={500}
        currency="INR"
        paymentUrl="javascript:alert(1)"
        now={new Date('2026-11-29T05:00:00Z')}
      />,
    );
    fireEvent.click(screen.getByTestId('self-checkout-settle-btn'));
    expect(openSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('self-checkout-error')).toBeTruthy();
    expect(screen.queryByTestId('self-checkout-payment-pending-note')).toBeNull();
  });
});
