/**
 * MRP-052: Per-rate-plan prepayment and deposit policy overriding property-wide payment rules.
 */

export type PrepaymentMode = 'PAY_AT_PROPERTY' | 'PARTIAL_DEPOSIT' | 'FULL_PREPAYMENT';

export interface PrepaymentPolicy {
  mode: PrepaymentMode;
  depositPct?: number; // e.g. 25 for 25%
}

export interface ResolvedPrepayment {
  mode: PrepaymentMode;
  dueNowInr: number;
  dueAtPropertyInr: number;
  summaryLabel: string;
}

export function resolveRatePlanPrepayment(
  totalInr: number,
  propertyDefault: PrepaymentPolicy,
  ratePlanOverride?: PrepaymentPolicy | null
): ResolvedPrepayment {
  const safeTotal = Number.isFinite(totalInr) && totalInr > 0 ? totalInr : 0;
  const effective = ratePlanOverride ?? propertyDefault;
  if (effective.mode === 'PAY_AT_PROPERTY') {
    return {
      mode: 'PAY_AT_PROPERTY',
      dueNowInr: 0,
      dueAtPropertyInr: safeTotal,
      summaryLabel: 'Pay ₹0 now · Pay at property',
    };
  }
  if (effective.mode === 'PARTIAL_DEPOSIT') {
    const rawPct = typeof effective.depositPct === 'number' && Number.isFinite(effective.depositPct)
      ? effective.depositPct
      : 25;
    const pct = Math.min(100, Math.max(1, rawPct));
    const dueNowInr = Math.round((safeTotal * pct) / 100);
    return {
      mode: 'PARTIAL_DEPOSIT',
      dueNowInr,
      dueAtPropertyInr: Math.max(0, safeTotal - dueNowInr),
      summaryLabel: `Pay ${pct}% (₹${dueNowInr.toLocaleString('en-IN')}) now · Balance at property`,
    };
  }
  return {
    mode: 'FULL_PREPAYMENT',
    dueNowInr: safeTotal,
    dueAtPropertyInr: 0,
    summaryLabel: `Full prepayment (₹${safeTotal.toLocaleString('en-IN')}) due now`,
  };
}
