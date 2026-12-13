import React, { useState } from 'react';
import { useTranslation } from '@/hooks/useTranslation';

export interface ArrivalGuidePhoto {
  caption: string;
  photoUrl: string;
}

export interface ArrivalPhotoGuideCardProps {
  photos?: ArrivalGuidePhoto[] | null;
  canReveal?: boolean;
}

/**
 * GUEST-113: Step-by-step arrival photos (gate, parking, lockbox/door latch)
 * revealed ONLY when the host's arrival reveal window is open (`canReveal === true`).
 */
export const ArrivalPhotoGuideCard: React.FC<ArrivalPhotoGuideCardProps> = ({
  photos,
  canReveal = false,
}) => {
  const { t } = useTranslation();
  const [activeIndex, setActiveIndex] = useState(0);

  if (!canReveal) return null;

  const validPhotos = (photos ?? []).filter(
    (p) => p && typeof p.photoUrl === 'string' && p.photoUrl.trim().length > 0,
  );
  if (validPhotos.length === 0) return null;

  const safeIdx = Math.min(activeIndex, validPhotos.length - 1);
  const current = validPhotos[safeIdx];

  return (
    <section
      data-testid="arrival-photo-guide-card"
      aria-label={t('sweep.arrivalPhotoGuide')}
      className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-bold text-slate-900">{t('sweep.arrivalPhotoGuide')}</h3>
        <span className="text-xs font-medium text-slate-500">
          {t('checkout.stepPrefix')} {safeIdx + 1} of {validPhotos.length}
        </span>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
        <img
          src={current.photoUrl}
          alt={current.caption || t('sweep.arrivalStep', { value1: safeIdx + 1 })}
          className="w-full max-h-[280px] object-cover"
          loading="lazy"
        />
        <div className="p-3 bg-white border-t border-slate-100">
          <p data-testid="arrival-photo-caption" className="text-sm font-medium text-slate-800">
            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-slate-900 text-white text-xs font-bold mr-2">
              {safeIdx + 1}
            </span>
            {current.caption || `Step ${safeIdx + 1}`}
          </p>
        </div>
      </div>

      {validPhotos.length > 1 && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            data-testid="arrival-photo-prev"
            disabled={safeIdx === 0}
            onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 disabled:opacity-40"
          >
            {t('sweep.previous')}
          </button>
          <div className="flex gap-1.5">
            {validPhotos.map((_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={t('sweep.goToArrivalStep', { value1: idx + 1 })}
                onClick={() => setActiveIndex(idx)}
                className={`w-2.5 h-2.5 rounded-full ${
                  idx === safeIdx ? 'bg-slate-900' : 'bg-slate-300'
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            data-testid="arrival-photo-next"
            disabled={safeIdx === validPhotos.length - 1}
            onClick={() => setActiveIndex((i) => Math.min(validPhotos.length - 1, i + 1))}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 disabled:opacity-40"
          >
            {t('common.next')}
          </button>
        </div>
      )}
    </section>
  );
};

export default ArrivalPhotoGuideCard;
