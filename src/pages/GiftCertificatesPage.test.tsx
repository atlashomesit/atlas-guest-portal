import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { settle } from '@/test/settle';
import { _setTenantContextForTests as setTenantContext } from '@/tenant/tenantContext';
import GiftCertificatesPage from './GiftCertificatesPage';

describe('GiftCertificatesPage', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    setTenantContext({
      name: 'Hillside B&B',
      slug: 'hillside-bnb',
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    setTenantContext(null);
    delete (window as unknown as { Razorpay?: unknown }).Razorpay;
    vi.unstubAllGlobals();
  });

  it('shows honest unavailable notice and renders no purchase form when onlinePurchaseEnabled is false', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      expect(url).toContain('/api/public/gift-certificates/config');
      return new Response(
        JSON.stringify({
          tenantSlug: 'hillside-bnb',
          tenantName: 'Hillside B&B',
          onlinePurchaseEnabled: false,
          allowedAmounts: [2500, 5000],
          currency: 'INR',
          unavailableReason: 'Online payments are not enabled for this host yet. Please ask the host.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<GiftCertificatesPage />);
    await settle();

    const notice = screen.getByTestId('gift-certificates-unavailable');
    expect(notice.textContent).toContain('Online payments are not enabled for this host yet.');
    expect(screen.queryByTestId('gift-pay-btn')).toBeNull();
    expect(screen.queryByLabelText(/recipient email/i)).toBeNull();
  });

  it('shows honest error alert and never displays a certificate code when /orders returns 503', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/public/gift-certificates/config')) {
        return new Response(
          JSON.stringify({
            tenantSlug: 'hillside-bnb',
            tenantName: 'Hillside B&B',
            onlinePurchaseEnabled: true,
            allowedAmounts: [2500, 5000],
            currency: 'INR',
            unavailableReason: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/public/gift-certificates/orders')) {
        return new Response(
          JSON.stringify({
            error: 'online_payment_not_configured',
            message: 'Online gift certificate payments are not enabled for this host yet.',
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<GiftCertificatesPage />);
    await settle();

    fireEvent.change(screen.getByLabelText(/recipient name/i), { target: { value: 'Asha' } });
    fireEvent.change(screen.getByLabelText(/recipient email/i), { target: { value: 'asha@example.com' } });
    fireEvent.click(screen.getByTestId('gift-pay-btn'));
    await settle();

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('not enabled');
    expect(screen.queryByTestId('gift-certificate-confirmation')).toBeNull();
    expect(screen.queryByText(/GIFT-/i)).toBeNull();
  });

  it('shows honest error alert and never displays a certificate code when /verify returns 400', async () => {
    (window as unknown as { Razorpay: unknown }).Razorpay = class MockRazorpay {
      private opts: Record<string, unknown>;
      constructor(opts: Record<string, unknown>) {
        this.opts = opts;
      }
      open() {
        const handler = this.opts.handler as (p: Record<string, string>) => Promise<void>;
        void handler({
          razorpay_order_id: 'order_bad',
          razorpay_payment_id: 'pay_bad',
          razorpay_signature: 'bad_sig',
        });
      }
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/public/gift-certificates/config')) {
        return new Response(
          JSON.stringify({
            tenantSlug: 'hillside-bnb',
            tenantName: 'Hillside B&B',
            onlinePurchaseEnabled: true,
            allowedAmounts: [2500, 5000],
            currency: 'INR',
            unavailableReason: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/public/gift-certificates/orders')) {
        return new Response(
          JSON.stringify({
            orderId: 'order_bad',
            keyId: 'rzp_test_hillside',
            amountPaise: 250000,
            amountInr: 2500,
            currency: 'INR',
            tenantSlug: 'hillside-bnb',
            tenantName: 'Hillside B&B',
            merchantName: 'Hillside B&B',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/public/gift-certificates/verify')) {
        return new Response(
          JSON.stringify({
            error: 'invalid_signature',
            message: 'Payment signature verification failed.',
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<GiftCertificatesPage />);
    await settle();

    fireEvent.change(screen.getByLabelText(/recipient name/i), { target: { value: 'Asha' } });
    fireEvent.change(screen.getByLabelText(/recipient email/i), { target: { value: 'asha@example.com' } });
    fireEvent.click(screen.getByTestId('gift-pay-btn'));
    await settle();

    const alert = screen.getByRole('alert');
    // The server's technical wording stays out of sight; the guest is told, in plain words, that nothing was issued.
    expect(alert.textContent).toContain('no gift certificate was issued');
    expect(alert.textContent).not.toMatch(/signature|invalid_signature/i);
    expect(screen.queryByTestId('gift-certificate-confirmation')).toBeNull();
    expect(screen.queryByText(/GIFT-/i)).toBeNull();
  });

  it('renders accessible touch-friendly controls from server allowedAmounts at 393px mobile width', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          tenantSlug: 'hillside-bnb',
          tenantName: 'Hillside B&B',
          onlinePurchaseEnabled: true,
          allowedAmounts: [3000, 7500],
          currency: 'INR',
          unavailableReason: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<GiftCertificatesPage />);
    await settle();

    expect(screen.getByTestId('gift-amount-3000')).toBeTruthy();
    expect(screen.getByTestId('gift-amount-7500')).toBeTruthy();
    expect(screen.queryByTestId('gift-amount-2000')).toBeNull();
    expect(screen.getByLabelText(/recipient name/i)).toBeTruthy();
    expect(screen.getByLabelText(/recipient email/i)).toBeTruthy();
    const payBtn = screen.getByTestId('gift-pay-btn');
    expect(payBtn.className).toContain('min-h-11');
    expect(payBtn.className).toContain('focus-visible:ring-2');
    expect(document.title).toContain('Gift a Stay');
  });

  it('BKG-007: rejects non-positive or invalid amountPaise before opening Razorpay Checkout', async () => {
    const razorpaySpy = vi.fn();
    (window as unknown as { Razorpay: unknown }).Razorpay = razorpaySpy;

    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/public/gift-certificates/config')) {
        return new Response(
          JSON.stringify({
            tenantSlug: 'hillside-bnb',
            tenantName: 'Hillside B&B',
            onlinePurchaseEnabled: true,
            allowedAmounts: [2500],
            currency: 'INR',
            unavailableReason: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/public/gift-certificates/orders')) {
        return new Response(
          JSON.stringify({
            orderId: 'order_zero',
            keyId: 'rzp_test_hillside',
            amountPaise: 0,
            amountInr: 0,
            currency: 'INR',
            tenantSlug: 'hillside-bnb',
            tenantName: 'Hillside B&B',
            merchantName: 'Hillside B&B',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    render(<GiftCertificatesPage />);
    await settle();

    fireEvent.change(screen.getByLabelText(/recipient name/i), { target: { value: 'Asha' } });
    fireEvent.change(screen.getByLabelText(/recipient email/i), { target: { value: 'asha@example.com' } });
    fireEvent.click(screen.getByTestId('gift-pay-btn'));
    await settle();

    expect(screen.getByRole('alert').textContent).toMatch(/could not start/i);
    expect(razorpaySpy).not.toHaveBeenCalled();
  });

  it('PAY-1169: reports payment.failed telemetry to /api/Razorpay/checkout-failure with surface gift-certificates', async () => {
    let failedCb: ((res: unknown) => void) | null = null;
    (window as unknown as { Razorpay: unknown }).Razorpay = class MockRazorpay {
      on(event: string, cb: (res: unknown) => void) {
        if (event === 'payment.failed') failedCb = cb;
      }
      open() {}
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/public/gift-certificates/config')) {
        return new Response(
          JSON.stringify({
            tenantSlug: 'hillside-bnb',
            tenantName: 'Hillside B&B',
            onlinePurchaseEnabled: true,
            allowedAmounts: [2500],
            currency: 'INR',
            unavailableReason: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/public/gift-certificates/orders')) {
        return new Response(
          JSON.stringify({
            orderId: 'order_gc_fail',
            keyId: 'rzp_test_hillside',
            amountPaise: 250000,
            amountInr: 2500,
            currency: 'INR',
            tenantSlug: 'hillside-bnb',
            tenantName: 'Hillside B&B',
            merchantName: 'Hillside B&B',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 200 });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<GiftCertificatesPage />);
    await settle();

    fireEvent.change(screen.getByLabelText(/recipient name/i), { target: { value: 'Asha' } });
    fireEvent.change(screen.getByLabelText(/recipient email/i), { target: { value: 'asha@example.com' } });
    fireEvent.click(screen.getByTestId('gift-pay-btn'));
    await settle();

    expect(failedCb).not.toBeNull();
    failedCb!({
      error: {
        code: 'BAD_REQUEST_ERROR',
        source: 'business',
        reason: 'payment_risk_check_failed',
        description: 'Payment blocked as website does not match registered website(s)',
      },
    });
    await settle();

    const telemetry = fetchMock.mock.calls.find((c) => String(c[0]).includes('/api/Razorpay/checkout-failure'));
    expect(telemetry).toBeDefined();
    expect(JSON.parse(String((telemetry![1] as RequestInit).body))).toMatchObject({
      surface: 'gift-certificates',
      razorpayOrderId: 'order_gc_fail',
      errorReason: 'payment_risk_check_failed',
    });
    expect(screen.getByTestId('gift-certificates-error').textContent).toMatch(/quick payment pop-up is temporarily unavailable/i);
  });
});
