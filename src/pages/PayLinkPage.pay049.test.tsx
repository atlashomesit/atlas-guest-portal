import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { settle } from '@/test/settle';
import { MemoryRouter, Route, Routes, useSearchParams } from 'react-router-dom';
import PayLinkPage from './PayLinkPage';

const getPayLinkMock = vi.fn();
const createPayLinkOrderMock = vi.fn();
const verifyPayLinkPaymentMock = vi.fn();

vi.mock('../api/payLink', () => ({
  getPayLink: (...args: unknown[]) => getPayLinkMock(...args),
  createPayLinkOrder: (...args: unknown[]) => createPayLinkOrderMock(...args),
  verifyPayLinkPayment: (...args: unknown[]) => verifyPayLinkPaymentMock(...args),
  PayLinkError: class PayLinkError extends Error {
    constructor(message: string, public readonly status: number) {
      super(message);
    }
  },
}));

vi.mock('../utils/payLinkCheckout', () => ({
  openPayLinkCheckout: vi.fn(),
  PayLinkCheckoutError: class PayLinkCheckoutError extends Error {
    constructor(message: string, public readonly code: string) {
      super(message);
    }
  },
}));

vi.mock('../components/SEO', () => ({
  default: () => null,
}));

function renderPayLink() {
  return render(
    <MemoryRouter initialEntries={['/pay/tok-049']}>
      <Routes>
        <Route path="/pay/:token" element={<PayLinkPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('PayLinkPage — PAY-049 partial payments & expiry countdown', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders expiry countdown, partial progress, validates min/max, and submits chosen partial amount', async () => {
    const expiresAtUtc = new Date(Date.now() + 2 * 3600 * 1000 + 15 * 60 * 1000).toISOString();
    getPayLinkMock.mockResolvedValue({
      bookingId: 49,
      propertyName: 'Villa Sol',
      listingName: 'Pool Villa',
      checkIn: '2026-12-01',
      checkOut: '2026-12-04',
      nights: 3,
      guestFirstName: 'Asha',
      hostName: 'Villa Sol',
      amountDueInr: 12000,
      currency: 'INR',
      mode: 'RAZORPAY',
      alreadyPaid: false,
      expiresAtUtc,
      allowPartialPayments: true,
      minPartialAmountInr: 2000,
      totalAmountInr: 20000,
      paidSoFarInr: 8000,
      remainingInr: 12000,
    });
    createPayLinkOrderMock.mockResolvedValue({
      mode: 'RAZORPAY',
      bookingId: 49,
      amountInr: 5000,
      paymentUrl: null,
    });

    renderPayLink();
    await settle();

    expect(screen.getByTestId('pay-link-expiry')).toHaveTextContent(/Link expires in/i);
    expect(screen.getByTestId('pay-link-partial-progress')).toHaveTextContent(/Paid so far/i);

    const input = screen.getByTestId('pay-link-partial-amount-input') as HTMLInputElement;
    expect(input.value).toBe('12000');

    // Below minimum
    fireEvent.change(input, { target: { value: '500' } });
    expect(screen.getByTestId('pay-link-partial-error')).toHaveTextContent(/Minimum partial payment/i);
    expect(screen.getByTestId('pay-link-razorpay-pay')).toBeDisabled();

    // Above remaining
    fireEvent.change(input, { target: { value: '15000' } });
    expect(screen.getByTestId('pay-link-partial-error')).toHaveTextContent(/cannot exceed remaining/i);

    // Quick-tap Pay remaining resets to 12000
    fireEvent.click(screen.getByTestId('pay-link-pay-remaining'));
    expect(input.value).toBe('12000');
    expect(screen.queryByTestId('pay-link-partial-error')).toBeNull();

    // Enter valid partial amount 5000 and click pay
    fireEvent.change(input, { target: { value: '5000' } });
    fireEvent.click(screen.getByTestId('pay-link-razorpay-pay'));

    await settle();
    expect(createPayLinkOrderMock).toHaveBeenCalledWith('tok-049', null, 5000);
  });

  it('blocks payment when link is expired', async () => {
    getPayLinkMock.mockResolvedValue({
      bookingId: 49,
      propertyName: 'Villa Sol',
      listingName: 'Pool Villa',
      checkIn: '2026-12-01',
      checkOut: '2026-12-04',
      nights: 3,
      guestFirstName: 'Asha',
      hostName: 'Villa Sol',
      amountDueInr: 12000,
      currency: 'INR',
      mode: 'RAZORPAY',
      alreadyPaid: false,
      expiresAtUtc: new Date(Date.now() - 60_000).toISOString(),
      allowPartialPayments: true,
      minPartialAmountInr: 2000,
    });

    renderPayLink();
    await settle();

    expect(screen.getByTestId('pay-link-expired')).toHaveTextContent(/expired/i);
    expect(screen.queryByTestId('pay-link-razorpay-pay')).toBeNull();
    expect(screen.queryByTestId('pay-link-partial-section')).toBeNull();
  });

  it('hides full-amount instant UPI card when guest changes to a partial amount', async () => {
    getPayLinkMock.mockResolvedValue({
      bookingId: 49,
      propertyName: 'Villa Sol',
      listingName: 'Pool Villa',
      checkIn: '2026-12-01',
      checkOut: '2026-12-04',
      nights: 3,
      guestFirstName: 'Asha',
      hostName: 'Villa Sol',
      amountDueInr: 12000,
      currency: 'INR',
      mode: 'RAZORPAY',
      alreadyPaid: false,
      allowPartialPayments: true,
      minPartialAmountInr: 2000,
      totalAmountInr: 12000,
      paidSoFarInr: 0,
      remainingInr: 12000,
      upiIntentUrl: 'upi://pay?pa=host@upi&am=12000',
      qrImageUrl: 'https://example.com/qr-12000.png',
    });

    renderPayLink();
    await settle();

    // Full balance: instant UPI card is shown
    expect(screen.getByTestId('pay-link-mobile-upi-card')).toBeInTheDocument();
    expect(screen.getByTestId('pay-link-mobile-upi-intent')).toHaveAttribute(
      'href',
      'upi://pay?pa=host@upi&am=12000',
    );

    // Guest switches to partial amount 5000: full-amount UPI link/QR must hide so it cannot overcharge
    const input = screen.getByTestId('pay-link-partial-amount-input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '5000' } });
    expect(screen.queryByTestId('pay-link-mobile-upi-card')).toBeNull();

    // Invalid partial amount: stays hidden
    fireEvent.change(input, { target: { value: '500' } });
    expect(screen.queryByTestId('pay-link-mobile-upi-card')).toBeNull();

    // Reset to full balance: instant UPI card reappears
    fireEvent.click(screen.getByTestId('pay-link-pay-remaining'));
    expect(screen.getByTestId('pay-link-mobile-upi-card')).toBeInTheDocument();
  });

  it('clears stale summary and error state when instalmentId query param changes', async () => {
    let resolveSecond!: (value: unknown) => void;
    getPayLinkMock
      .mockResolvedValueOnce({
        bookingId: 49,
        propertyName: 'Villa Sol',
        listingName: 'Instalment 1',
        checkIn: '2026-12-01',
        checkOut: '2026-12-04',
        nights: 3,
        guestFirstName: 'Asha',
        hostName: 'Villa Sol',
        amountDueInr: 4000,
        currency: 'INR',
        mode: 'RAZORPAY',
        alreadyPaid: false,
      })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve;
          }),
      );

    const Switcher = () => {
      const [, setSearch] = useSearchParams();
      return (
        <button type="button" onClick={() => setSearch({ instalmentId: '2' })} data-testid="switch-instalment">
          Switch
        </button>
      );
    };

    render(
      <MemoryRouter initialEntries={['/pay/tok-049?instalmentId=1']}>
        <Switcher />
        <Routes>
          <Route path="/pay/:token" element={<PayLinkPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();
    expect(screen.getByTestId('pay-link-summary')).toHaveTextContent('Instalment 1');

    fireEvent.click(screen.getByTestId('switch-instalment'));

    // While instalment 2 is loading, instalment 1 must NOT remain visible
    expect(screen.queryByTestId('pay-link-summary')).toBeNull();
    expect(screen.getByTestId('pay-link-loading')).toBeInTheDocument();

    resolveSecond({
      bookingId: 49,
      propertyName: 'Villa Sol',
      listingName: 'Instalment 2',
      checkIn: '2026-12-01',
      checkOut: '2026-12-04',
      nights: 3,
      guestFirstName: 'Asha',
      hostName: 'Villa Sol',
      amountDueInr: 8000,
      currency: 'INR',
      mode: 'RAZORPAY',
      alreadyPaid: false,
    });
    await settle();
    expect(screen.getByTestId('pay-link-summary')).toHaveTextContent('Instalment 2');
  });

  it('reads amountPaidInr from API summary DTO so partial progress reflects true paid amount instead of 0%', async () => {
    getPayLinkMock.mockResolvedValue({
      bookingId: 50,
      propertyName: 'Villa Sol',
      listingName: 'Pool Villa',
      checkIn: '2026-12-01',
      checkOut: '2026-12-04',
      nights: 3,
      guestFirstName: 'Asha',
      hostName: 'Villa Sol',
      amountDueInr: 6000,
      currency: 'INR',
      mode: 'RAZORPAY',
      alreadyPaid: false,
      allowPartialPayments: true,
      minPartialAmountInr: 1000,
      totalAmountInr: 12000,
      amountPaidInr: 6000,
    });

    renderPayLink();
    await settle();

    const progress = screen.getByTestId('pay-link-partial-progress');
    expect(progress).toHaveTextContent('6,000');
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '50');
  });

  it('STAY-016: hides room payment progress bar on OTA-prepaid and add-on upsell pay links', async () => {
    getPayLinkMock.mockResolvedValue({
      bookingId: 51,
      propertyName: 'Villa Sol',
      listingName: 'Pool Villa',
      checkIn: '2026-12-01',
      checkOut: '2026-12-04',
      nights: 3,
      guestFirstName: 'Asha',
      hostName: 'Villa Sol',
      amountDueInr: 500,
      currency: 'INR',
      mode: 'RAZORPAY',
      alreadyPaid: false,
      isOtaPrepaid: true,
      isAddOnUpsell: true,
      upgradeTitle: 'Early check-in',
      upsellQuantity: 1,
      totalAmountInr: 500,
      amountPaidInr: 0,
    });

    renderPayLink();
    await settle();

    expect(screen.getByTestId('pay-link-upsell-details')).toHaveTextContent('Early check-in');
    expect(screen.queryByTestId('pay-link-partial-progress')).toBeNull();
    expect(screen.getByTestId('pay-link-amount')).toHaveTextContent('500');
  });
});
