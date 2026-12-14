import React from "react";
import { useTranslation } from '@/hooks/useTranslation';

export interface NearbyLandmarkItem {
  name: string;
  category?: string | null;
  distanceKm: number;
}

export interface PropertyNearbyLandmarksProps {
  landmarks?: NearbyLandmarkItem[] | null;
}

function formatDistance(km: number): string {
  if (!Number.isFinite(km) || km < 0) return "";
  if (km < 1) {
    return `${Math.round(km * 1000)} m`;
  }
  return `${km.toFixed(1)} km`;
}

export const PropertyNearbyLandmarks: React.FC<PropertyNearbyLandmarksProps> = ({ landmarks }) => {
  const { t } = useTranslation();
  if (!Array.isArray(landmarks) || landmarks.length === 0) {
    return null;
  }

  const valid = landmarks
    .filter((l) => l && typeof l.name === "string" && l.name.trim().length > 0 && typeof l.distanceKm === "number" && Number.isFinite(l.distanceKm))
    .slice()
    .sort((a, b) => a.distanceKm - b.distanceKm);

  if (valid.length === 0) {
    return null;
  }

  return (
    <section
      className="pp-section"
      aria-label={t('sweep.whatSNearby')}
      data-testid="property-nearby-landmarks"
    >
      <div className="pp-section-head">
        <h2>{t('sweep.whatSNearby')}</h2>
      </div>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {valid.map((item, idx) => (
          <li
            key={`${item.name}-${idx}`}
            className="flex items-center justify-between rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm"
          >
            <div className="min-w-0 pr-2">
              <span className="font-medium text-neutral-900">{item.name}</span>
              {item.category ? (
                <span className="ml-2 text-xs text-neutral-500 capitalize">{item.category}</span>
              ) : null}
            </div>
            <span className="shrink-0 text-xs font-semibold text-neutral-700">
              {formatDistance(item.distanceKm)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default PropertyNearbyLandmarks;
