import { settle } from '@/test/settle';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import PayLinkPage from './PayLinkPage';

const mockGetPayLink = vi.fn();

vi.mock('../api/payLink', async () => {
  const actual = await vi.importActual<typeof import('../api/payLink')>('../api/payLink');
  return {
    ...actual,
    getPayLink: (...args: unknown[]) => mockGetPayLink(...args),
  };
});

describe('PayLinkPage mobile UPI intent & Dynamic QR fallback (CRM-149)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders 1-tap UPI app intent link and scannable Dynamic QR image when present on PayLinkSummary', async () => {
    mockGetPayLink.mockResolvedValueOnce({
      bookingId: 777,
      propertyName: 'Hillside Retreat',
      listingName: 'Forest Pool Villa',
      checkIn: '2026-12-20',
      checkOut: '2026-12-22',
      nights: 2,
      guestFirstName: 'Ananya',
      hostName: 'Hillside Retreat',
      amountDueInr: 12600,
      currency: 'INR',
      mode: 'RAZORPAY',
      alreadyPaid: false,
      qrCodeId: 'qr_crm_777',
      qrImageUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      upiIntentUrl: 'upi://pay?pa=atlas@razorpay&pn=Hillside&am=12600.00&cu=INR',
    });

    render(
      <MemoryRouter initialEntries={['/pay/tok_crm_777']}>
        <Routes>
          <Route path="/pay/:token" element={<PayLinkPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const upiBtn = (await settle(), screen.getByTestId('pay-link-mobile-upi-intent'));
    expect(upiBtn).toHaveAttribute('href', 'upi://pay?pa=atlas@razorpay&pn=Hillside&am=12600.00&cu=INR');
    const qrImg = screen.getByTestId('pay-link-dynamic-qr-image');
    expect(qrImg).toHaveAttribute('src', 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=');
  });
});
