import React from 'react';
import {
  resolveMarketplaceListingDisplayName,
  resolvePropertyTypeBadge,
} from '../pages/MarketplaceHomepage';
import { resolveAmenityLabel } from '@/utils/amenityCodes';
import { alignPromotionLabelPercent } from '@/utils/directBookingPrice';
import { isHostelDormType } from '@/utils/dormListing';
import { preloadGuestRouteNow, scheduleGuestRoutePreload } from '@/router/routePrefetch';

export interface MarketplaceListingCardProps {
  id?: number | string | null;
  name?: string | null;
  title?: string | null;
  displayName?: string | null;
  publicTitle?: string | null;
  nameFormatted?: string | null;
  slug?: string | null;
  pricePerNight?: number;
  originalNightlyRate?: number | null;
  appliedPromotionLabel?: string | null;
  city?: string | null;
  coverImageUrl?: string | null;
  maxGuests?: number;
  rating?: number | null;
  reviewCount?: number | null;
  propertyType?: string | null;
  accommodationType?: string | null;
  category?: string | null;
  amenities?: (string | { code?: string; name?: string; title?: string })[];
  amenityCodes?: string[];
  hasFreeCancellation?: boolean;
  freeCancellationDeadlineUtc?: string | null;
  hasBreakfastIncluded?: boolean;
  hasBreakfastOptional?: boolean;
  mealPlanCodes?: string[];
  onClick?: () => void;
  className?: string;
}

