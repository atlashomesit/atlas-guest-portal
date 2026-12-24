import React from 'react';
import {
  resolveMarketplaceListingDisplayName,
  resolvePropertyTypeBadge,
} from '../pages/MarketplaceHomepage';
import { resolveAmenityLabel } from '@/utils/amenityCodes';
import { mayShowStruckPrice, promoBadgeLabel } from '@/tenant/struckPrice';
import { isHostelDormType } from '@/utils/dormListing';
import { preloadGuestRouteNow, scheduleGuestRoutePreload } from '@/router/routePrefetch';
import { useTranslation } from '@/hooks/useTranslation';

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
  const { t } = useTranslation();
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
      className={className || "group relative flex h-full flex-col overflow-hidden rounded-2xl border border-border-subtle bg-bg-surface shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-border hover:shadow-md focus-within:ring-2 focus-within:ring-[var(--cta-primary)] focus-within:ring-offset-2 cursor-pointer"}
    >
      {coverImageUrl && (
        <div className="relative h-48 w-full overflow-hidden bg-bg-muted">
          <img
            src={coverImageUrl}
            alt={displayTitle}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
          />
        </div>
      )}
      <div className="flex flex-1 flex-col gap-2.5 p-4">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-base font-semibold text-text-primary leading-snug line-clamp-2">
            {displayTitle}
          </h2>
          {rating != null && rating >= 4 && (
            <p className="shrink-0 inline-flex items-center gap-1 rounded-full bg-bg-muted px-2 py-0.5 text-xs font-semibold text-text-primary">
              <span aria-hidden="true" className="text-[var(--accent-text)]">★</span>
              <span>{rating.toFixed(1)}</span>
              {reviewCount ? <span className="font-normal text-text-muted">({reviewCount})</span> : null}
            </p>
          )}
        </div>

        {/* TASK-1039954: Aligned property type badge and amenity chips */}
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5" data-testid="marketplace-card-tags">
            <span
              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-bg-muted text-text-primary border border-border-subtle"
              data-testid="property-type-badge"
            >
              {propertyTypeBadge}
            </span>
            {city && (
              <span className="w-fit rounded-full bg-bg-muted/70 px-2.5 py-0.5 text-xs font-medium text-text-secondary" data-testid="marketplace-city-badge">
                {city}
              </span>
            )}
            {amenityChips.map((chip) => (
              <span
                key={chip}
                className="inline-flex items-center gap-1 rounded-md bg-bg-surface border border-border-subtle px-2 py-0.5 text-xs text-text-body"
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
              {t('marketplace.startingPerBed')}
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
            {t('propertyDetails.sleepsUpTo')} {maxGuests} {t('bookingWidget.guest')}{maxGuests === 1 ? '' : 's'}
          </p>
        )}

        {pricePerNight != null && pricePerNight > 0 && (
          <div className="mt-auto pt-2.5 border-t border-border-subtle/70" data-testid="marketplace-card-price-wrap">
            {appliedPromotionLabel?.trim() &&
              originalNightlyRate != null &&
              Math.round(originalNightlyRate) > Math.round(pricePerNight) && (
                <span
                  className="mb-1 inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800"
                  data-testid="marketplace-card-deal-badge"
                >
                  {promoBadgeLabel(
                    appliedPromotionLabel.trim(),
                    Math.round(originalNightlyRate),
                    Math.round(pricePerNight),
                  )}
                </span>
              )}
            <p className="text-base font-bold text-text-primary" data-testid="marketplace-card-price">
              {mayShowStruckPrice() && originalNightlyRate != null && Math.round(originalNightlyRate) > Math.round(pricePerNight) && (
                <del
                  className="mr-1.5 text-sm font-normal text-text-muted"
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
