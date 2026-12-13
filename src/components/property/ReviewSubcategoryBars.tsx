import React from 'react';
import { translate } from '@/i18n/i18n';

export interface ReviewSubcategoryScores {
  cleanliness?: number | null;
  accuracy?: number | null;
  checkin?: number | null;
  communication?: number | null;
  location?: number | null;
  value?: number | null;
}

export interface ReviewSubcategoryBarsProps {
  scores?: ReviewSubcategoryScores | null;
}

const SUBCATEGORY_LABELS: { key: keyof ReviewSubcategoryScores; label: string }[] = [
  { key: 'cleanliness', get label() { return translate('reviews.cleanliness'); } },
  { key: 'accuracy', get label() { return translate('propertyDetails.subAccuracy'); } },
  { key: 'checkin', label: 'Check-in' },
  { key: 'communication', get label() { return translate('propertyDetails.subCommunication'); } },
  { key: 'location', get label() { return translate('footer.navLocation'); } },
  { key: 'value', get label() { return translate('reviewSubmit.subValue'); } },
];

/**
 * MKT-084: Renders 6-category guest review score bars strictly from visible (>= 4★) averages.
 * Omits any category whose score is null, undefined, or <= 0.
 */
export const ReviewSubcategoryBars: React.FC<ReviewSubcategoryBarsProps> = ({ scores }) => {
  if (!scores) return null;

  const populated = SUBCATEGORY_LABELS.filter(({ key }) => {
    const val = scores[key];
    return typeof val === 'number' && Number.isFinite(val) && val > 0;
  });

  if (populated.length === 0) return null;

  return (
    <div
      data-testid="review-subcategory-bars"
      className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 py-3"
    >
      {populated.map(({ key, label }) => {
        const raw = scores[key] as number;
        const clamped = Math.min(5, Math.max(0, raw));
        const pct = Math.round((clamped / 5) * 100);
        return (
          <div
            key={key}
            data-testid={`review-subcategory-${key}`}
            className="flex items-center justify-between gap-3"
          >
            <span className="text-sm text-text-secondary min-w-[110px]">{label}</span>
            <div className="flex items-center gap-2 flex-1 max-w-[180px]">
              <div className="h-1.5 flex-1 rounded-full bg-gray-200 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gray-900"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span className="text-xs font-semibold text-text-primary w-7 text-right">
                {clamped.toFixed(1)}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default ReviewSubcategoryBars;
