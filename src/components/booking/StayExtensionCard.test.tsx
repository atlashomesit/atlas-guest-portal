import { settle } from '@/test/settle';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import StayExtensionCard from './StayExtensionCard';

vi.mock('@/runtime-config', () => ({
  getApiBaseUrl: () => 'https://api.test',
  hasRuntimeConfig: () => false,
  getRuntimeConfig: () => ({}),
}));

describe('StayExtensionCard (DATA-007)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('ignores a slower earlier extend-quote response so the displayed price matches the latest checkout date', async () => {
    let resolveFirst!: (res: Response) => void;
    let resolveSecond!: (res: Response) => void;

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.includes('2026-12-22')) {
        return new Promise<Response>((r) => {
          resolveFirst = r;
        });
      }
      return new Promise<Response>((r) => {
        resolveSecond = r;
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <StayExtensionCard
        bookingId={99}
        token="tok_ext"
        currentCheckoutDateIso="2026-12-20"
        currentCheckoutDisplay="20 Dec 2026"
        currency="INR"
        guestName="Asha"
        propertyName="Sea View Villa"
      />,
    );

    fireEvent.click(screen.getByTestId('extend-stay-trigger'));
    const input = screen.getByTestId('extend-stay-date-input');

    // First select 2026-12-22 (slower response: ₹9,000)
    fireEvent.change(input, { target: { value: '2026-12-22' } });
    // Then quickly select 2026-12-21 (faster response: ₹4,500)
    fireEvent.change(input, { target: { value: '2026-12-21' } });

    resolveSecond({
      ok: true,
      status: 200,
      json: async () => ({ available: true, extraNights: 1, extraTotalAmount: 4500, currency: 'INR' }),
    } as Response);

    await settle();
      expect(screen.getByTestId('extend-stay-price-diff').textContent).toContain('4,500');
    ;

    // Now the stale first response resolves — it must NOT overwrite ₹4,500 with ₹9,000
    resolveFirst({
      ok: true,
      status: 200,
      json: async () => ({ available: true, extraNights: 2, extraTotalAmount: 9000, currency: 'INR' }),
    } as Response);

    await Promise.resolve();
    await Promise.resolve();

    expect(screen.getByTestId('extend-stay-price-diff').textContent).toContain('4,500');
    expect(screen.getByTestId('extend-stay-price-diff').textContent).not.toContain('9,000');
  });

  it('surfaces HTTP 409 EXTENSION_CONFLICT cleanly in an alert banner instead of falsely claiming confirmation', async () => {
    class MockRazorpay {
      private opts: Record<string, unknown>;
      constructor(opts: Record<string, unknown>) {
        this.opts = opts;
      }
      open() {
        const handler = this.opts.handler as (resp: Record<string, string>) => Promise<void>;
        void handler({
          razorpay_order_id: String(this.opts.order_id),
          razorpay_payment_id: 'pay_ext_conflict_409',
          razorpay_signature: 'sig_ext_conflict_409',
        });
      }
    }
    (window as unknown as { Razorpay?: unknown }).Razorpay = MockRazorpay;

    const onExtended = vi.fn();
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/extend-quote')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ available: true, extraNights: 1, extraTotalAmount: 5000, currency: 'INR' }),
        } as Response;
      }
      if (url.includes('/extend-order')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            orderId: 'order_ext_conflict_409',
            keyId: 'rzp_test_409',
            amountPaise: 500000,
            currency: 'INR',
          }),
        } as Response;
      }
      if (url.includes('/extend-verify')) {
        return {
          ok: false,
          status: 409,
          json: async () => ({
            error: 'EXTENSION_CONFLICT',
            paymentAlreadyCaptured: true,
            unavailableReason: 'Those extra nights are no longer available for this room.',
            reason: 'Those extra nights are no longer available for this room.',
          }),
        } as Response;
      }
      return { ok: true, status: 200, json: async () => ({}) } as Response;
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <StayExtensionCard
        bookingId={109}
        token="tok_conflict"
        currentCheckoutDateIso="2026-12-20"
        currentCheckoutDisplay="20 Dec 2026"
        currency="INR"
        guestName="Asha"
        propertyName="Sea View Villa"
        onExtended={onExtended}
      />,
    );

    fireEvent.click(screen.getByTestId('extend-stay-trigger'));
    fireEvent.change(screen.getByTestId('extend-stay-date-input'), { target: { value: '2026-12-21' } });
    await settle();

    fireEvent.click(screen.getByTestId('extend-stay-pay-btn'));
    await settle();
    await settle();

    expect(onExtended).not.toHaveBeenCalled();
    expect(screen.queryByTestId('extend-stay-success')).toBeNull();
    const alert = screen.getByTestId('extend-stay-pay-error');
    expect(alert).toHaveAttribute('role', 'alert');
    expect(alert.textContent).toContain('Those extra nights are no longer available for this room.');
    expect(alert.textContent).toMatch(/host has been alerted|refund/i);
    expect(alert.textContent).not.toMatch(/confirming your extension/i);

    delete (window as unknown as { Razorpay?: unknown }).Razorpay;
  });
});
