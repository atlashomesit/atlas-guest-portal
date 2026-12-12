/**
 * @vitest-environment jsdom
 *
 * MRP-108: DirectSavingRow renders honest live connected-OTA comparison rows
 * (`bw-live-ota-comparison`) ONLY when `connectedOtaComparisons` has verified positive entries,
 * and completely hides it when empty (zero fabricated OTA prices).
 */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import DirectSavingRow from './DirectSavingRow';

const fmt = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

describe('MRP-108 - DirectSavingRow live connected-OTA comparisons', () => {
  it('renders bw-live-ota-comparison when verified connectedOtaComparisons are populated', () => {
    render(
      <DirectSavingRow
        display={{ standardNightly: null, realNightly: 4000, savingsPercent: 0 }}
        formatAmount={fmt}
        directTotalInr={8000}
        connectedOtaComparisons={[
          { channelName: 'Booking.com', otaTotalInr: 9412, directSavingsInr: 1412, savingsPercent: 15 },
          { channelName: 'Airbnb', otaTotalInr: 9412, directSavingsInr: 1412, savingsPercent: 15 },
        ]}
      />,
    );

    const strip = screen.getByTestId('bw-live-ota-comparison');
    expect(strip).toBeTruthy();
    expect(strip.textContent).toContain('Save ₹1,412');
    expect(strip.textContent).toContain('Booking.com');
    expect(strip.textContent).toContain('₹9,412');
    expect(strip.textContent).toContain('Book direct ₹8,000');
    expect(strip.textContent).toContain('Airbnb');
  });

  it('hides bw-live-ota-comparison completely when connectedOtaComparisons is empty (never invents OTA prices)', () => {
    render(
      <DirectSavingRow
        display={{ standardNightly: 5000, realNightly: 4000, savingsPercent: 20 }}
        formatAmount={fmt}
        directTotalInr={8000}
        connectedOtaComparisons={[]}
      />,
    );

    expect(screen.getByTestId('bw-direct-saving')).toBeTruthy();
    expect(screen.queryByTestId('bw-live-ota-comparison')).toBeNull();
  });

  it('renders nothing at all when neither direct discount nor live connected-OTA comparison exists', () => {
    const { container } = render(
      <DirectSavingRow
        display={{ standardNightly: null, realNightly: 4000, savingsPercent: 0 }}
        formatAmount={fmt}
        connectedOtaComparisons={[]}
      />,
    );

    expect(container.firstChild).toBeNull();
  });
});
