import React, { useState } from 'react';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { useTranslation } from '@/hooks/useTranslation';

/** GUEST-161: In-stay remote door/gate unlock button with live lock feedback */
export const RemoteUnlockCard: React.FC<{
  hasSmartLock: boolean;
  isActiveStay: boolean;
  doorLabel?: string;
  onUnlock: () => Promise<{ unlocked: boolean; message: string }>;
}> = ({ hasSmartLock, isActiveStay, doorLabel, onUnlock }) => {
  const { t } = useTranslation();
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!hasSmartLock || !isActiveStay) return null;

  return (
    <section aria-label={t('guestWaveFeatures.remoteDoorUnlock')} className="rounded-lg border p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">{doorLabel || t('guestWaveFeatures.mainDoor')}</span>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const res = await onUnlock();
              setStatus(res.message);
            } catch {
              setStatus(t('guestWaveFeatures.unlockFailed'));
            } finally {
              setBusy(false);
            }
          }}
          className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
        >
          {busy ? t('guestWaveFeatures.unlocking') : t('guestWaveFeatures.unlockDoor')}
        </button>
      </div>
      {status && <p role="status" className="text-xs text-emerald-700">{status}</p>}
    </section>
  );
};

/** GUEST-162 / GUEST-172: Quick OTP verification prompt before revealing door codes / Wi-Fi on older unrecognized devices */
export const DeviceTrustOtpPrompt: React.FC<{
  requiresOtpStepUp: boolean;
  maskedTarget: string;
  onVerifyOtp: (otp: string) => void | Promise<void>;
  onRequestOtp?: () => void | Promise<void>;
  otpSent?: boolean;
  busy?: boolean;
  error?: string | null;
  statusMessage?: string | null;
}> = ({
  requiresOtpStepUp,
  maskedTarget,
  onVerifyOtp,
  onRequestOtp,
  otpSent = false,
  busy = false,
  error = null,
  statusMessage = null,
}) => {
  const { t } = useTranslation();
  const [otp, setOtp] = useState('');
  if (!requiresOtpStepUp) return null;

  return (
    <section
      data-testid="device-trust-otp-prompt"
      aria-label={t('guestWaveFeatures.verifyItsYou')}
      className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-2.5"
    >
      <h4 className="text-sm font-semibold text-slate-900">{t('guestWaveFeatures.verifyAccessCodesTitle')}</h4>
      <p className="text-xs text-slate-700 leading-relaxed">
        {t('guestWaveFeatures.accessCodesHiddenNotice')}
      </p>
      <p className="text-xs text-slate-700">{t('guestWaveFeatures.enterOtpSentTo', { target: maskedTarget })}</p>
      {onRequestOtp && (
        <div>
          <button
            type="button"
            data-testid="device-trust-send-otp-btn"
            disabled={busy}
            onClick={() => void onRequestOtp()}
            className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50"
          >
            {busy
              ? t('guestWaveFeatures.sendingOtp')
              : otpSent
                ? t('guestWaveFeatures.resendOtp')
                : t('guestWaveFeatures.sendOtp')}
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input
          data-testid="device-trust-otp-input"
          aria-label={t('guestWaveFeatures.sixDigitOtp')}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={otp}
          onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
          placeholder={t('guestWaveFeatures.sixDigitOtp')}
          className="min-h-[44px] w-36 max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono tracking-widest"
        />
        <button
          type="button"
          data-testid="device-trust-verify-otp-btn"
          disabled={busy || otp.trim().length !== 6}
          onClick={() => otp.trim().length === 6 && void onVerifyOtp(otp.trim())}
          className="inline-flex min-h-[44px] items-center rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
        >
          {busy ? t('guestWaveFeatures.verifyingOtp') : t('guestWaveFeatures.verifyOtp')}
        </button>
      </div>
      {statusMessage && (
        <p role="status" data-testid="device-trust-otp-status" className="text-xs text-emerald-800">
          {statusMessage}
        </p>
      )}
      {error && (
        <p role="alert" data-testid="device-trust-otp-error" className="text-xs text-red-700 font-medium">
          {error}
        </p>
      )}
    </section>
  );
};

/** GUEST-163: Timestamped arrival condition photo upload card (max 5 photos) */
export const ArrivalConditionPhotosCard: React.FC<{
  existingCount?: number;
  onUpload?: (fileName: string, caption: string) => void;
}> = ({ existingCount = 0, onUpload }) => {
  const { t } = useTranslation();
  const [count, setCount] = useState(existingCount);
  const [caption, setCaption] = useState('');

  return (
    <section aria-label={t('guestWaveFeatures.arrivalConditionPhotos')} className="rounded-lg border p-3 space-y-2">
      <h4 className="text-sm font-semibold">
        {`${t('guestWaveFeatures.arrivalConditionPhotos')} (${count}/5)`}
      </h4>
      <div className="flex flex-wrap gap-2">
        <input
          aria-label={t('guestWaveFeatures.photoCaption')}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder={t('guestWaveFeatures.photoCaptionPlaceholder')}
          className="flex-1 rounded border px-2 py-1 text-xs"
        />
        <button
          type="button"
          disabled={count >= 5}
          onClick={() => {
            onUpload?.(`arrival-${count + 1}.jpg`, caption);
            setCount((c) => c + 1);
            setCaption('');
          }}
          className="rounded bg-slate-900 px-3 py-1 text-xs text-white disabled:opacity-40"
        >
          {t('guestWaveFeatures.addArrivalPhoto')}
        </button>
      </div>
    </section>
  );
};

/** GUEST-164: Post-booking email opt-in & forward receipt/GST invoice to company accounts */
export const EmailOptInAndReceiptForwardCard: React.FC<{
  onSaveEmail: (email: string) => void;
  onForwardReceipt: (accountsEmail: string) => void;
}> = ({ onSaveEmail, onForwardReceipt }) => {
  const { t } = useTranslation();
  const [guestEmail, setGuestEmail] = useState('');
  const [accountsEmail, setAccountsEmail] = useState('');

  return (
    <section aria-label={t('guestWaveFeatures.emailUpdatesAndForwarding')} className="rounded-lg border p-3 space-y-3">
      <div className="space-y-1">
        <div className="text-xs font-semibold">{t('guestWaveFeatures.getEmailUpdatesAndInvoices')}</div>
        <div className="flex gap-2">
          <input
            aria-label={t('guestWaveFeatures.yourEmail')}
            type="email"
            value={guestEmail}
            onChange={(e) => setGuestEmail(e.target.value)}
            placeholder={t('guestWaveFeatures.yourEmailPlaceholder')}
            className="flex-1 rounded border px-2 py-1 text-xs"
          />
          <button
            type="button"
            onClick={() => guestEmail.includes('@') && onSaveEmail(guestEmail.trim())}
            className="rounded border px-2.5 py-1 text-xs"
          >
            {t('guestWaveFeatures.saveEmail')}
          </button>
        </div>
      </div>
      <div className="space-y-1">
        <div className="text-xs font-semibold">{t('guestWaveFeatures.emailReceiptToAccounts')}</div>
        <div className="flex gap-2">
          <input
            aria-label={t('guestWaveFeatures.companyAccountsEmail')}
            type="email"
            value={accountsEmail}
            onChange={(e) => setAccountsEmail(e.target.value)}
            placeholder={t('guestWaveFeatures.companyAccountsPlaceholder')}
            className="flex-1 rounded border px-2 py-1 text-xs"
          />
          <button
            type="button"
            onClick={() => accountsEmail.includes('@') && onForwardReceipt(accountsEmail.trim())}
            className="rounded bg-slate-900 px-2.5 py-1 text-xs text-white"
          >
            {t('guestWaveFeatures.forwardReceipt')}
          </button>
        </div>
      </div>
    </section>
  );
};

/** GUEST-165: Downloadable signed digital Guest Registration Card & Rental Agreement PDF */
export const SignedRegistrationPdfButton: React.FC<{
  isSigned: boolean;
  pdfUrl: string;
}> = ({ isSigned, pdfUrl }) => {
  const { t } = useTranslation();
  if (!isSigned) return null;
  return (
    <a
      href={pdfUrl}
      download
      className="inline-flex items-center rounded border px-3 py-1.5 text-xs font-medium"
    >
      {t('guestWaveFeatures.downloadSignedRegistrationPdf')}
    </a>
  );
};

/**
 * Mounted stay-tools container for BookingConfirmationPage (GUEST-161..165).
 * Fires zero API calls on mount; all actions pass the booking access token via X-Booking-Token / ?t=.
 */
export const GuestPortalWave20Section: React.FC<{
  bookingRef: string;
  bookingToken: string;
  hasSmartLock?: boolean;
  isActiveStay?: boolean;
  doorLabel?: string;
  isRegistrationSigned?: boolean;
}> = ({
  bookingRef,
  bookingToken,
  hasSmartLock = false,
  isActiveStay = false,
  doorLabel,
  isRegistrationSigned = false,
}) => {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!bookingRef || !bookingToken) return null;

  const encodedRef = encodeURIComponent(bookingRef);
  const encodedToken = encodeURIComponent(bookingToken);
  const authHeaders = {
    ...getApiHeaders(),
    'Content-Type': 'application/json',
    'X-Booking-Token': bookingToken,
  };

  const handleUnlock = async (): Promise<{ unlocked: boolean; message: string }> => {
    try {
      const res = await fetch(
        buildApiUrl(`/api/public/bookings/${encodedRef}/smart-lock/unlock?t=${encodedToken}`),
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ bookingRef, doorLabel }),
        },
      );
      if (!res.ok) {
        return { unlocked: false, message: t('guestWaveFeatures.unlockFailed') };
      }
      const data = (await res.json().catch(() => null)) as { unlocked?: boolean; message?: string } | null;
      return {
        unlocked: Boolean(data?.unlocked),
        message: data?.message || t('guestWaveFeatures.unlockDoor'),
      };
    } catch {
      return { unlocked: false, message: t('guestWaveFeatures.unlockFailed') };
    }
  };

  const handleArrivalPhotoUpload = (fileName: string, caption: string) => {
    void fetch(
      buildApiUrl(`/api/public/bookings/${encodedRef}/arrival-condition-photos?t=${encodedToken}`),
      {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ fileName, base64Content: '', caption }),
      },
    )
      .then((res) => {
        setFeedback(res.ok ? t('guestWaveFeatures.arrivalPhotoSaved') : t('guestWaveFeatures.requestCouldNotComplete'));
      })
      .catch(() => {
        setFeedback(t('guestWaveFeatures.requestCouldNotComplete'));
      });
  };

  const handleSaveEmail = (email: string) => {
    void fetch(
      buildApiUrl(`/api/public/bookings/${encodedRef}/email-preferences?t=${encodedToken}`),
      {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ email, optInUpdatesAndInvoices: true }),
      },
    )
      .then((res) => {
        setFeedback(res.ok ? t('guestWaveFeatures.emailSaved') : t('guestWaveFeatures.requestCouldNotComplete'));
      })
      .catch(() => {
        setFeedback(t('guestWaveFeatures.requestCouldNotComplete'));
      });
  };

  const handleForwardReceipt = (recipientEmail: string) => {
    void fetch(
      buildApiUrl(`/api/public/bookings/${encodedRef}/forward-receipt?t=${encodedToken}`),
      {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ recipientEmail, documentType: 'gst_invoice' }),
      },
    )
      .then((res) => {
        setFeedback(
          res.ok
            ? t('guestWaveFeatures.receiptForwarded', { email: recipientEmail })
            : t('guestWaveFeatures.requestCouldNotComplete'),
        );
      })
      .catch(() => {
        setFeedback(t('guestWaveFeatures.requestCouldNotComplete'));
      });
  };

  const registrationPdfUrl = buildApiUrl(
    `/api/public/bookings/${encodedRef}/registration-agreement.pdf?t=${encodedToken}`,
  );

  return (
    <div data-testid="guest-portal-wave20-section" className="space-y-3">
      <RemoteUnlockCard
        hasSmartLock={hasSmartLock}
        isActiveStay={isActiveStay}
        doorLabel={doorLabel}
        onUnlock={handleUnlock}
      />
      <div className="rounded-2xl border border-border-subtle bg-bg-surface overflow-hidden">
        <button
          type="button"
          data-testid="toggle-guest-wave20-tools"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left"
        >
          <span className="text-sm font-semibold text-text-primary">
            {t('guestWaveFeatures.stayToolsTitle')}
          </span>
          <span className="text-xs font-medium text-brand-primary shrink-0">
            {expanded ? t('guestWaveFeatures.stayToolsHide') : t('guestWaveFeatures.stayToolsOpen')}
          </span>
        </button>
        {expanded && (
          <div className="px-5 pb-5 space-y-3 border-t border-border-subtle pt-3">
            <ArrivalConditionPhotosCard onUpload={handleArrivalPhotoUpload} />
            <EmailOptInAndReceiptForwardCard
              onSaveEmail={handleSaveEmail}
              onForwardReceipt={handleForwardReceipt}
            />
            <SignedRegistrationPdfButton isSigned={isRegistrationSigned} pdfUrl={registrationPdfUrl} />
            {feedback && (
              <p role="status" className="text-xs text-text-secondary">
                {feedback}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

/** MKT-130..134 & REV-160 helpers + compact components */
export interface PublicReviewPhoto {
  reviewId: number;
  rating: number;
  isHidden?: boolean;
  isPhotoHidden?: boolean;
  guestName: string;
  photoUrl: string;
}

export function filterVerifiedReviewPhotos(items: PublicReviewPhoto[]): PublicReviewPhoto[] {
  return items.filter((r) => r.rating >= 4 && !r.isHidden && !r.isPhotoHidden && Boolean(r.photoUrl));
}

export const VerifiedTravelerPhotoStrip: React.FC<{
  photos: PublicReviewPhoto[];
  onToggleFilter?: (onlyWithPhotos: boolean) => void;
}> = ({ photos, onToggleFilter }) => {
  const { t } = useTranslation();
  const [onlyPhotos, setOnlyPhotos] = useState(false);
  const visible = filterVerifiedReviewPhotos(photos);

  return (
    <section aria-label={t('guestWaveFeatures.verifiedTravelerPhotos')} className="space-y-2">
      <button
        type="button"
        onClick={() => {
          const next = !onlyPhotos;
          setOnlyPhotos(next);
          onToggleFilter?.(next);
        }}
        className={`rounded-full border px-3 py-1 text-xs ${onlyPhotos ? 'bg-slate-900 text-white' : ''}`}
      >
        {`${t('guestWaveFeatures.withGuestPhotos')} (${visible.length})`}
      </button>
      <div className="flex gap-2 overflow-x-auto">
        {visible.map((p) => (
          <img
            key={`${p.reviewId}-${p.photoUrl}`}
            src={p.photoUrl}
            alt={t('guestWaveFeatures.verifiedStayPhotoBy', { guestName: p.guestName })}
            className="h-16 w-16 rounded object-cover"
          />
        ))}
      </div>
    </section>
  );
};

export const MarketplaceWave20Badges: React.FC<{
  replySpeedBadge?: string | null;
  includedPerks?: Array<{ code: string; label: string }>;
  groupMatchLabel?: string | null;
  vibeTags?: string[];
  walkabilitySummary?: string | null;
}> = ({ replySpeedBadge, includedPerks = [], groupMatchLabel, vibeTags = [], walkabilitySummary }) => {
  const { t } = useTranslation();
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5 text-xs">
        {replySpeedBadge && (
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-800">{replySpeedBadge}</span>
        )}
        {includedPerks.slice(0, 3).map((p) => (
          <span key={p.code} className="rounded-full bg-slate-100 px-2 py-0.5">{p.label}</span>
        ))}
      </div>
      {groupMatchLabel && <div className="text-xs font-medium text-indigo-700">{groupMatchLabel}</div>}
      {(vibeTags.length > 0 || walkabilitySummary) && (
        <section aria-label={t('guestWaveFeatures.neighborhoodAndGettingAround')} className="rounded border p-2 text-xs space-y-1">
          <div className="font-semibold">{t('guestWaveFeatures.neighborhoodAndGettingAroundTitle')}</div>
          {vibeTags.length > 0 && <div>{vibeTags.join(' · ')}</div>}
          {walkabilitySummary && <p className="text-slate-600">{walkabilitySummary}</p>}
        </section>
      )}
    </div>
  );
};

/** REV-160: Conditional skip logic evaluator for post-stay surveys */
export interface ConditionalSurveyQuestion {
  id: string;
  label: string;
  triggerMaxStars?: number | null;
  triggerMealPlans?: string[] | null;
}

export function evaluateConditionalSurveyQuestions(
  questions: ConditionalSurveyQuestion[],
  selectedStars: number | null,
  bookingMealPlan: string | null
): ConditionalSurveyQuestion[] {
  const mp = (bookingMealPlan ?? '').trim().toUpperCase();
  return questions.filter((q) => {
    if (q.triggerMaxStars != null) {
      if (selectedStars == null || selectedStars > q.triggerMaxStars) return false;
    }
    if (q.triggerMealPlans && q.triggerMealPlans.length > 0) {
      if (!mp || !q.triggerMealPlans.some((m) => m.trim().toUpperCase() === mp)) return false;
    }
    return true;
  });
}
