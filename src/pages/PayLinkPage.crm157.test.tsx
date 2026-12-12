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

describe('PayLinkPage stay add-on upsell offer & receipt (CRM-157)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('displays upsell item title, quantity, and stay reference clearly above Pay Now button', async () => {
    mockGetPayLink.mockResolvedValueOnce({
      bookingId: 501,
      propertyName: 'Palm Villa',
      listingName: 'Garden Suite',
      checkIn: '2026-12-20',
      checkOut: '2026-12-22',
      nights: 2,
      guestFirstName: 'Asha',
      hostName: 'Palm Villa',
      amountDueInr: 3000,
      currency: 'INR',
      mode: 'RAZORPAY',
      alreadyPaid: false,
      upgradeTitle: 'Airport Pickup',
      upsellQuantity: 2,
      isAddOnUpsell: true,
    });

    render(
      <MemoryRouter initialEntries={['/pay/tok_addon_88']}>
        <Routes>
          <Route path="/pay/:token" element={<PayLinkPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const card = await screen.findByTestId('pay-link-upsell-details');
    expect(card.textContent).toContain('Airport Pickup');
    expect(card.textContent).toContain('Qty: 2');
    expect(card.textContent).toContain('Booking #501');
    expect(screen.getByTestId('pay-link-razorpay-pay')).toBeTruthy();
  });

  it('renders a confirmed upsell receipt state when the add-on upsell is already paid', async () => {
    mockGetPayLink.mockResolvedValueOnce({
      bookingId: 501,
      propertyName: 'Palm Villa',
      listingName: 'Garden Suite',
      checkIn: '2026-12-20',
      checkOut: '2026-12-22',
      nights: 2,
      guestFirstName: 'Asha',
      hostName: 'Palm Villa',
      amountDueInr: 0,
      currency: 'INR',
      mode: 'NONE',
      alreadyPaid: true,
      upgradeTitle: 'Airport Pickup',
      upsellQuantity: 2,
      isAddOnUpsell: true,
    });

    render(
      <MemoryRouter initialEntries={['/pay/tok_addon_88']}>
        <Routes>
          <Route path="/pay/:token" element={<PayLinkPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const receipt = await screen.findByTestId('pay-link-upsell-receipt');
    expect(receipt.textContent).toContain('Airport Pickup');
    expect(receipt.textContent).toContain('Confirmed');
    expect(receipt.textContent).toContain('Booking #501');
  });
});
