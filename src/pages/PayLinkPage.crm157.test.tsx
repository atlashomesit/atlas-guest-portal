import { settle } from '@/test/settle';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import PayLinkPage from './PayLinkPage';

const mockGetPayLink = vi.fn();
const mockCreatePayLinkOrder = vi.fn();
const mockVerifyPayLinkPayment = vi.fn();
const mockOpenPayLinkCheckout = vi.fn();

vi.mock('../api/payLink', async () => {
  const actual = await vi.importActual<typeof import('../api/payLink')>('../api/payLink');
  return {
    ...actual,
    getPayLink: (...args: unknown[]) => mockGetPayLink(...args),
    createPayLinkOrder: (...args: unknown[]) => mockCreatePayLinkOrder(...args),
    verifyPayLinkPayment: (...args: unknown[]) => mockVerifyPayLinkPayment(...args),
  };
});

vi.mock('../utils/payLinkCheckout', async () => {
  const actual = await vi.importActual<typeof import('../utils/payLinkCheckout')>('../utils/payLinkCheckout');
  return {
    ...actual,
    openPayLinkCheckout: (...args: unknown[]) => mockOpenPayLinkCheckout(...args),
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

    const card = (await settle(), screen.getByTestId('pay-link-upsell-details'));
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

    const receipt = (await settle(), screen.getByTestId('pay-link-upsell-receipt'));
    expect(receipt.textContent).toContain('Airport Pickup');
    expect(receipt.textContent).toContain('Confirmed');
    expect(receipt.textContent).toContain('Booking #501');
  });

  it('live Razorpay checkout verify callback reads fresh summary (not stale null) and shows confirmed upsell receipt without navigating away', async () => {
    mockGetPayLink.mockResolvedValueOnce({
      bookingId: 501,
      propertyName: 'Palm Villa',
      listingName: 'Garden Suite',
      checkIn: '2026-12-20',
      checkOut: '2026-12-22',
      nights: 2,
      guestFirstName: 'Asha',
      hostName: 'Palm Villa',
      amountDueInr: 1500,
      currency: 'INR',
      mode: 'RAZORPAY',
      alreadyPaid: false,
      upgradeTitle: 'Airport Pickup',
      upsellQuantity: 2,
      isAddOnUpsell: true,
    });
    mockCreatePayLinkOrder.mockResolvedValueOnce({
      bookingId: 501,
      mode: 'RAZORPAY',
      razorpayOrderId: 'order_upsell_501',
      razorpayKeyId: 'rzp_test_key',
      amountPaise: 150000,
    });
    mockOpenPayLinkCheckout.mockResolvedValueOnce({
      razorpayOrderId: 'order_upsell_501',
      razorpayPaymentId: 'pay_upsell_501',
      razorpaySignature: 'sig_upsell_501',
    });
    mockVerifyPayLinkPayment.mockResolvedValueOnce({
      bookingId: 501,
      bookingToken: 'tok_booking_501',
      paid: true,
    });

    render(
      <MemoryRouter initialEntries={['/pay/tok_addon_live']}>
        <Routes>
          <Route path="/pay/:token" element={<PayLinkPage />} />
          <Route path="/booking/:id" element={<div data-testid="booking-nav-target">Navigated Away</div>} />
        </Routes>
      </MemoryRouter>,
    );

    const payBtn = (await settle(), screen.getByTestId('pay-link-razorpay-pay'));
    fireEvent.click(payBtn);

    const receipt = (await settle(), screen.getByTestId('pay-link-upsell-receipt'));
    expect(receipt.textContent).toContain('Airport Pickup');
    expect(receipt.textContent).toContain('Qty: 2');
    expect(receipt.textContent).toContain('Booking #501');
    expect(screen.queryByTestId('booking-nav-target')).toBeNull();
    expect(mockVerifyPayLinkPayment).toHaveBeenCalledTimes(1);
  });
});