export const MarketplaceListingCard: React.FC<MarketplaceListingCardProps> = ({
  id,
  name,
  title,
  displayName,
  publicTitle,
  nameFormatted,
  slug,
  pricePerNight,
  originalNightlyRate,
  appliedPromotionLabel,
  city,
  coverImageUrl,
  maxGuests,
  rating,
  reviewCount,
  propertyType,
  accommodationType,
  category,
  amenities,
  amenityCodes,
  hasFreeCancellation,
  freeCancellationDeadlineUtc,
  hasBreakfastIncluded,
  hasBreakfastOptional,
  mealPlanCodes,
  onClick,
  className,
}) => {
  const displayTitle = resolveMarketplaceListingDisplayName({
    id,
    name,
    title,
    displayName,
    publicTitle,
    nameFormatted,
    slug,
  });

  const propertyTypeBadge = resolvePropertyTypeBadge({
    propertyType,
    accommodationType,
    category,
    title,
    name,
  });

  // TASK-10299241: "per bed" keys on the API's own accommodationType === 'HostelDorm' ONLY (same rule as isHostelDorm()).
  // The property-type badge may say "Hostel" for a private room in a Hostel property, but that room is sold by the room;
  // a missing accommodationType (older API) is "not a dorm", never a guess from the title or category.
  const isHostel = isHostelDormType(accommodationType);

  const rawAmenities: string[] = [
    ...(Array.isArray(amenityCodes) ? amenityCodes : []),
    ...(Array.isArray(amenities)
      ? amenities.map((a) => (typeof a === 'string' ? a : a.title || a.name || a.code || ''))
      : []),
  ].filter(Boolean);

  const amenityChips = Array.from(
    new Set(
      rawAmenities
        .map((c) => resolveAmenityLabel(c))
        .filter((l): l is string => Boolean(l)),
    ),
  ).slice(0, 3);

  return (
    <article
      data-testid="marketplace-card"
      onClick={onClick}
      onMouseEnter={() => scheduleGuestRoutePreload(`/homes/${slug ?? id ?? 'detail'}`)}
      onPointerDown={() => preloadGuestRouteNow(`/homes/${slug ?? id ?? 'detail'}`)}
      className={className || "relative flex flex-col overflow-hidden rounded-2xl border border-border bg-bg-surface shadow-sm transition-all hover:border-border-subtle hover:shadow-md cursor-pointer"}
    >
      {coverImageUrl && (
        <div className="h-40 w-full bg-bg-muted">
          <img
            src={coverImageUrl}
            alt={displayTitle}
            className="h-full w-full object-cover"
          />
        </div>
      )}
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h2 className="text-base font-semibold text-text-primary leading-snug">
          {displayTitle}
        </h2>

        {/* TASK-1039954: Aligned property type badge and amenity chips */}
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5" data-testid="marketplace-card-tags">
            <span
              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-neutral-100 text-neutral-800 border border-neutral-200"
              data-testid="property-type-badge"
            >
              {propertyTypeBadge}
            </span>
            {city && (
              <span className="w-fit rounded-full bg-bg-muted px-2.5 py-0.5 text-xs font-medium text-text-secondary" data-testid="marketplace-city-badge">
                {city}
              </span>
            )}
            {amenityChips.map((chip) => (
              <span
                key={chip}
                className="inline-flex items-center gap-1 rounded-md bg-neutral-50 border border-neutral-200/80 px-2 py-0.5 text-xs text-neutral-600"
                data-testid="marketplace-amenity-chip"
              >
                {chip}
              </span>
            ))}
          </div>
          {isHostel && (
            <span
              className="inline-flex items-center self-start rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-xs font-semibold text-indigo-700"
              data-testid="hostel-per-bed-indicator"
            >
              Starting from per bed
            </span>
          )}
          {(hasFreeCancellation || hasBreakfastIncluded || hasBreakfastOptional) && (
            <div className="flex flex-wrap gap-1.5">
              {hasFreeCancellation && (
                <span
                  data-testid="marketplace-free-cancellation-badge"
                  className="inline-flex items-center rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-xs font-medium text-emerald-800"
                >
                  {freeCancellationDeadlineUtc
                    ? `Free cancellation until ${new Date(freeCancellationDeadlineUtc).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`
                    : 'Free cancellation available'}
                </span>
              )}
              {(hasBreakfastIncluded || hasBreakfastOptional || mealPlanCodes?.some((c) => ['CP', 'MAP', 'AP'].includes(c.toUpperCase()))) && (
                <span
                  data-testid="marketplace-breakfast-badge"
                  className="inline-flex items-center rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-xs font-medium text-amber-900"
                >
                  {hasBreakfastIncluded ? '☕ Breakfast included' : '☕ Breakfast option available'}
                </span>
              )}
            </div>
          )}
        </div>

        {maxGuests != null && (
          <p className="text-sm text-text-body">
            Sleeps up to {maxGuests} guest{maxGuests === 1 ? '' : 's'}
          </p>
        )}
        {rating != null && rating >= 4 && (
          <p className="text-sm font-medium text-[var(--accent-text)]">
            ★ {rating.toFixed(1)} {reviewCount ? `(${reviewCount})` : ''}
          </p>
        )}
        {pricePerNight != null && pricePerNight > 0 && (
          <div data-testid="marketplace-card-price-wrap">
            {appliedPromotionLabel?.trim() &&
              originalNightlyRate != null &&
              Math.round(originalNightlyRate) > Math.round(pricePerNight) && (
                <span
                  className="mb-1 inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800"
                  data-testid="marketplace-card-deal-badge"
                >
                  {alignPromotionLabelPercent(
                    appliedPromotionLabel.trim(),
                    Math.round(originalNightlyRate),
                    Math.round(pricePerNight),
                  )}
                </span>
              )}
            <p className="text-sm font-bold text-text-primary" data-testid="marketplace-card-price">
              {originalNightlyRate != null && Math.round(originalNightlyRate) > Math.round(pricePerNight) && (
                <del
                  className="mr-1.5 font-normal text-text-muted"
                  data-testid="marketplace-card-original-rate"
                >
                  ₹{Math.round(originalNightlyRate).toLocaleString('en-IN')}
                </del>
              )}
              ₹{pricePerNight.toLocaleString('en-IN')}{isHostel ? ' / bed / night' : '/night'}
            </p>
          </div>
        )}
      </div>
    </article>
  );
};

export default MarketplaceListingCard;
