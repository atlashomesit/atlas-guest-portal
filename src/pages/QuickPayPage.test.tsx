/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { settle } from '@/test/settle';
import QuickPayPage from './QuickPayPage';

vi.mock('../components/SEO', () => ({ default: () => null }));

describe('QuickPayPage (BKG-005)', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          packageCode: 'PKG1',
          title: 'Weekend Getaway',
          fixedAmountInr: 4500,
          currency: 'INR',
          datesRequired: true,
          propertyName: 'Sea Breeze',
          mode: 'RAZORPAY',
        }),
      })),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('rejects check-out date on or before check-in date before creating an order', async () => {
    render(
      <MemoryRouter initialEntries={['/quick-pay/PKG1']}>
        <Routes>
          <Route path="/quick-pay/:packageCode" element={<QuickPayPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    fireEvent.change(screen.getByTestId('quick-pay-name'), { target: { value: 'Asha Rao' } });
    fireEvent.change(screen.getByTestId('quick-pay-phone'), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByTestId('quick-pay-checkin'), { target: { value: '2027-05-10' } });
    fireEvent.change(screen.getByTestId('quick-pay-checkout'), { target: { value: '2027-05-10' } });

    expect(screen.getByTestId('quick-pay-checkout').getAttribute('min')).toBe('2027-05-10');

    fireEvent.click(screen.getByTestId('quick-pay-submit-btn'));
    await settle();

    expect(screen.getByTestId('quick-pay-error').textContent).toMatch(/after check-in/i);
    expect(fetch).toHaveBeenCalledTimes(1); // only GET package info, no POST /order
  });
});
