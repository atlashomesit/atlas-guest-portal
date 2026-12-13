import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import DirectBookingTrustCallout from './DirectBookingTrustCallout';

describe('DirectBookingTrustCallout (GUEST-145)', () => {
  it('shows ₹0 OTA fee and verified direct discount without fabricated OTA quotes', () => {
    render(
      <DirectBookingTrustCallout
        allInTotalLabel="₹8,200"
        directDiscountLabel="Host direct discount saves ₹820 on this stay"
      />,
    );
    expect(screen.getByTestId('direct-booking-trust-callout')).toBeInTheDocument();
    expect(screen.getByTestId('direct-booking-ota-fee-line')).toHaveTextContent('₹0 OTA guest service fee');
    expect(screen.getByTestId('direct-booking-discount-line')).toHaveTextContent('₹820');
    expect(screen.getByText(/never show estimated OTA prices/i)).toBeInTheDocument();
    expect(screen.queryByText(/Airbnb/i)).not.toBeInTheDocument();
  });

  it('omits discount line when none applied', () => {
    render(<DirectBookingTrustCallout allInTotalLabel="₹5,000" />);
    expect(screen.queryByTestId('direct-booking-discount-line')).toBeNull();
  });

  it('uses break-words and full width for clean 393px checkout summary layout', () => {
    render(
      <div style={{ width: '361px' }}>
        <DirectBookingTrustCallout
          allInTotalLabel="₹12,450"
          directDiscountLabel="Direct booking discount — saves ₹1,245 on this stay"
        />
      </div>,
    );
    const card = screen.getByTestId('direct-booking-trust-callout');
    expect(card.className).toContain('w-full');
    expect(card.className).toContain('min-w-0');
    expect(card.className).toContain('break-words');
  });
});