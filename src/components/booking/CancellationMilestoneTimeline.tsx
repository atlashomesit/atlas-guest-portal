import React from 'react';
import { CheckCircle2, Clock, AlertCircle } from 'lucide-react';
import {
  type CancellationTier,
  computeEffectiveCancellationDeadline,
  formatCancellationDeadline,
  parseServerDeadline,
  isFreeCancellationDeadlineActive,
  resolveEffectiveCancellationTier,
} from '@/utils/cancellationPolicy';
import { format, subDays } from 'date-fns';
import { useTranslation } from '@/hooks/useTranslation';
import type { RatePlanCancellationTierDto } from '@/api/pricingClient';

/**
 * MRP-121: Compact stepped visual cancellation milestone timeline for multi-step tiered
 * penalty schedules (up to 4 ordered `(daysBeforeCheckIn, refundPercent)` tiers).
 * Renders cleanly at 393px on rate-plan cards, checkout, and booking confirmation.
 */
export interface RatePlanCancellationTimelineProps {
  tiers: readonly RatePlanCancellationTierDto[];
  checkInDate?: Date | string | null;
  compact?: boolean;
  testId?: string;
  className?: string;
}

export const RatePlanCancellationTimeline: React.FC<RatePlanCancellationTimelineProps> = React.memo(({
  tiers,
  checkInDate,
  compact = false,
  testId = 'rate-plan-cancellation-timeline',
  className = '',
}) => {
  const { t } = useTranslation();
  const normalized = [...tiers]
    .filter((tier) => Number.isFinite(tier.daysBeforeCheckIn) && tier.daysBeforeCheckIn >= 0 && Number.isFinite(tier.refundPercent))
    .sort((a, b) => b.daysBeforeCheckIn - a.daysBeforeCheckIn)
    .slice(0, 4);

  if (normalized.length === 0) return null;

  const parsedCheckIn = checkInDate
    ? (typeof checkInDate === 'string' ? new Date(checkInDate) : checkInDate)
    : null;
  const validCheckIn = parsedCheckIn && !Number.isNaN(parsedCheckIn.getTime()) ? parsedCheckIn : null;

  return (
    <div
      data-testid={testId}
      className={`min-w-0 ${compact ? 'mt-1' : 'rounded-xl border border-border-subtle bg-bg-surface p-3.5 shadow-sm'} ${className}`.trim()}
    >
      {!compact && (
        <div className="mb-2.5 flex items-center justify-between">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
            {t('ratePlans.tieredCancellationTitle')}
          </h4>
        </div>
      )}
      <ol className={`relative list-none m-0 p-0 ${compact ? 'pl-4 space-y-1.5' : 'pl-6 space-y-3'} before:absolute ${compact ? 'before:left-1.5' : 'before:left-2.5'} before:top-1.5 before:bottom-1.5 before:w-0.5 before:bg-border-subtle`}>
        {normalized.map((tier, idx) => {
          const pct = Math.round(tier.refundPercent * 10) / 10;
          const isFull = pct >= 100;
          const isNone = pct <= 0;
          const dotClass = isFull
            ? 'bg-emerald-100 text-emerald-700 border-emerald-300'
            : isNone
              ? 'bg-rose-100 text-rose-700 border-rose-300'
              : 'bg-amber-100 text-amber-800 border-amber-300';
          const badgeClass = isFull
            ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
            : isNone
              ? 'text-rose-800 bg-rose-50 border-rose-200'
              : 'text-amber-900 bg-amber-50 border-amber-200';
          const windowLabel = tier.daysBeforeCheckIn === 0
            ? t('ratePlans.tierLessThanOneDay')
            : t('ratePlans.tierDaysBefore', { days: `${tier.daysBeforeCheckIn}+` });
          const cutoffDateLabel = validCheckIn && tier.daysBeforeCheckIn > 0
            ? format(subDays(validCheckIn, tier.daysBeforeCheckIn), 'd MMM')
            : null;
          const refundLabel = isNone
            ? t('ratePlans.tierNoRefund')
            : t('ratePlans.tierRefundPercent', { percent: `${pct}%` });

          return (
            <li key={`${tier.daysBeforeCheckIn}-${idx}`} className="relative flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5" data-testid={`${testId}-step-${idx}`}>
              <span
                aria-hidden="true"
                className={`absolute ${compact ? '-left-4 h-3 w-3 top-1' : '-left-6 h-5 w-5 top-0.5'} flex items-center justify-center rounded-full border ${dotClass}`}
              >
                {!compact && (
                  isFull ? <CheckCircle2 className="h-3 w-3" /> : isNone ? <AlertCircle className="h-3 w-3" /> : <Clock className="h-3 w-3" />
                )}
              </span>
              <span className={`${compact ? 'text-[11px]' : 'text-xs'} text-text-secondary leading-snug`}>
                {windowLabel}
                {cutoffDateLabel ? ` (${cutoffDateLabel})` : ''}
              </span>
              <span className={`inline-flex items-center rounded-full border px-1.5 py-0.5 font-semibold whitespace-nowrap ${compact ? 'text-[10px]' : 'text-[11px]'} ${badgeClass}`}>
                {refundLabel}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
});

export interface CancellationMilestoneTimelineProps {
  checkInDate: Date | string | null | undefined;
  cancellationTier?: CancellationTier | string | null;
  windowHoursOverride?: number | null;
  graceHours?: number | null;
  /** TASK-1040050: the deadline the server quoted for the selected plan; when present it is the cutoff shown, the same date as every other screen. */
  refundFreeUntilUtc?: Date | string | null;
  /** MRP-121: optional multi-step tiered cancellation schedule (up to 4 ordered tiers). */
  cancellationTiers?: readonly RatePlanCancellationTierDto[] | null;
  bookingCreatedAt?: Date;
  className?: string;
}

const CancellationMilestoneTimeline: React.FC<CancellationMilestoneTimelineProps> = React.memo(({
  checkInDate,
  cancellationTier,
  windowHoursOverride,
  graceHours,
  refundFreeUntilUtc,
  cancellationTiers,
  bookingCreatedAt = new Date(),
  className = '',
}) => {
  const { t } = useTranslation();

  // MRP-121: when a rate plan carries a custom multi-step tiered cancellation schedule, render
  // those exact stepped milestones so quote, checkout, and confirmation match identically.
  if (Array.isArray(cancellationTiers) && cancellationTiers.length > 0) {
    return (
      <RatePlanCancellationTimeline
        tiers={cancellationTiers}
        checkInDate={checkInDate}
        testId="cancellation-milestone-timeline"
        className={className}
      />
    );
  }

  if (!checkInDate) return null;

  const checkIn = typeof checkInDate === 'string' ? new Date(checkInDate) : checkInDate;
  if (Number.isNaN(checkIn.getTime())) return null;

  const isNonRefundable =
    typeof cancellationTier === 'string' &&
    cancellationTier.replace(/[\s_-]/g, '').toLowerCase() === 'nonrefundable';

  if (isNonRefundable) {
    return (
      <div
        className={`rounded-xl border border-border-subtle bg-bg-surface p-3.5 shadow-sm ${className}`}
        data-testid="cancellation-milestone-timeline"
      >
        <div className="flex items-center justify-between mb-3">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
            {t('sweep.cancellationPolicyNonRefundable')}
          </h4>
        </div>
        <div className="flex items-start gap-2.5" data-testid="cancellation-non-refundable-notice">
          <div className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-700">
            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
          </div>
          <div>
            <div className="text-xs font-semibold text-text-primary">{t('sweep.nonRefundableRatePlan')}</div>
            <div className="text-[11px] max-sm:text-xs text-text-secondary mt-0.5">
              {t('sweep.thisBookingIsNonRefundableUpon')}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const effectiveTier = resolveEffectiveCancellationTier(cancellationTier);
  // TASK-1040050: the cutoff is computed from the RAW tier, exactly like the "Free cancellation until" line on the same
  // page (resolveFreeCancellationTrustCopy) and the deadline the API stamps on the booking (RefundDeadlineResolver: a
  // listing or plan with no named tier gets the platform 7-day window). Passing the Flexible fallback here used to put
  // "Full refund cutoff: 8 Dec" (48 h) beside "Free cancellation until 3 Dec" for the same stay. The tier label and fee
  // wording below still use effectiveTier, which is how the refund calculator names an untiered stay.
  const deadline =
    parseServerDeadline(refundFreeUntilUtc) ??
    computeEffectiveCancellationDeadline(checkIn, cancellationTier, windowHoursOverride, bookingCreatedAt, graceHours);

  const isActive = isFreeCancellationDeadlineActive(deadline, bookingCreatedAt);
  const deadlineFormatted = formatCancellationDeadline(deadline);
  const checkInFormatted = format(checkIn, 'd MMM, h:mm a');
  const cutoffPassedSummary =
    effectiveTier === 'Strict'
      ? 'Full refund window passed — this stay is non-refundable.'
      : effectiveTier === 'Moderate'
        ? 'Full refund window passed — cancellations before check-in receive a 50% partial refund.'
        : 'Full refund window passed — standard cancellation policy applies for this stay.';

  return (
    <div
      className={`rounded-xl border border-border-subtle bg-bg-surface p-3.5 shadow-sm ${className}`}
      data-testid="cancellation-milestone-timeline"
    >
      <div className="flex items-center justify-between mb-3">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">{t('sweep.cancellationPolicyTimeline', { effectiveTier })}</h4>
      </div>

      <div className="relative pl-6 space-y-4 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-border-subtle">
        {/* Step 1: Booking */}
        <div className="relative">
          <div className="absolute -left-6 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 ring-4 ring-bg-surface">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          </div>
          <div>
            <div className="text-xs font-semibold text-text-primary">{t('sweep.todayBookingConfirmed')}</div>
            <div className="text-[11px] max-sm:text-xs text-text-muted">
              {isActive ? 'Full refund window begins upon booking.' : 'Standard policy applied.'}
            </div>
          </div>
        </div>

        {/* Step 2: Full Refund Cutoff — never display a past cutoff date as an active 100% refund promise */}
        {isActive ? (
          <div className="relative" data-testid="cancellation-full-refund-cutoff">
            <div className="absolute -left-6 top-0.5 flex h-5 w-5 items-center justify-center rounded-full ring-4 ring-bg-surface bg-blue-100 text-blue-700">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
            <div>
              <div className="text-xs font-semibold text-text-primary flex items-center gap-1.5 flex-wrap">
                <span>{t('sweep.fullRefundCutoff')}</span>
                <span className="font-bold text-[color:var(--status-positive-text)]">{deadlineFormatted}</span>
              </div>
              <div className="text-[11px] max-sm:text-xs text-text-secondary mt-0.5">
                {effectiveTier === 'Strict' && (
                  <span>{t('sweep.cancelBeforeThisCutoffForA')}</span>
                )}
                {effectiveTier === 'Moderate' && (
                  <span>{t('sweep.cancelBeforeThisCutoffForA2')}</span>
                )}
                {effectiveTier === 'Flexible' && (
                  <span>{t('sweep.cancelBeforeThisCutoffForA3')}</span>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="relative" data-testid="cancellation-cutoff-passed">
            <div className="absolute -left-6 top-0.5 flex h-5 w-5 items-center justify-center rounded-full ring-4 ring-bg-surface bg-amber-100 text-amber-700">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
            <div>
              <div className="text-xs font-semibold text-text-primary">{t('sweep.fullRefundWindowPassed')}</div>
              <div className="text-[11px] max-sm:text-xs text-text-secondary mt-0.5">{cutoffPassedSummary}</div>
            </div>
          </div>
        )}

        {/* Step 3: Non-Refundable Cutoff */}
        <div className="relative" data-testid="cancellation-non-refundable-cutoff">
          <div className="absolute -left-6 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-rose-100 text-rose-700 ring-4 ring-bg-surface">
            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
          </div>
          <div>
            <div className="text-xs font-semibold text-text-primary flex items-center gap-1.5 flex-wrap">
              <span>{t('sweep.nonRefundableCutoff')}</span>
              <span className="font-bold text-[color:var(--status-negative-text)]">
                {effectiveTier === 'Strict' ? (isActive ? deadlineFormatted : 'Effective immediately') : checkInFormatted}
              </span>
            </div>
            <div className="text-[11px] max-sm:text-xs text-text-secondary mt-0.5">
              {effectiveTier === 'Strict'
                ? isActive
                  ? 'After the cutoff, 0% refund (100% retention).'
                  : 'This stay is non-refundable upon booking (100% retention).'
                : effectiveTier === 'Moderate'
                  ? 'No refund for cancellations after check-in.'
                  : 'No refund after check-in.'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

export default CancellationMilestoneTimeline;
