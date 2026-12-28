import React, { useEffect, useRef, useState } from 'react';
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

export interface ArrivalConditionPhotoItem {
  id: string;
  bookingRef?: string;
  fileName: string;
  mimeType?: string;
  sizeBytes?: number;
  caption?: string | null;
  storageUri?: string;
  uploadedAtUtc?: string;
  previewUrl?: string | null;
}

const MAX_ARRIVAL_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * GUEST-173: Reads a selected image file into pure base64 bytes (for API Convert.FromBase64String)
 * plus a data URL preview, compressing oversized (>1.5 MB) photos via canvas when available.
 */
export async function encodeArrivalPhotoFile(
  file: File,
): Promise<{ fileName: string; base64Content: string; previewDataUrl: string }> {
  const mime = file.type && ALLOWED_IMAGE_MIME_TYPES.has(file.type.toLowerCase()) ? file.type : 'image/jpeg';
  let base64Content: string;
  let previewDataUrl: string;

  if (typeof file.arrayBuffer === 'function') {
    const buf = await file.arrayBuffer();
    base64Content = arrayBufferToBase64(buf);
    previewDataUrl = `data:${mime};base64,${base64Content}`;
  } else {
    previewDataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('File read failed'));
      reader.readAsDataURL(file);
    });
    const commaIdx = previewDataUrl.indexOf(',');
    base64Content = commaIdx >= 0 ? previewDataUrl.slice(commaIdx + 1) : previewDataUrl;
  }

  // Best-effort client-side JPEG compression for large mobile camera captures (>1.5 MB)
  if (
    file.size > 1_500_000 &&
    typeof document !== 'undefined' &&
    typeof Image !== 'undefined' &&
    previewDataUrl.startsWith('data:image/')
  ) {
    try {
      const compressedDataUrl = await new Promise<string | null>((resolve) => {
        const img = new Image();
        img.onload = () => {
          try {
            const maxDim = 1600;
            const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round((img.width || 1) * scale));
            canvas.height = Math.max(1, Math.round((img.height || 1) * scale));
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(null);
              return;
            }
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const out = canvas.toDataURL('image/jpeg', 0.82);
            resolve(out.startsWith('data:image/jpeg;base64,') ? out : null);
          } catch {
            resolve(null);
          }
        };
        img.onerror = () => resolve(null);
        img.src = previewDataUrl;
      });
      if (compressedDataUrl) {
        const commaIdx = compressedDataUrl.indexOf(',');
        const compressedB64 = commaIdx >= 0 ? compressedDataUrl.slice(commaIdx + 1) : '';
        if (compressedB64.length > 0 && compressedB64.length < base64Content.length) {
          base64Content = compressedB64;
          previewDataUrl = compressedDataUrl;
        }
      }
    } catch {
      /* keep original encoded bytes */
    }
  }

  return {
    fileName: file.name || 'arrival-photo.jpg',
    base64Content,
    previewDataUrl,
  };
}

function isRenderablePhotoSrc(uri?: string | null): boolean {
  if (!uri) return false;
  return /^(https?:\/\/|data:image\/|\/)/i.test(uri.trim());
}

