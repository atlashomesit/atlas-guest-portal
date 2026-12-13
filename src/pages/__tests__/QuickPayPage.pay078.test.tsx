import { settle } from '@/test/settle';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import QuickPayPage from '../QuickPayPage';

const openPayLinkCheckout = vi.hoisted(() => vi.fn());

vi.mock('../../utils/payLinkCheckout', () => ({
  openPayLinkCheckout,
  PayLinkCheckoutError: class PayLinkCheckoutError extends Error {
    code = 'DISMISSED';
  },
}));

vi.mock('../../components/SEO', () => ({
  default: () => null,
}));

function renderQuickPay(code = 'WEEKEND-VILLA') {
  return render(
    <MemoryRouter initialEntries={[`/quick-pay/${code}`]}>
      <Routes>
        <Route path="/quick-pay/:packageCode" element={<QuickPayPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('QuickPayPage — PAY-078', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('loads server-fixed package price, runs Razorpay order + verify, and renders confirmed receipt', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/guest/quick-pay/WEEKEND-VILLA')) {
        return new Response(
          JSON.stringify({
            packageCode: 'WEEKEND-VILLA',
            title: '2N Weekend Villa Escape',
            fixedAmountInr: 12000,
            currency: 'INR',
            datesRequired: false,
            propertyName: 'Cedar Valley Homestay',
            mode: 'RAZORPAY',
            razorpayKeyId: 'stub_key_78',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/guest/quick-pay/WEEKEND-VILLA/order')) {
        return new Response(
          JSON.stringify({
            mode: 'RAZORPAY',
            paymentId: 7801,
            orderId: 'order_qp_78',
            keyId: 'stub_key_78',
            amountPaise: 1200000,
            amountInr: 12000,
            currency: 'INR',
            title: '2N Weekend Villa Escape',
            propertyName: 'Cedar Valley Homestay',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/guest/quick-pay/WEEKEND-VILLA/verify')) {
        return new Response(
          JSON.stringify({
            verified: true,
            paymentId: 7801,
            amountInr: 12000,
            title: '2N Weekend Villa Escape',
            razorpayPaymentId: 'pay_qp_verified_78',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    });

    openPayLinkCheckout.mockResolvedValueOnce({
      razorpay_order_id: 'order_qp_78',
      razorpay_payment_id: 'pay_qp_verified_78',
      razorpay_signature: 'sig_ok',
    });

    renderQuickPay('WEEKEND-VILLA');

    expect((await settle(), screen.getByTestId('quick-pay-title'))).toHaveTextContent('2N Weekend Villa Escape');
    expect(screen.getByTestId('quick-pay-fixed-amount')).toHaveTextContent('12,000');

    fireEvent.change(screen.getByTestId('quick-pay-name'), { target: { value: 'Aarav Mehta' } });
    fireEvent.change(screen.getByTestId('quick-pay-phone'), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByTestId('quick-pay-submit-btn'));

    expect((await settle(), screen.getByTestId('quick-pay-receipt'))).toHaveTextContent('Payment confirmed');
    expect(screen.getByTestId('quick-pay-receipt')).toHaveTextContent('pay_qp_verified_78');
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it('supports UPI QR quick-pay mode and reports payment honestly as pending host confirmation', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/guest/quick-pay/DAY-PASS')) {
        return new Response(
          JSON.stringify({
            packageCode: 'DAY-PASS',
            title: 'Pool & Lunch Day Pass',
            fixedAmountInr: 1500,
            currency: 'INR',
            datesRequired: false,
            propertyName: 'Cedar Valley Homestay',
            mode: 'UPI_QR',
            upiVpa: 'cedar@upi',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/guest/quick-pay/DAY-PASS/order')) {
        return new Response(
          JSON.stringify({
            mode: 'UPI_QR',
            paymentId: 7802,
            amountInr: 1500,
            upiUri: 'upi://pay?pa=cedar@upi&am=1500',
            upiVpa: 'cedar@upi',
            payeeName: 'Cedar Valley Homestay',
            txnRef: 'QP-7802',
            qrCodeUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/guest/quick-pay/DAY-PASS/upi-confirm')) {
        return new Response(
          JSON.stringify({
            reported: true,
            status: 'pending',
            paymentId: 7802,
            message: 'Host notified — stays pending until host confirms receipt.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    });

    renderQuickPay('DAY-PASS');

    expect((await settle(), screen.getByTestId('quick-pay-title'))).toHaveTextContent('Pool & Lunch Day Pass');
    fireEvent.change(screen.getByTestId('quick-pay-name'), { target: { value: 'Neha Singh' } });
    fireEvent.change(screen.getByTestId('quick-pay-phone'), { target: { value: '9123456789' } });
    fireEvent.click(screen.getByTestId('quick-pay-submit-btn'));

    expect((await settle(), screen.getByTestId('quick-pay-upi-panel'))).toBeInTheDocument();
    expect(screen.getByTestId('quick-pay-upi-vpa')).toHaveTextContent('cedar@upi');

    fireEvent.click(screen.getByTestId('quick-pay-upi-confirm-btn'));
    await settle();
      expect(screen.getByTestId('quick-pay-upi-confirmed')).toHaveTextContent('pending until host confirms');
    ;
  });
});
