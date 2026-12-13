import React from 'react';
import HostelDormBadge, { formatBedType } from './HostelDormBadge';
import { dormNeedsAgeAcknowledgement, type DormGenderPolicy } from '@/utils/dormListing';
import { useTranslation } from '@/hooks/useTranslation';
import { translate } from '@/i18n/i18n';

const DORM_GENDER_FILTERS = ['All', 'Mixed Dorm', 'Female Only', 'Male Only'] as const;
export type DormGenderFilter = (typeof DORM_GENDER_FILTERS)[number];

/** HSL-083: Standard backpacker bunk & dorm amenity filter chips */
export const BACKPACKER_AMENITY_FILTERS = [
  { key: 'en-suite', label: 'En-suite', matchTerms: ['en-suite', 'ensuite', 'en-suite bathroom'] },
  { key: 'privacy-curtain', get label() { return translate('sweep.privacyCurtain'); }, matchTerms: ['privacy curtain', 'curtain'] },
  { key: 'locker', get label() { return translate('sweep.locker'); }, matchTerms: ['locker', 'under-bed locker', 'personal locker'] },
  { key: 'reading-light', get label() { return translate('sweep.readingLight'); }, matchTerms: ['reading light', 'light'] },
  { key: 'power-socket', get label() { return translate('sweep.powerSocket'); }, matchTerms: ['power socket', 'socket'] },
] as const;

export type BackpackerAmenityKey = (typeof BACKPACKER_AMENITY_FILTERS)[number]['key'];

export function matchesBackpackerAmenities(
  optionAmenities: string[] | undefined,
  activeKeys: string[],
): boolean {
  if (!activeKeys || activeKeys.length === 0) return true;
  const normalized = (optionAmenities ?? []).map((a) => a.toLowerCase().trim());
  return activeKeys.every((key) => {
    const def = BACKPACKER_AMENITY_FILTERS.find((f) => f.key === key || f.label.toLowerCase() === key.toLowerCase());
    const terms = def ? def.matchTerms : [key.toLowerCase()];
    return terms.some((term) => normalized.some((a) => a.includes(term)));
  });
}

export interface DormBedOption {
  id: string | number;
  bedType: string; // e.g. "Lower Bunk", "Upper Bunk", "Single Bed"
  title?: string;
  pricePerBed?: number;
  currency?: string;
  availableBeds?: number;
  amenities?: string[];
  genderPolicy?: DormGenderPolicy | string | null;
}

export interface DormRoomSelectorProps {
  roomName?: string;
  dormGenderPolicy?: DormGenderPolicy | string | null;
  accommodationType?: string | null;
  bedOptions?: DormBedOption[];
  selectedBedId?: string | number | null;
  selectedBedsCount?: number;
  maxBedsSelectable?: number;
  selectedGenderFilter?: DormGenderFilter | string | null;
  onGenderFilterChange?: (filter: DormGenderFilter | string) => void;
  onSelectBed?: (bedId: string | number) => void;
  onCountChange?: (count: number) => void;
  /** HSL-034: Minimum age required for this dorm (e.g. 18). */
  dormMinAge?: number | null;
  /** HSL-034: Optional link to private rooms at the same property for families / under-age guests. */
  privateRoomsHref?: string | null;
  /** HSL-083: Dorm-level backpacker amenities persisted on the listing. */
  dormAmenities?: string[] | null;
  /** HSL-083: Controlled amenity filter keys (e.g. ['en-suite', 'privacy-curtain']). */
  selectedAmenityFilters?: string[];
  onAmenityFiltersChange?: (filters: string[]) => void;
  className?: string;
}

const DEFAULT_DORM_AMENITIES = [
  'Personal Locker',
  'Reading Light',
  'Power Socket',
  'Free WiFi',
  'Air Conditioning',
];

