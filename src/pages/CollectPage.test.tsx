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
});
