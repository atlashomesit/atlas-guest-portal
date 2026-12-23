import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import RefundDetailsPage from '@/pages/RefundDetailsPage';
import { settle } from '@/test/settle';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('PAY-085 refund details page', () => {
  it('names the host, keeps the safety words, and says why a used link fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) =>
      init?.method === 'POST' ? json({ error: 'LINK_USED' }, 409) : json({ hostName: 'Asha Stays', submitted: false }));
    render(
      <MemoryRouter initialEntries={['/refund/abc']}>
        <Routes>
          <Route path="/refund/:token" element={<RefundDetailsPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();
    expect(screen.getByText(/Asha Stays will pay you from their own bank/)).toHaveTextContent(
      'deleted after 30 days. We never ask for a PIN, password or OTP.',
    );
    fireEvent.change(screen.getByTestId('refund-upiId'), { target: { value: 'a@upi' } });
    fireEvent.click(screen.getByTestId('refund-submit'));
    await settle();
    expect(screen.getByRole('alert')).toHaveTextContent('already been used or has expired');
  });
});
