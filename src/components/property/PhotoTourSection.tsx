import React, { useState } from 'react';
import { useTranslation } from '@/hooks/useTranslation';

export interface PhotoTourSpace {
  spaceLabel: string;
  spaceType?: string;
  photoUrls: string[];
}

export interface RoomTaggedPhotoLike {
  url?: string | null;
  roomTag?: string | null;
  roomLabel?: string | null;
  sortOrder?: number | null;
}

/**
 * CLU-113: Builds ordered PhotoTourSpace[] from either an explicit photoTour array
 * or tagged property/listing photos (preserving tag order via sortOrder).
 * Returns an empty array when nothing is tagged so pages fall back cleanly.
 */
export function buildPhotoTourSpaces(
  existingTour?: PhotoTourSpace[] | null,
  photos?: RoomTaggedPhotoLike[] | null,
): PhotoTourSpace[] {
  if (Array.isArray(existingTour) && existingTour.length > 0) {
    return existingTour;
  }
  if (!Array.isArray(photos) || photos.length === 0) {
    return [];
  }
  const ordered = [...photos].sort((a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999));
  const map = new Map<string, string[]>();
  for (const p of ordered) {
    const label = (p?.roomTag ?? p?.roomLabel ?? '').trim();
    const url = (p?.url ?? '').trim();
    if (!label || !url) continue;
    const list = map.get(label) ?? [];
    if (!list.includes(url)) list.push(url);
    map.set(label, list);
  }
  return Array.from(map.entries()).map(([spaceLabel, photoUrls]) => ({
    spaceLabel,
    photoUrls,
  }));
}

export interface PhotoTourSectionProps {
  photoTour?: PhotoTourSpace[] | null;
}

/**
 * MKT-083: Room-by-room Photo Tour organizing listing photos into named spaces
 * (Bedrooms, Kitchen, Living Area, Bathrooms, Outdoors) with jump pills.
 * Falls back cleanly (renders nothing) when no tagged spaces are provided.
 */
export const PhotoTourSection: React.FC<PhotoTourSectionProps> = ({ photoTour }) => {
  const { t } = useTranslation();
  const validSpaces = (photoTour ?? []).filter(
    (s) => s && typeof s.spaceLabel === 'string' && s.spaceLabel.trim().length > 0 && Array.isArray(s.photoUrls) && s.photoUrls.length > 0,
  );

  const [selectedSpaceIdx, setSelectedSpaceIdx] = useState<number>(0);

  if (validSpaces.length === 0) return null;

  const activeSpace = validSpaces[Math.min(selectedSpaceIdx, validSpaces.length - 1)];

  return (
    <section
      data-testid="photo-tour-section"
      aria-label={t('sweep.roomByRoomPhotoTour')}
      className="rounded-2xl border border-border-subtle bg-bg-surface p-4 sm:p-6 space-y-4 shadow-level1"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg sm:text-xl font-bold text-text-primary">
          {t('sweep.explorePhotoTour')}
        </h2>
        <span className="inline-flex items-center rounded-full bg-bg-muted px-2.5 py-1 text-xs font-medium text-text-secondary">
          {validSpaces.length} {validSpaces.length === 1 ? 'space' : 'spaces'}
        </span>
      </div>

      {/* Space jump pills */}
      <div
        role="tablist"
        aria-label={t('sweep.spacesInThisStay')}
        data-testid="photo-tour-space-pills"
        className="flex flex-nowrap sm:flex-wrap gap-2 overflow-x-auto pb-1 -mx-1 px-1"
      >
        {validSpaces.map((space, idx) => {
          const isActive = idx === selectedSpaceIdx;
          return (
            <button
              key={`${space.spaceLabel}-${idx}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`photo-tour-pill-${idx}`}
              onClick={() => setSelectedSpaceIdx(idx)}
              className={`min-h-[44px] rounded-full px-4 py-2 text-xs font-semibold transition-colors border whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand,#c2410c)] focus-visible:ring-offset-2 ${
                isActive
                  ? 'bg-text-primary text-bg-surface border-text-primary shadow-sm'
                  : 'bg-bg-surface text-text-secondary border-border-default hover:border-text-primary hover:text-text-primary'
              }`}
            >
              {space.spaceLabel} ({space.photoUrls.length})
            </button>
          );
        })}
      </div>

      {/* Active space photos */}
      <div data-testid="photo-tour-active-space" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-text-primary">{activeSpace.spaceLabel}</h3>
          <span className="text-xs text-text-muted">
            {activeSpace.photoUrls.length} {activeSpace.photoUrls.length === 1 ? 'photo' : 'photos'}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {activeSpace.photoUrls.map((url, photoIdx) => (
            <div
              key={`${url}-${photoIdx}`}
              className="group aspect-[4/3] overflow-hidden rounded-xl border border-border-subtle bg-bg-muted"
            >
              <img
                src={url}
                alt={`${activeSpace.spaceLabel} photo ${photoIdx + 1}`}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
              />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default PhotoTourSection;