/** GUEST-163 / GUEST-173: Timestamped arrival condition photo upload card (max 5 photos) */
export const ArrivalConditionPhotosCard: React.FC<{
  existingCount?: number;
  photos?: ArrivalConditionPhotoItem[];
  loadingPhotos?: boolean;
  onUpload?: (
    fileName: string,
    caption: string,
    base64Content: string,
    previewDataUrl?: string,
  ) => void | Promise<void>;
}> = ({ existingCount = 0, photos, loadingPhotos = false, onUpload }) => {
  const { t, formatDate } = useTranslation();
  const [localPhotos, setLocalPhotos] = useState<ArrivalConditionPhotoItem[]>([]);
  const [caption, setCaption] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedPreview, setSelectedPreview] = useState<string | null>(null);
  const [selectedBase64, setSelectedBase64] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const displayedPhotos = photos ?? localPhotos;
  const count = Math.max(existingCount, displayedPhotos.length);

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    setValidationError(null);
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      setSelectedPreview(null);
      setSelectedBase64('');
      return;
    }
    if (file.type && !ALLOWED_IMAGE_MIME_TYPES.has(file.type.toLowerCase())) {
      setValidationError(t('guestWaveFeatures.photoUnsupportedType'));
      setSelectedFile(null);
      setSelectedPreview(null);
      setSelectedBase64('');
      return;
    }
    if (file.size > MAX_ARRIVAL_PHOTO_BYTES) {
      setValidationError(t('guestWaveFeatures.photoTooLarge'));
      setSelectedFile(null);
      setSelectedPreview(null);
      setSelectedBase64('');
      return;
    }
    try {
      const encoded = await encodeArrivalPhotoFile(file);
      if (!encoded.base64Content) {
        setValidationError(t('guestWaveFeatures.photoUnsupportedType'));
        return;
      }
      setSelectedFile(file);
      setSelectedPreview(encoded.previewDataUrl);
      setSelectedBase64(encoded.base64Content);
    } catch {
      setValidationError(t('guestWaveFeatures.requestCouldNotComplete'));
    }
  };

  const handleSubmitUpload = async () => {
    if (count >= 5 || !selectedFile || !selectedBase64) return;
    setUploading(true);
    setValidationError(null);
    try {
      const trimmedCaption = caption.trim();
      await onUpload?.(selectedFile.name, trimmedCaption, selectedBase64, selectedPreview ?? undefined);
      if (!photos) {
        setLocalPhotos((prev) => [
          ...prev,
          {
            id: `local-${Date.now()}-${prev.length + 1}`,
            fileName: selectedFile.name,
            caption: trimmedCaption || null,
            previewUrl: selectedPreview,
            uploadedAtUtc: new Date().toISOString(),
          },
        ]);
      }
      setCaption('');
      setSelectedFile(null);
      setSelectedPreview(null);
      setSelectedBase64('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    } finally {
      setUploading(false);
    }
  };

  return (
    <section
      data-testid="arrival-condition-photos-card"
      aria-label={t('guestWaveFeatures.arrivalConditionPhotos')}
      className="rounded-lg border p-3 space-y-2.5"
    >
      <h4 className="text-sm font-semibold">
        {`${t('guestWaveFeatures.arrivalConditionPhotos')} (${count}/5)`}
      </h4>

      <div className="space-y-2">
        <label className="inline-flex min-h-[44px] w-full sm:w-auto cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100">
          <span aria-hidden="true">📷</span>
          <span>{selectedFile ? selectedFile.name : t('guestWaveFeatures.chooseArrivalPhoto')}</span>
          <input
            ref={fileInputRef}
            data-testid="arrival-photo-file-input"
            aria-label={t('guestWaveFeatures.chooseArrivalPhoto')}
            type="file"
            accept="image/*"
            capture="environment"
            disabled={count >= 5 || uploading}
            onChange={(e) => void handleFileChange(e)}
            className="sr-only"
          />
        </label>

        {selectedPreview && (
          <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white p-2">
            <img
              src={selectedPreview}
              alt={t('guestWaveFeatures.selectedPhotoPreview')}
              data-testid="arrival-photo-selected-preview"
              className="h-14 w-14 shrink-0 rounded object-cover"
            />
            <span className="truncate text-xs text-slate-700">{selectedFile?.name}</span>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <input
            aria-label={t('guestWaveFeatures.photoCaption')}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder={t('guestWaveFeatures.photoCaptionPlaceholder')}
            className="min-h-[44px] min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-xs"
          />
          <button
            type="button"
            data-testid="arrival-photo-upload-btn"
            disabled={count >= 5 || uploading || !selectedFile || !selectedBase64}
            onClick={() => void handleSubmitUpload()}
            className="min-h-[44px] shrink-0 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white disabled:opacity-40"
          >
            {uploading ? t('guestWaveFeatures.uploadingPhoto') : t('guestWaveFeatures.addArrivalPhoto')}
          </button>
        </div>

        {validationError && (
          <p role="alert" data-testid="arrival-photo-validation-error" className="text-xs text-red-700">
            {validationError}
          </p>
        )}
      </div>

      {loadingPhotos && (
        <p role="status" className="text-xs text-slate-500">
          {t('guestWaveFeatures.loadingArrivalPhotos')}
        </p>
      )}

      {displayedPhotos.length > 0 && (
        <div
          data-testid="arrival-photos-grid"
          className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1"
        >
          {displayedPhotos.map((photo) => {
            const imgSrc = isRenderablePhotoSrc(photo.previewUrl)
              ? photo.previewUrl!
              : isRenderablePhotoSrc(photo.storageUri)
                ? photo.storageUri!
                : null;
            return (
              <figure
                key={photo.id}
                data-testid="arrival-photo-thumbnail"
                className="overflow-hidden rounded-lg border border-slate-200 bg-white"
              >
                {imgSrc ? (
                  <img
                    src={imgSrc}
                    alt={t('guestWaveFeatures.savedArrivalPhotoAlt', { name: photo.fileName })}
                    className="h-24 w-full object-cover"
                  />
                ) : (
                  <div className="flex h-24 w-full items-center justify-center bg-slate-100 text-xs font-medium text-slate-600 px-2 text-center break-all">
                    {photo.fileName}
                  </div>
                )}
                <figcaption className="p-1.5 space-y-0.5">
                  <div className="truncate text-[11px] font-medium text-slate-800">{photo.fileName}</div>
                  {photo.caption && (
                    <div className="line-clamp-2 text-[11px] text-slate-600">{photo.caption}</div>
                  )}
                  {photo.uploadedAtUtc && (
                    <div className="text-[10px] text-slate-400">
                      {formatDate(photo.uploadedAtUtc, { day: 'numeric', month: 'short' })}
                    </div>
                  )}
                </figcaption>
              </figure>
            );
          })}
        </div>
      )}
    </section>
  );
};

/** GUEST-164: Post-booking email opt-in & forward receipt/GST invoice to company accounts */
export const EmailOptInAndReceiptForwardCard: React.FC<{
  canEditB2bGst?: boolean;
  canIssueGstInvoice?: boolean;
  onSaveEmail: (email: string) => void;
  onForwardReceipt: (accountsEmail: string) => void;
}> = ({ canEditB2bGst, canIssueGstInvoice, onSaveEmail, onForwardReceipt }) => {
  const { t } = useTranslation();
  const [guestEmail, setGuestEmail] = useState('');
  const [accountsEmail, setAccountsEmail] = useState('');
  const supportsGstInvoice = Boolean(canIssueGstInvoice ?? canEditB2bGst);

  return (
    <section aria-label={t('guestWaveFeatures.emailUpdatesAndForwarding')} className="rounded-lg border p-3 space-y-3">
      <div className="space-y-1">
        <div className="text-xs font-semibold">
          {supportsGstInvoice
            ? t('guestWaveFeatures.getEmailUpdatesAndInvoices')
            : t('guestWaveFeatures.getEmailUpdatesAndReceipts')}
        </div>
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

/** GUEST-165 / STAY-020-FE: Downloadable signed digital Guest Registration Card & Rental Agreement PDF */
export const SignedRegistrationPdfButton: React.FC<{
  isSigned: boolean;
  pdfUrl?: string;
  bookingRef?: string | null;
  token?: string | null;
  testId?: string;
  className?: string;
}> = ({ isSigned, pdfUrl, bookingRef, token, testId = 'signed-registration-pdf-btn', className }) => {
  const { t } = useTranslation();
  if (!isSigned) return null;

  const trimmedToken = token?.trim() ?? '';
  let resolvedHref = pdfUrl?.trim() ?? '';
  if (!resolvedHref && bookingRef?.trim()) {
    const encodedRef = encodeURIComponent(bookingRef.trim());
    const qs = trimmedToken ? `?t=${encodeURIComponent(trimmedToken)}` : '';
    resolvedHref = buildApiUrl(`/api/public/bookings/${encodedRef}/registration-agreement.pdf${qs}`);
  } else if (resolvedHref && trimmedToken && !/[?&]t=/.test(resolvedHref)) {
    resolvedHref = `${resolvedHref}${resolvedHref.includes('?') ? '&' : '?'}t=${encodeURIComponent(trimmedToken)}`;
  }

  if (!resolvedHref) return null;

  return (
    <a
      href={resolvedHref}
      target="_blank"
      rel="noopener noreferrer"
      download
      data-testid={testId}
      className={
        className ??
        'inline-flex min-h-[40px] items-center justify-center rounded-lg border border-border-subtle bg-bg-surface px-3 py-1.5 text-xs font-medium text-text-primary hover:border-brand-primary transition-colors'
      }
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
  canEditB2bGst?: boolean;
  canIssueGstInvoice?: boolean;
}> = ({
  bookingRef,
  bookingToken,
  hasSmartLock = false,
  isActiveStay = false,
  doorLabel,
  isRegistrationSigned = false,
  canEditB2bGst,
  canIssueGstInvoice,
}) => {
  const { t } = useTranslation();
  const supportsGstInvoice = Boolean(canIssueGstInvoice ?? canEditB2bGst);
  const [expanded, setExpanded] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [arrivalPhotos, setArrivalPhotos] = useState<ArrivalConditionPhotoItem[]>([]);
  const [loadingArrivalPhotos, setLoadingArrivalPhotos] = useState(false);
  const loadedPhotosRef = useRef<string | null>(null);

  const encodedRef = bookingRef ? encodeURIComponent(bookingRef) : '';
  const encodedToken = bookingToken ? encodeURIComponent(bookingToken) : '';

  useEffect(() => {
    if (!expanded || !encodedRef || !encodedToken) return;
    const loadKey = `${encodedRef}:${encodedToken}`;
    if (loadedPhotosRef.current === loadKey) return;
    loadedPhotosRef.current = loadKey;

    let cancelled = false;
    setLoadingArrivalPhotos(true);
    fetch(
      buildApiUrl(`/api/public/bookings/${encodedRef}/arrival-condition-photos?t=${encodedToken}`),
      {
        headers: {
          ...getApiHeaders(),
          Accept: 'application/json',
          'X-Booking-Token': bookingToken,
        },
      },
    )
      .then(async (res) => {
        if (!res.ok) return [];
        const body = (await res.json().catch(() => [])) as unknown;
        return Array.isArray(body) ? (body as ArrivalConditionPhotoItem[]) : [];
      })
      .then((rows) => {
        if (!cancelled) setArrivalPhotos(rows);
      })
      .catch(() => {
        /* keep existing photos */
      })
      .finally(() => {
        if (!cancelled) setLoadingArrivalPhotos(false);
      });

    return () => {
      cancelled = true;
    };
  }, [bookingToken, encodedRef, encodedToken, expanded]);

  if (!bookingRef || !bookingToken) return null;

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

  const handleArrivalPhotoUpload = async (
    fileName: string,
    caption: string,
    base64Content: string,
    previewDataUrl?: string,
  ) => {
    if (!base64Content.trim()) {
      setFeedback(t('guestWaveFeatures.photoUnsupportedType'));
      return;
    }
    try {
      const res = await fetch(
        buildApiUrl(`/api/public/bookings/${encodedRef}/arrival-condition-photos?t=${encodedToken}`),
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ fileName, base64Content, caption }),
        },
      );
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
        setFeedback(errBody?.error || t('guestWaveFeatures.requestCouldNotComplete'));
        return;
      }
      const created = (await res.json().catch(() => null)) as ArrivalConditionPhotoItem | null;
      const item: ArrivalConditionPhotoItem = created
        ? { ...created, previewUrl: previewDataUrl ?? created.previewUrl ?? null }
        : {
            id: `uploaded-${Date.now()}`,
            fileName,
            caption: caption || null,
            previewUrl: previewDataUrl ?? null,
            uploadedAtUtc: new Date().toISOString(),
          };
      setArrivalPhotos((prev) => [...prev, item]);
      setFeedback(t('guestWaveFeatures.arrivalPhotoSaved'));
    } catch {
      setFeedback(t('guestWaveFeatures.requestCouldNotComplete'));
    }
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
        body: JSON.stringify({
          recipientEmail,
          documentType: supportsGstInvoice ? 'gst_invoice' : 'receipt',
        }),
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
            <ArrivalConditionPhotosCard
              photos={arrivalPhotos}
              loadingPhotos={loadingArrivalPhotos}
              onUpload={handleArrivalPhotoUpload}
            />
            <EmailOptInAndReceiptForwardCard
              canEditB2bGst={canEditB2bGst}
              canIssueGstInvoice={supportsGstInvoice}
              onSaveEmail={handleSaveEmail}
              onForwardReceipt={handleForwardReceipt}
            />
            <SignedRegistrationPdfButton
              isSigned={isRegistrationSigned}
              pdfUrl={registrationPdfUrl}
              token={bookingToken}
              testId="wave20-signed-registration-pdf-btn"
            />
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
    <section
      data-testid="verified-traveler-photo-strip"
      aria-label={t('guestWaveFeatures.verifiedTravelerPhotos')}
      className="space-y-2"
    >
      <button
        type="button"
        data-testid="verified-traveler-photo-filter-btn"
        aria-pressed={onlyPhotos}
        onClick={() => {
          const next = !onlyPhotos;
          setOnlyPhotos(next);
          onToggleFilter?.(next);
        }}
        className={`min-h-[44px] rounded-full border px-3 py-1 text-xs font-medium ${onlyPhotos ? 'bg-slate-900 text-white' : 'bg-white text-slate-800'}`}
      >
        {`${t('guestWaveFeatures.withGuestPhotos')} (${visible.length})`}
      </button>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {visible.map((p) => (
          <img
            key={`${p.reviewId}-${p.photoUrl}`}
            src={p.photoUrl}
            alt={t('guestWaveFeatures.verifiedStayPhotoBy', { guestName: p.guestName })}
            className="h-16 w-16 shrink-0 rounded object-cover"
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
  const hasAny =
    Boolean(replySpeedBadge) ||
    includedPerks.length > 0 ||
    Boolean(groupMatchLabel) ||
    vibeTags.length > 0 ||
    Boolean(walkabilitySummary);
  if (!hasAny) return null;

  return (
    <div data-testid="marketplace-wave20-badges" className="space-y-2">
      {(replySpeedBadge || includedPerks.length > 0) && (
        <div className="flex flex-wrap gap-1.5 text-xs">
          {replySpeedBadge && (
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-800">{replySpeedBadge}</span>
          )}
          {includedPerks.slice(0, 3).map((p) => (
            <span key={p.code} className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-800">{p.label}</span>
          ))}
        </div>
      )}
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
