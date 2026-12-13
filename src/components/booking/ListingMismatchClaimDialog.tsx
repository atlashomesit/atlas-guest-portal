import React, { useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '@/hooks/useTranslation';

export type MismatchCategory =
  | 'photos_do_not_match'
  | 'missing_amenities'
  | 'unsafe_or_unclean'
  | 'wrong_property';

export interface MismatchClaimSubmission {
  category: MismatchCategory;
  description: string;
  photoUrls?: string[];
}

export interface MismatchClaimOutcome {
  ok: boolean;
  rebookingAssistUrl?: string | null;
  marketplaceRebookingAssistUrl?: string | null;
  error?: string;
}

interface ListingMismatchClaimDialogProps {
  /** Whether a non-cancelled stay is eligible to file a new mismatch claim. */
  canClaim: boolean;
  /** Whether a mismatch claim is already open on this stay. */
  hasExistingClaim?: boolean | null;
  /** Signed Rebooking Assist URL when a mismatch claim is already open. */
  existingRebookingAssistUrl?: string | null;
  /** Submits the mismatch report to the backend using the guest's signed booking token. */
  onSubmitClaim: (payload: MismatchClaimSubmission) => Promise<MismatchClaimOutcome>;
  /** Optional prefix for testids to distinguish YourBooking vs BookingConfirmation surfaces. */
  testIdPrefix?: string;
}

const CATEGORIES: Array<{ value: MismatchCategory; labelKey: string }> = [
  { value: 'photos_do_not_match', labelKey: 'rebookingAssist.catPhotos' },
  { value: 'missing_amenities', labelKey: 'rebookingAssist.catAmenities' },
  { value: 'unsafe_or_unclean', labelKey: 'rebookingAssist.catUnsafe' },
  { value: 'wrong_property', labelKey: 'rebookingAssist.catWrongProperty' },
];

export const ListingMismatchClaimDialog: React.FC<ListingMismatchClaimDialogProps> = ({
  canClaim,
  hasExistingClaim,
  existingRebookingAssistUrl,
  onSubmitClaim,
  testIdPrefix = 'mismatch-claim',
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const titleId = useId();
  const descId = useId();
  const photosId = useId();

  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<MismatchCategory>('photos_do_not_match');
  const [description, setDescription] = useState('');
  const [photosText, setPhotosText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (hasExistingClaim && existingRebookingAssistUrl) {
    return (
      <div
        data-testid={`${testIdPrefix}-active-banner`}
        role="status"
        className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 space-y-2.5"
      >
        <p className="font-semibold">{t('rebookingAssist.mismatchBannerTitle')}</p>
        <p className="text-xs text-amber-900">{t('rebookingAssist.mismatchBannerBody')}</p>
        <a
          href={existingRebookingAssistUrl}
          data-testid={`${testIdPrefix}-view-options`}
          className="inline-flex min-h-[44px] items-center rounded-xl bg-amber-900 px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
        >
          {t('rebookingAssist.mismatchViewOptionsCta')}
        </a>
      </div>
    );
  }

  if (!canClaim) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const trimmed = description.trim();
    if (trimmed.length < 10) {
      setError(t('rebookingAssist.mismatchDescTooShort'));
      return;
    }
    const photoUrls = photosText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 5);

    setSubmitting(true);
    setError(null);
    try {
      const outcome = await onSubmitClaim({
        category,
        description: trimmed,
        ...(photoUrls.length > 0 ? { photoUrls } : {}),
      });
      if (!outcome.ok) {
        setError(outcome.error || t('rebookingAssist.mismatchSubmitFailed'));
        return;
      }
      const targetUrl = outcome.marketplaceRebookingAssistUrl || outcome.rebookingAssistUrl;
      setOpen(false);
      if (targetUrl) {
        navigate(targetUrl);
      }
    } catch {
      setError(t('rebookingAssist.mismatchSubmitFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div
        data-testid={`${testIdPrefix}-card`}
        className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-2.5"
      >
        <p className="text-xs text-amber-950 leading-relaxed">
          {t('rebookingAssist.mismatchCardHelper')}
        </p>
        <button
          type="button"
          data-testid={`${testIdPrefix}-trigger`}
          onClick={() => {
            setError(null);
            setOpen(true);
          }}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-amber-400 bg-white px-4 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100/60"
        >
          {t('rebookingAssist.mismatchTrigger')}
        </button>
      </div>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          data-testid={`${testIdPrefix}-dialog`}
        >
          <div className="w-full max-w-lg rounded-2xl bg-bg-surface border border-border-subtle p-5 sm:p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id={titleId} className="text-lg font-bold text-text-primary">
                  {t('rebookingAssist.mismatchDialogTitle')}
                </h2>
                <p className="text-xs text-text-secondary mt-1">
                  {t('rebookingAssist.mismatchDialogSubtitle')}
                </p>
              </div>
              <button
                type="button"
                aria-label={t('rebookingAssist.closeDialog')}
                data-testid={`${testIdPrefix}-close`}
                onClick={() => setOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded-lg border border-border-subtle px-2.5 py-1 text-xs font-semibold text-text-secondary hover:bg-bg-muted"
              >
                {t('rebookingAssist.closeDialog')}
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <fieldset className="space-y-2">
                <legend className="text-xs font-semibold text-text-primary">
                  {t('rebookingAssist.mismatchCategoryLabel')}
                </legend>
                <div className="grid grid-cols-1 gap-2">
                  {CATEGORIES.map((opt) => (
                    <label
                      key={opt.value}
                      className={`flex items-center gap-2.5 min-h-[44px] rounded-xl border px-3 py-2 text-xs font-medium cursor-pointer ${
                        category === opt.value
                          ? 'border-amber-600 bg-amber-50 text-amber-950'
                          : 'border-border-subtle bg-bg-surface text-text-primary'
                      }`}
                    >
                      <input
                        type="radio"
                        name="mismatch-category"
                        value={opt.value}
                        checked={category === opt.value}
                        onChange={() => setCategory(opt.value)}
                        data-testid={`${testIdPrefix}-cat-${opt.value}`}
                      />
                      <span>{t(opt.labelKey)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div>
                <label htmlFor={descId} className="block text-xs font-semibold text-text-primary mb-1">
                  {t('rebookingAssist.mismatchDescLabel')}
                </label>
                <textarea
                  id={descId}
                  data-testid={`${testIdPrefix}-description`}
                  rows={4}
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={t('rebookingAssist.mismatchDescPlaceholder')}
                  className="w-full rounded-xl border border-border-subtle bg-bg-surface px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label htmlFor={photosId} className="block text-xs font-semibold text-text-primary mb-1">
                  {t('rebookingAssist.mismatchPhotosLabel')}
                </label>
                <textarea
                  id={photosId}
                  data-testid={`${testIdPrefix}-photos`}
                  rows={2}
                  value={photosText}
                  onChange={(e) => setPhotosText(e.target.value)}
                  placeholder={t('rebookingAssist.mismatchPhotosPlaceholder')}
                  className="w-full rounded-xl border border-border-subtle bg-bg-surface px-3 py-2 text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                <p className="text-[11px] text-text-muted mt-1">
                  {t('rebookingAssist.mismatchPhotosHint')}
                </p>
              </div>

              {error && (
                <p role="alert" data-testid={`${testIdPrefix}-error`} className="text-xs font-medium text-red-700">
                  {error}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="min-h-[44px] rounded-xl border border-border-subtle px-4 py-2 text-xs font-semibold text-text-secondary hover:bg-bg-muted"
                >
                  {t('rebookingAssist.closeDialog')}
                </button>
                <button
                  type="submit"
                  data-testid={`${testIdPrefix}-submit`}
                  disabled={submitting}
                  className="min-h-[44px] rounded-xl bg-black px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60"
                >
                  {submitting ? t('rebookingAssist.mismatchSubmitting') : t('rebookingAssist.mismatchSubmitCta')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};

export default ListingMismatchClaimDialog;
