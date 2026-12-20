import React, { useEffect, useRef } from 'react';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { useTranslation } from '@/i18n';

export interface CheckinVerificationBannerProps {
  bookingRef: string;
  bookingToken?: string | null;
  verificationDepth?: string | null;
  requiresSelfie?: boolean;
  skipIdForVerifiedRepeatGuest?: boolean;
  currentStepIndex: number;
  totalSteps: number;
  selfieAttached?: boolean;
  onSelfieSelected?: (file: File | null) => void;
  /** Whether mounting this banner fires POST /api/public/checkin/{ref}/start (default true). */
  trackStart?: boolean;
}

/**
 * GUEST-177 & GUEST-180:
 * - Fires POST /api/public/checkin/{bookingRef}/start once when guest begins pre-arrival check-in
 *   so stalled 12-24h reminders and host dashboards track partial check-ins accurately.
 * - Renders step progress indicator and conditional verification depth notices
 *   (skip_verified_repeat vs id_and_selfie with live selfie input).
 */
export const CheckinVerificationBanner: React.FC<CheckinVerificationBannerProps> = ({
  bookingRef,
  bookingToken,
  verificationDepth,
  requiresSelfie,
  skipIdForVerifiedRepeatGuest,
  currentStepIndex,
  totalSteps,
  selfieAttached,
  onSelfieSelected,
  trackStart = true,
}) => {
  const { t } = useTranslation();
  const startedRef = useRef<string>('');

  useEffect(() => {
    if (!trackStart) return;
    const cleanRef = bookingRef.trim();
    if (!cleanRef || startedRef.current === cleanRef) return;
    startedRef.current = cleanRef;
    const qs = bookingToken ? `?t=${encodeURIComponent(bookingToken)}` : '';
    const req = fetch(buildApiUrl(`/api/public/checkin/${encodeURIComponent(cleanRef)}/start${qs}`), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getApiHeaders(),
        ...(bookingToken ? { 'X-Booking-Token': bookingToken } : {}),
      },
      body: JSON.stringify({ token: bookingToken ?? undefined }),
    });
    if (req && typeof req.catch === 'function') {
      void req.catch(() => {
        /* non-blocking telemetry */
      });
    }
  }, [bookingRef, bookingToken, trackStart]);

  const pct = totalSteps > 0 ? Math.min(100, Math.max(0, Math.round((currentStepIndex / totalSteps) * 100))) : 0;
  const isRepeatSkip = skipIdForVerifiedRepeatGuest === true || verificationDepth === 'skip_verified_repeat';
  const needsSelfie = requiresSelfie === true || verificationDepth === 'id_and_selfie';

  return (
    <div className="mb-4 space-y-3" data-testid="checkin-verification-banner">
      <div className="rounded-xl border border-border-subtle bg-bg-page p-3">
        <div className="flex items-center justify-between text-xs font-medium text-text-secondary">
          <span>{t('w4d3.checkinProgressLabel', { done: currentStepIndex, total: totalSteps })}</span>
          <span className="tabular-nums">{pct}%</span>
        </div>
        <div
          className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-bg-subtle"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="h-full rounded-full bg-brand-primary transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {isRepeatSkip && (
        <div
          role="status"
          data-testid="checkin-repeat-guest-skip-banner"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900"
        >
          {t('w4d3.verificationRepeatSkipped')}
        </div>
      )}

      {needsSelfie && !isRepeatSkip && (
        <div
          data-testid="checkin-selfie-required-banner"
          className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 space-y-2"
        >
          <p className="font-medium">{t('w4d3.verificationSelfieRequired')}</p>
          {onSelfieSelected && (
            <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950">
              <span>{selfieAttached ? t('w4d3.verificationSelfieCaptured') : t('w4d3.verificationSelfieLabel')}</span>
              <input
                type="file"
                accept="image/*"
                capture="user"
                data-testid="checkin-selfie-input"
                className="sr-only"
                onChange={(e) => onSelfieSelected(e.target.files?.[0] ?? null)}
              />
            </label>
          )}
        </div>
      )}
    </div>
  );
};

export default CheckinVerificationBanner;
