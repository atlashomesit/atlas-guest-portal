import { render, screen } from '@testing-library/react';
import { settle } from '@/test/settle';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PayBatchPage from './PayBatchPage';
import * as collect from '../api/collect';

vi.mock('../components/SEO', () => ({ default: () => null }));
vi.mock('../api/collect', () => ({ getCollect: vi.fn(), createCollectOrder: vi.fn(), verifyCollect: vi.fn(), reportCollectUpi: vi.fn() }));

const host = { hostName: 'Sea View', mode: 'UPI_QR' };

const open = (path: string) =>
  render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/pay-batch/:token" element={<PayBatchPage />} />
        </Routes>
      </MemoryRouter>
  );

describe('combined payment page', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows each stay and the combined total', async () => {
    vi.mocked(collect.getCollect).mockResolvedValue({
      ...host, payerName: 'Acme Travel', totalInr: 7000, alreadyPaid: false,
      items: [
        { bookingId: 1, guestFirstName: 'Ravi', listingName: 'Room 1', checkIn: '2026-12-01', checkOut: '2026-12-02', amountInr: 4000 },
        { bookingId: 2, guestFirstName: 'Meena', listingName: 'Room 2', checkIn: '2026-12-01', checkOut: '2026-12-02', amountInr: 3000 },
      ],
    });
    open('/pay-batch/tok');
    await settle();
    expect((screen.getByTestId('pay-batch-total')).textContent).toBe('₹7,000');
    expect(screen.getByTestId('collect-pay').textContent).toBe('Pay ₹7,000');
  });

  it('shows an error without calling getCollect when token is missing', async () => {
    render(
      <MemoryRouter initialEntries={['/pay-batch']}>
        <Routes>
          <Route path="/pay-batch" element={<PayBatchPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();
    expect(collect.getCollect).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/invalid/i);
  });
});
