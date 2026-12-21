import { describe, expect, it } from 'vitest';
import { resolveCheckoutChargeReconciliation } from './guestPriceEstimate';
import { directDiscountFigure, directPriceDisplay } from './directBookingPrice';

const rows = (baseAmount: number, discountAmount: number, finalAmount: number, floor = false) => {
  const quote = { baseAmount, discountAmount, directDiscountLimitedByFloor: floor };
  const r = resolveCheckoutChargeReconciliation({
    baseAmount,
    cleaningFeeAmount: 0,
    displayTotal: finalAmount,
    nights: 2,
    appliedPromotionLabel: 'Direct Booking Special',
    genuineDiscountAmount: directDiscountFigure(quote).amount,
  });
  // The lines always add up to the amount charged.
  expect(r.effectiveBaseAmount - r.discountRowAmount).toBe(finalAmount);
  return { shown: r.discountRow?.amount ?? 0, listing: directDiscountFigure(quote).amount };
};

describe('GUEST-192 one direct-discount figure', () => {
  it('a rupee of display rounding is never a "-1" line', () => {
    expect(rows(6000, 0, 5999)).toEqual({ shown: 0, listing: 0 });
    expect(rows(6000.4, 0.4, 6000)).toEqual({ shown: 0, listing: 0 });
  });
  it("a host's real 1 rupee discount still shows", () => {
    expect(rows(6000, 1, 5999)).toEqual({ shown: 1, listing: 1 });
  });
  it('checkout shows the same figure as the listing when row rounding differs by a rupee', () => {
    expect(rows(6000, 300, 5699)).toEqual({ shown: 300, listing: 300 });
    expect(rows(5000, 250, 4750)).toEqual({ shown: 250, listing: 250 });
  });
  it('a 1 rupee floor clamp is not a discount', () => {
    expect(rows(6000, 1, 5999, true)).toEqual({ shown: 0, listing: 0 });
  });
  it('cards use the same figure for their percentage', () => {
    const quote = { baseAmount: 5000, discountAmount: 250, finalAmount: 4750, nights: 2 };
    expect(directPriceDisplay(quote)?.savingsPercent).toBe(directDiscountFigure(quote).percent);
  });
});
