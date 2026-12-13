import { fireEvent, render, screen } from '@testing-library/react';
import { settle } from '@/test/settle';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CollectPage from './CollectPage';
import * as collect from '../api/collect';

vi.mock('../components/SEO', () => ({ default: () => null }));
vi.mock('../api/collect', () => ({ getCollect: vi.fn(), createCollectOrder: vi.fn(), verifyCollect: vi.fn(), reportCollectUpi: vi.fn() }));

const host = { hostName: 'Sea View', mode: 'UPI_QR' };

const open = (path: string) =>
  render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/collect/:slug" element={<CollectPage />} />
        </Routes>
      </MemoryRouter>
  );

describe('hosted payment pages', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sends the chosen tier and no amount', async () => {
    vi.mocked(collect.getCollect).mockResolvedValue({
      ...host, title: 'Wedding block', amounts: [{ label: 'One room', amountInr: 5000 }, { label: 'Two rooms', amountInr: 9000 }],
    });
    vi.mocked(collect.createCollectOrder).mockResolvedValue({ mode: 'UPI_QR', amountInr: 9000, receiptNumber: 'PG-1', reference: 'PG-1', upiUri: 'upi://pay?pa=a@b', upiVpa: 'a@b' });
    open('/collect/abc');
    await settle();
    fireEvent.click(screen.getByText('Two rooms'));
    fireEvent.click(screen.getByTestId('collect-pay'));
    expect(screen.getByText('Enter your name.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Asha' } });
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByTestId('collect-pay'));
    await settle();
      expect(collect.createCollectOrder).toHaveBeenCalledWith('collect', 'abc', { name: 'Asha', phone: '9876543210', email: null, amountIndex: 1 });
  });

  it('BKG-003: hides checkout form when no amounts are configured', async () => {
    vi.mocked(collect.getCollect).mockResolvedValue({
      ...host, title: 'Empty page', amounts: [],
    });
    open('/collect/empty');
    await settle();
    expect(screen.getByTestId('collect-no-amounts')).toBeTruthy();
    expect(screen.queryByTestId('collect-pay')).toBeNull();
  });

  it('BKG-003: disables Check payment again while verifyCollect is in flight', async () => {
    const payLinkCheckout = await import('../utils/payLinkCheckout');
    vi.spyOn(payLinkCheckout, 'openPayLinkCheckout').mockResolvedValue({
      razorpay_order_id: 'ord_1',
      razorpay_payment_id: 'pay_1',
      razorpay_signature: 'sig_1',
    });
    vi.mocked(collect.getCollect).mockResolvedValue({
      hostName: 'Sea View', mode: 'RAZORPAY', title: 'Deposit', amounts: [{ label: 'Deposit', amountInr: 1000 }],
    });
    vi.mocked(collect.createCollectOrder).mockResolvedValue({
      mode: 'RAZORPAY', amountInr: 1000, receiptNumber: 'PG-2', reference: 'PG-2',
      razorpayOrderId: 'ord_1', razorpayKeyId: 'rzp_test_1', amountPaise: 100000,
    });

    let resolveSecond!: (v: { receiptNumber: string }) => void;
    vi.mocked(collect.verifyCollect)
      .mockRejectedValueOnce(new Error('Temporary network error'))
      .mockImplementationOnce(() => new Promise((res) => { resolveSecond = res; }));

    open('/collect/abc');
    await settle();
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Asha' } });
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '9876543210' } });
    fireEvent.click(screen.getByTestId('collect-pay'));
    await settle();
    await settle();

    const retryBtn = screen.getByTestId('collect-check-again') as HTMLButtonElement;
    fireEvent.click(retryBtn);
    expect(retryBtn.disabled).toBe(true);
    fireEvent.click(retryBtn);
    expect(collect.verifyCollect).toHaveBeenCalledTimes(2);

    resolveSecond({ receiptNumber: 'PG-2' });
    await settle();
    expect(screen.getByTestId('collect-done')).toBeTruthy();
  });
});
