import React, { useState } from 'react';

/** GUEST-161: In-stay remote door/gate unlock button with live lock feedback */
export const RemoteUnlockCard: React.FC<{
  hasSmartLock: boolean;
  isActiveStay: boolean;
  doorLabel?: string;
  onUnlock: () => Promise<{ unlocked: boolean; message: string }>;
}> = ({ hasSmartLock, isActiveStay, doorLabel = 'Main door', onUnlock }) => {
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!hasSmartLock || !isActiveStay) return null;

  return (
    <section aria-label="Remote door unlock" className="rounded-lg border p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">{doorLabel}</span>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const res = await onUnlock();
              setStatus(res.message);
            } finally {
              setBusy(false);
            }
          }}
          className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
        >
          {busy ? 'Unlocking...' : 'Unlock door'}
        </button>
      </div>
      {status && <p role="status" className="text-xs text-emerald-700">{status}</p>}
    </section>
  );
};

/** GUEST-162: Quick OTP verification prompt before revealing door codes / Wi-Fi on older unrecognized devices */
export const DeviceTrustOtpPrompt: React.FC<{
  requiresOtpStepUp: boolean;
  maskedTarget: string;
  onVerifyOtp: (otp: string) => void;
}> = ({ requiresOtpStepUp, maskedTarget, onVerifyOtp }) => {
  const [otp, setOtp] = useState('');
  if (!requiresOtpStepUp) return null;

  return (
    <section aria-label="Verify it's you" className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-2">
      <h4 className="text-sm font-semibold">Verify it&apos;s you to reveal access codes</h4>
      <p className="text-xs text-slate-700">Enter the 6-digit OTP sent to {maskedTarget}.</p>
      <div className="flex gap-2">
        <input
          aria-label="6-digit OTP"
          maxLength={6}
          value={otp}
          onChange={(e) => setOtp(e.target.value)}
          placeholder="6-digit OTP"
          className="w-32 rounded border px-2 py-1 text-sm"
        />
        <button
          type="button"
          onClick={() => otp.trim().length === 6 && onVerifyOtp(otp.trim())}
          className="rounded bg-slate-900 px-3 py-1 text-xs text-white"
        >
          Verify OTP
        </button>
      </div>
    </section>
  );
};

/** GUEST-163: Timestamped arrival condition photo upload card (max 5 photos) */
export const ArrivalConditionPhotosCard: React.FC<{
  existingCount?: number;
  onUpload?: (fileName: string, caption: string) => void;
}> = ({ existingCount = 0, onUpload }) => {
  const [count, setCount] = useState(existingCount);
  const [caption, setCaption] = useState('');

  return (
    <section aria-label="Arrival condition photos" className="rounded-lg border p-3 space-y-2">
      <h4 className="text-sm font-semibold">Arrival condition photos ({count}/5)</h4>
      <div className="flex flex-wrap gap-2">
        <input
          aria-label="Photo caption"
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Optional note (e.g. minor wall scuff)"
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
          Add arrival photo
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
  const [guestEmail, setGuestEmail] = useState('');
  const [accountsEmail, setAccountsEmail] = useState('');

  return (
    <section aria-label="Email updates and receipt forwarding" className="rounded-lg border p-3 space-y-3">
      <div className="space-y-1">
        <div className="text-xs font-semibold">Get email updates &amp; invoices</div>
        <div className="flex gap-2">
          <input
            aria-label="Your email"
            type="email"
            value={guestEmail}
            onChange={(e) => setGuestEmail(e.target.value)}
            placeholder="you@example.com"
            className="flex-1 rounded border px-2 py-1 text-xs"
          />
          <button
            type="button"
            onClick={() => guestEmail.includes('@') && onSaveEmail(guestEmail.trim())}
            className="rounded border px-2.5 py-1 text-xs"
          >
            Save email
          </button>
        </div>
      </div>
      <div className="space-y-1">
        <div className="text-xs font-semibold">Email receipt to accounts</div>
        <div className="flex gap-2">
          <input
            aria-label="Company accounts email"
            type="email"
            value={accountsEmail}
            onChange={(e) => setAccountsEmail(e.target.value)}
            placeholder="accounts@company.com"
            className="flex-1 rounded border px-2 py-1 text-xs"
          />
          <button
            type="button"
            onClick={() => accountsEmail.includes('@') && onForwardReceipt(accountsEmail.trim())}
            className="rounded bg-slate-900 px-2.5 py-1 text-xs text-white"
          >
            Forward receipt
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
  if (!isSigned) return null;
  return (
    <a
      href={pdfUrl}
      download
      className="inline-flex items-center rounded border px-3 py-1.5 text-xs font-medium"
    >
      Download signed registration &amp; agreement PDF
    </a>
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
  const [onlyPhotos, setOnlyPhotos] = useState(false);
  const visible = filterVerifiedReviewPhotos(photos);

  return (
    <section aria-label="Verified traveler photos" className="space-y-2">
      <button
        type="button"
        onClick={() => {
          const next = !onlyPhotos;
          setOnlyPhotos(next);
          onToggleFilter?.(next);
        }}
        className={`rounded-full border px-3 py-1 text-xs ${onlyPhotos ? 'bg-slate-900 text-white' : ''}`}
      >
        With guest photos ({visible.length})
      </button>
      <div className="flex gap-2 overflow-x-auto">
        {visible.map((p) => (
          <img
            key={`${p.reviewId}-${p.photoUrl}`}
            src={p.photoUrl}
            alt={`Verified stay photo by ${p.guestName}`}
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
}> = ({ replySpeedBadge, includedPerks = [], groupMatchLabel, vibeTags = [], walkabilitySummary }) => (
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
      <section aria-label="Neighborhood and getting around" className="rounded border p-2 text-xs space-y-1">
        <div className="font-semibold">Neighborhood &amp; getting around</div>
        {vibeTags.length > 0 && <div>{vibeTags.join(' · ')}</div>}
        {walkabilitySummary && <p className="text-slate-600">{walkabilitySummary}</p>}
      </section>
    )}
  </div>
);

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
