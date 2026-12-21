import { describe, expect, it } from 'vitest';
import { resolveCheckoutChargeReconciliation } from './guestPriceEstimate';

const sum = (r: ReturnType<typeof resolveCheckoutChargeReconciliation>) =>
  r.effectiveBaseAmount - r.discountRowAmount;

describe('GUEST-192 one-rupee rounding residual is not a "saving"', () => {
  it('folds a Rs 1 residual into the accommodation row, rows still sum to displayTotal', () => {
    const r = resolveCheckoutChargeReconciliation({
      baseAmount: 5000,
      displayTotal: 4999,
      appliedPromotionLabel: 'Direct Booking Special',
    });
    expect(r.discountRow).toBeNull();
    expect(r.effectiveBaseAmount).toBe(4999);
    expect(sum(r)).toBe(4999);
  });
  it('keeps a genuine 5% direct discount with its exact rupees', () => {
    const r = resolveCheckoutChargeReconciliation({
      baseAmount: 5000,
      displayTotal: 4750,
      appliedPromotionLabel: 'Direct Booking Special',
    });
    expect(r.discountRow?.amount).toBe(250);
    expect(r.effectiveBaseAmount - r.discountRowAmount).toBe(4750);
  });
});