export const DormRoomSelector: React.FC<DormRoomSelectorProps> = ({
  roomName = 'Dormitory Room',
  dormGenderPolicy,
  accommodationType = 'HostelDorm',
  bedOptions = [
    { id: 'lower-bunk', bedType: 'Lower Bunk', availableBeds: 4 },
    { id: 'upper-bunk', bedType: 'Upper Bunk', availableBeds: 4 },
    { id: 'single-bed', bedType: 'Single Bed', availableBeds: 2 },
  ],
  selectedBedId,
  selectedBedsCount = 1,
  maxBedsSelectable = 8,
  selectedGenderFilter,
  onGenderFilterChange,
  onSelectBed,
  onCountChange,
  dormMinAge = null,
  privateRoomsHref = null,
  dormAmenities = null,
  selectedAmenityFilters,
  onAmenityFiltersChange,
  className = '',
}) => {
  const { t } = useTranslation();
  const [internalGenderFilter, setInternalGenderFilter] = React.useState<string>('All');
  const activeFilter = selectedGenderFilter ?? internalGenderFilter;

  const [internalAmenityFilters, setInternalAmenityFilters] = React.useState<string[]>([]);
  const activeAmenityFilters = selectedAmenityFilters ?? internalAmenityFilters;

  const handleToggleAmenityFilter = (key: string) => {
    const next = activeAmenityFilters.includes(key)
      ? activeAmenityFilters.filter((k) => k !== key)
      : [...activeAmenityFilters, key];
    setInternalAmenityFilters(next);
    onAmenityFiltersChange?.(next);
  };

  const handleClearAmenityFilters = () => {
    setInternalAmenityFilters([]);
    onAmenityFiltersChange?.([]);
  };

  const handleFilterClick = (filter: string) => {
    setInternalGenderFilter(filter);
    onGenderFilterChange?.(filter);
  };

  const displayedBedOptions = React.useMemo(() => {
    let list = bedOptions;
    if (activeFilter && activeFilter !== 'All') {
      const normalizedFilter = activeFilter.toLowerCase().replace(/[^a-z]/g, '');
      const filtered = list.filter((opt) => {
        const optPolicy = (opt.genderPolicy || dormGenderPolicy || '').toLowerCase().replace(/[^a-z]/g, '');
        if (normalizedFilter.includes('female')) return optPolicy.includes('female');
        if (normalizedFilter.includes('male')) return optPolicy.includes('male') && !optPolicy.includes('female');
        if (normalizedFilter.includes('mixed')) return optPolicy.includes('mixed') || !optPolicy;
        return true;
      });
      list = filtered.length > 0 ? filtered : list;
    }
    if (activeAmenityFilters.length > 0) {
      list = list.filter((opt) =>
        matchesBackpackerAmenities(opt.amenities ?? dormAmenities ?? DEFAULT_DORM_AMENITIES, activeAmenityFilters),
      );
    }
    return list;
  }, [bedOptions, activeFilter, dormGenderPolicy, activeAmenityFilters, dormAmenities]);

  const currentBedId = selectedBedId ?? (displayedBedOptions[0]?.id || null);

  const handleDecrease = () => {
    if (onCountChange && selectedBedsCount > 1) {
      onCountChange(selectedBedsCount - 1);
    }
  };

  const handleIncrease = () => {
    if (onCountChange && selectedBedsCount < maxBedsSelectable) {
      onCountChange(selectedBedsCount + 1);
    }
  };

  return (
    <div
      className={`rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm space-y-4 ${className}`}
      data-testid="dorm-room-selector"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-100 pb-3">
        <div>
          <h3 className="text-base font-semibold text-neutral-900" data-testid="dorm-room-title">
            {roomName}
          </h3>
          <p className="text-xs text-neutral-500 mt-0.5">
            {t('sweep.selectBedPreferenceAndQuantityFor')}
          </p>
        </div>
        <HostelDormBadge
          accommodationType={accommodationType}
          genderPolicy={dormGenderPolicy}
          dormMinAge={dormMinAge}
        />
      </div>

      {dormNeedsAgeAcknowledgement(dormMinAge) && dormMinAge! >= 18 && (
        <div
          className="rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2.5 text-xs text-rose-900 flex flex-wrap items-center justify-between gap-2"
          role="note"
          data-testid="dorm-age-restriction-notice"
        >
          <span>{t('sweep.childrenAndInfantsAreNotPermitted', { dormMinAge, dormMinAge2: dormMinAge })}</span>
          {privateRoomsHref && (
            <a
              href={privateRoomsHref}
              className="font-semibold underline text-rose-900 hover:text-rose-700 shrink-0"
              data-testid="dorm-view-private-rooms-link"
            >
              {t('sweep.viewPrivateRooms')}
            </a>
          )}
        </div>
      )}

      {/* Gender filter selector (TASK-10299109 & TASK-1039779) */}
      <div className="space-y-2 pt-1" data-testid="dorm-gender-filter-selector">
        <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500 block">
          {t('sweep.filterDormBedsByGender')}
        </span>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('sweep.genderFilter')}>
          {DORM_GENDER_FILTERS.map((filter) => {
            const isActive = activeFilter === filter;
            const filterKey = filter.toLowerCase().replace(/\s+/g, '-');
            return (
              <button
                key={filter}
                type="button"
                data-testid={`gender-filter-${filterKey}`}
                aria-pressed={isActive}
                onClick={() => handleFilterClick(filter)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors border ${
                  isActive
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                    : 'bg-neutral-50 text-neutral-700 border-neutral-200 hover:bg-neutral-100'
                }`}
              >
                {filter}
              </button>
            );
          })}
        </div>
      </div>

      {/* HSL-083: Backpacker amenity filter chips */}
      <div className="space-y-2 pt-1" data-testid="dorm-amenity-filter-selector">
        <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500 block">
          {t('sweep.filterByBackpackerAmenities')}
        </span>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('sweep.amenityFilter')}>
          {BACKPACKER_AMENITY_FILTERS.map((chip) => {
            const isActive = activeAmenityFilters.includes(chip.key);
            return (
              <button
                key={chip.key}
                type="button"
                data-testid={`amenity-filter-${chip.key}`}
                aria-pressed={isActive}
                onClick={() => handleToggleAmenityFilter(chip.key)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors border ${
                  isActive
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                    : 'bg-neutral-50 text-neutral-700 border-neutral-200 hover:bg-neutral-100'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Bed Type Selection Options */}
      <div className="space-y-3" role="radiogroup" aria-label={t('sweep.bedTypeSelection')}>
        <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500 block">
          {t('sweep.chooseBedType')}
        </span>
        {displayedBedOptions.length === 0 ? (
          <div
            className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-center text-xs text-neutral-600 space-y-2"
            data-testid="dorm-amenity-filter-empty"
          >
            <p>{t('sweep.noDormBedsMatchAllSelected')}</p>
            <button
              type="button"
              onClick={handleClearAmenityFilters}
              className="font-semibold text-indigo-600 underline hover:text-indigo-700"
              data-testid="dorm-amenity-filter-clear"
            >
              {t('sweep.clearAmenityFilters')}
            </button>
          </div>
        ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {displayedBedOptions.map((option) => {
            const isSelected = currentBedId === option.id;
            const formattedType = formatBedType(option.bedType);
            const isAvailable = option.availableBeds == null || option.availableBeds > 0;

            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={!isAvailable}
                onClick={() => onSelectBed?.(option.id)}
                className={`relative flex flex-col justify-between p-3.5 rounded-xl border text-left transition-all ${
                  isSelected
                    ? 'border-indigo-600 bg-indigo-50/60 ring-2 ring-indigo-500/20'
                    : 'border-neutral-200 hover:border-neutral-300 bg-neutral-50/40'
                } ${!isAvailable ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                data-testid={`dorm-bed-option-${option.id}`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="font-semibold text-sm text-neutral-900"
                      data-testid="dorm-bed-type-label"
                    >
                      {formattedType}
                    </span>
                    {isSelected && (
                      <span className="flex h-2 w-2 rounded-full bg-indigo-600" aria-hidden="true" />
                    )}
                  </div>
                  {option.title && (
                    <span className="text-xs text-neutral-500 mt-0.5 block">{option.title}</span>
                  )}
                  {option.amenities && option.amenities.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1" data-testid={`dorm-bed-amenities-${option.id}`}>
                      {option.amenities.map((amenity) => (
                        <span
                          key={amenity}
                          className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-700 border border-neutral-200/80"
                        >
                          {amenity}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-2.5 flex items-center justify-between text-xs">
                  {option.availableBeds != null && (
                    <span
                      className={`font-medium ${
                        option.availableBeds <= 2 ? 'text-amber-700' : 'text-neutral-500'
                      }`}
                      data-testid="dorm-bed-inventory"
                    >
                      {option.availableBeds > 0
                        ? `${option.availableBeds} bed${option.availableBeds === 1 ? '' : 's'} left`
                        : 'Sold out'}
                    </span>
                  )}
                  {option.pricePerBed != null && (
                    <span className="font-semibold text-neutral-900 ml-auto flex items-center gap-1" data-testid="dorm-bed-price">
                      <span className="text-[10px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-100 rounded px-1.5 py-0.5" data-testid="per-bed-indicator">
                        {t('sweep.perBed')}
                      </span>
                      <span>
                        {option.currency || '₹'}{option.pricePerBed}
                        <span className="text-[10px] font-normal text-neutral-500">/night</span>
                      </span>
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
        )}
      </div>

      {/* Amenity tag alignment */}
      <div className="space-y-2 pt-2 border-t border-neutral-100" data-testid="dorm-amenity-tags">
        <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500 block">
          {t('sweep.dormAmenitiesFeatures')}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {(dormAmenities && dormAmenities.length > 0 ? dormAmenities : DEFAULT_DORM_AMENITIES).map((amenity) => (
            <span
              key={amenity}
              className="inline-flex items-center gap-1.5 rounded-md bg-neutral-100/90 border border-neutral-200/80 px-2.5 py-1 text-xs font-medium text-neutral-700 shadow-2xs"
            >
              <span className="text-indigo-600 text-xs" aria-hidden="true">✓</span>
              <span>{amenity}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Bed quantity stepper */}
      <div
        className="flex items-center justify-between pt-3 border-t border-neutral-100"
        data-testid="dorm-bed-stepper"
      >
        <div>
          <span className="text-sm font-medium text-neutral-900 block">{t('sweep.numberOfBeds')}</span>
          <span className="text-xs text-neutral-500">{t('sweep.bedPerGuest')}</span>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-300 bg-white text-sm font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            aria-label={t('sweep.decreaseBedCount')}
            disabled={selectedBedsCount <= 1}
            onClick={handleDecrease}
            data-testid="dorm-beds-decrease"
          >
            −
          </button>
          <span
            className="w-6 text-center text-sm font-bold text-neutral-900"
            data-testid="dorm-beds-selected-count"
          >
            {selectedBedsCount}
          </span>
          <button
            type="button"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-300 bg-white text-sm font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            aria-label={t('sweep.increaseBedCount')}
            disabled={selectedBedsCount >= maxBedsSelectable}
            onClick={handleIncrease}
            data-testid="dorm-beds-increase"
          >
            +
          </button>
        </div>
      </div>
    </div>
  );
};

export default DormRoomSelector;
