import HostIdentityLabel from '@/components/property/HostIdentityLabel';
import GuestReadyHostBadge, { type HostReadinessBadgeDto } from '@/components/property/GuestReadyHostBadge';
import HostelDormBadge, { isHostelDorm } from '../hostel/HostelDormBadge';
import { useTenantProcessingFee } from "../../hooks/useTenantProcessingFee";
import { feePercent } from "../../utils/paymentFeeCopy";
import React, { useMemo, useState } from "react";
import { Bath, BedDouble, Car, PawPrint, Snowflake, Users, Wifi } from "lucide-react";
import { priceDisplayConfig } from "../../config/priceDisplay.config";
import { type NightlyPriceBreakdown } from "../../utils/pricing";
import OptimizedImage from "../ui/OptimizedImage";
import OwnerShareBadge from "../OwnerShareBadge"; // TASK-1705
import { isMessageHostOnly } from "@/tenant/messageHost";
import { useCurrency } from "../../contexts/CurrencyContext";
import { useBooking } from "../../contexts/BookingContext";
import {
  accommodationGstSlabPercentForChargedRate,
  estTotalInclGst,
  estimateStayNights,
  formatEstTotalInclGst,
} from "../../utils/guestPriceEstimate";
import { getPropertyDesignImage } from "../../config/branding";
import { resolveAmenityLabel } from "../../utils/amenityCodes";
import {
  resolveListingCardCancellationChip,
  type CancellationTier,
} from "../../utils/cancellationPolicy";
import { hasRazorpayRail } from "../../tenant/paymentRail";
import MarketplaceCardPriceBlock from "../marketplace/MarketplaceCardPriceBlock";
import type { MarketplaceCardPrice } from "../../hooks/useMarketplaceCardPrices";
import { getListingDisplayName } from "../../lib/listingDisplayName";
import { preloadGuestRouteNow, scheduleGuestRoutePreload } from "../../router/routePrefetch";
import { useTranslation } from '@/hooks/useTranslation';
import { mayShowStruckPrice } from '@/tenant/struckPrice';

type ListingCardProps = {
  hostIdentityVerified?: unknown;
  marketplace?: boolean;
  id: string;
  name: string;
  displayName?: string | null;
  publicTitle?: string | null;
  nameFormatted?: string | null;
  title?: string | null;
  location: string;
  neighborhoods?: string[];
  image: string;
  price: number;
  pricingBreakdown?: NightlyPriceBreakdown | null;
  rating: number;
  reviews: number;
  /** TASK-4012: review count for rating chip */
  reviewCount?: number | null;
  propertyType: string;
  accommodationType?: string;
  /** HSL-011: `Listing.DormGenderPolicy` from the API (FemaleOnly / MaleOnly / Mixed); never guessed from the name. */
  dormGenderPolicy?: string | null;
  /** HSL-034: Optional minimum age for shared dorm guests (e.g. 18). */
  dormMinAge?: number | null;
  guests: number;
  bedrooms?: number | null;
  hasWifi?: boolean;
  hasParking?: boolean;
  petFriendly: boolean;
  /** TASK-5198: real amenity codes from the listing payload (replaces hardcoded room map). */
  amenityCodes?: string[];
  /** TASK-1360: ISO date of most recent checkout within 30 days for social-proof badge. */
  lastBookedAt?: string | null;
  /** TASK-1695: LOS auto-discount tier 1 — minimum nights required. */
  losDiscountMinNights?: number | null;
  /** TASK-1695: LOS auto-discount tier 1 — discount percentage (0-100). */
  losDiscountPercent?: number | null;
  /** TASK-1695: LOS auto-discount tier 2 — minimum nights required. */
  losDiscount2MinNights?: number | null;
  /** TASK-1695: LOS auto-discount tier 2 — discount percentage (0-100). */
  losDiscount2Percent?: number | null;
  /** TASK-2903: nights for est-total line (default 1 when dates unknown). */
  estimateNights?: number;
  /** GUEST-205: the checkout quote for this home. When passed it replaces the card's own price sums. */
  quotedPrice?: MarketplaceCardPrice;
  /** GUEST-201: true when the guest pays on atlastays.com for this home. */
  paidOnAtlastays?: boolean;
  /** TASK-4011: last-minute discount percentage (0-100) when available. */
  lastMinuteDiscountPercent?: number | null;
  /** TASK-4312: whether the listing owner is GST-registered. */
  isGstRegistered?: boolean;
  /** HENG-015: server-backed guest-visible readiness badge (white-label safe). */
  isGuestReadyHost?: boolean;
  engagementBadge?: HostReadinessBadgeDto | null;
  /** MKT-042: per-listing payment fee flags for cross-tenant marketplace cards. */
  chargesOnlinePaymentFee?: boolean;
  /** GUEST-199: atlastays.com only, no pay claim and no fee on this card. */
  messageHostOnly?: boolean;
  convenienceFeePercent?: number | null;
  /** DESIGN-028: listing-scoped cancellation tier for the card trust chip. */
  cancellationTier?: CancellationTier | string | null;
  onClick?: () => void;
  /**
   * MKT-014: when set, the card is rendered as a crawlable anchor (`<a href={href}>`) wrapping
   * the article. Crawlers and AI answer engines need a real `<a>` to follow the card to its
   * detail page; the previous shape (an `<article>` with three `<button>` children that all
   * `navigate()` on click) was JS-empty. The click behavior is identical — clicking anywhere in
   * the card navigates to the listing detail page. `onClick` may still be passed for places that
   * need an extra side effect, but the anchor's default follows `href` natively.
   */
  href?: string;
};

// TASK-1687: replaced module-level INR-only formatter with the
// CurrencyContext-aware one (see useCurrency() in the component body).

const ListingCard: React.FC<ListingCardProps> = ({
  id,
  hostIdentityVerified,
  marketplace = false,
  name,
  displayName,
  publicTitle,
  nameFormatted,
  title,
  location,
  neighborhoods = [],
  image,
  price,
  pricingBreakdown,
  rating,
  reviews,
  reviewCount,
  propertyType,
  accommodationType,
  dormGenderPolicy,
  dormMinAge,
  guests,
  bedrooms,
  hasWifi,
  hasParking,
  petFriendly,
  amenityCodes,
  lastBookedAt,
  losDiscountMinNights,
  losDiscountPercent,
  losDiscount2MinNights,
  losDiscount2Percent,
  estimateNights: estimateNightsProp,
  quotedPrice,
  paidOnAtlastays = false,
  lastMinuteDiscountPercent,
  isGstRegistered = false, // Never over-quote GST on non-GST hosts when unspecified
  isGuestReadyHost = false,
  engagementBadge = null,
  chargesOnlinePaymentFee,
  messageHostOnly,
  convenienceFeePercent,
  cancellationTier = null,
  onClick,
  href,
}) => {
  const { t } = useTranslation();
  const tenantProcessingFeePercent = useTenantProcessingFee(!marketplace);
  const messageHost = isMessageHostOnly(messageHostOnly);
  const processingFeePercent = messageHost
    ? 0
    : marketplace
      ? chargesOnlinePaymentFee === false
        ? 0
        : feePercent(convenienceFeePercent)
      : tenantProcessingFeePercent;
  const reviewsHref = href ? `${href}#reviews` : `/property/${id}#reviews`;
  const cancellationChip = resolveListingCardCancellationChip(cancellationTier);
  // TASK-101158 / TASK-10300106: never claim "Secure Razorpay payments" on a tenant without Razorpay
  // (UPI_QR / UPI_DEEPLINK / WHATSAPP / MANUAL / Trial / Blocked) — omit the chip.
  const showRazorpayChip = !messageHost && hasRazorpayRail();
  const { format: formatCurrency } = useCurrency();
  const { booking } = useBooking();

  /** TASK-10299086: guest-facing display name, preferring displayName/publicTitle/title/nameFormatted over internal code */
  const resolvedDisplayName = useMemo(() => {
    const explicitName = displayName?.trim() || publicTitle?.trim() || nameFormatted?.trim();
    const candidate = explicitName || title?.trim() || name;
    return getListingDisplayName(id, candidate, explicitName || displayName) || candidate;
  }, [id, name, displayName, publicTitle, title, nameFormatted]);
  const estimateNights = useMemo(() => {
    if (estimateNightsProp != null) return estimateNightsProp;
    const ci = booking.checkIn ? new Date(booking.checkIn) : null;
    const co = booking.checkOut ? new Date(booking.checkOut) : null;
    return estimateStayNights(ci, co);
  }, [estimateNightsProp, booking.checkIn, booking.checkOut]);
  /** TASK-4013: Toggle between per-night and total price display */
  const [showTotal, setShowTotal] = useState(false);
  // TASK-1360: Compute "Last booked X days ago" label
  const lastBookedLabel = useMemo(() => {
    if (!lastBookedAt) return null;
    const days = Math.round((Date.now() - new Date(lastBookedAt).getTime()) / (1000 * 60 * 60 * 24));
    if (days <= 0) return "Booked today";
    if (days === 1) return "Booked yesterday";
    if (days <= 30) return `Last booked ${days} days ago`;
    return null;
  }, [lastBookedAt]);
  const finalPrice = pricingBreakdown?.finalNightlyPrice ?? price;
  const estimatedGstPct = isGstRegistered ? (accommodationGstSlabPercentForChargedRate(finalPrice) ?? 0) : 0;
  // Published/sticker rate, used only for the "was ₹X" strikethrough display below (and the
  // savings badge) when a discount applies. TASK-7543: this must NOT be passed to
  // `estTotalInclGst`/`formatEstTotalInclGst` as their banding-basis override anymore — the server
  // now selects the GST band off the CHARGED rate (`finalPrice`), not this published rate; see
  // accommodationGstSlabPercentForChargedRate's doc comment in guestPriceEstimate.ts.
  const originalPrice = pricingBreakdown?.baseNightlyPrice ?? price;
  /** TASK-1660: only treat star average as verified when at least one guest review exists. */
  const hasVerifiedReviews = reviews > 0 && rating > 0;
  const ratingSnippet = hasVerifiedReviews ? `${rating.toFixed(2)} / 5` : "Reviews after first stay";
  const hasSpecialPricing = Boolean(pricingBreakdown?.hasSpecialDateMultiplier);
  const specialPricingLabel =
    hasSpecialPricing && pricingBreakdown?.dateKey
      ? priceDisplayConfig.specialPricingLabels[pricingBreakdown.dateKey] ??
        priceDisplayConfig.defaultSpecialLabel
      : hasSpecialPricing
        ? priceDisplayConfig.defaultSpecialLabel
        : null;
  const showDiscount = Boolean(
    pricingBreakdown &&
      pricingBreakdown.discountAmount > 0 &&
      !pricingBreakdown.hasSpecialDateMultiplier,
  );
  const savingsAmount = showDiscount ? pricingBreakdown?.discountAmount ?? 0 : 0;
  const badgeLabel =
    showDiscount && originalPrice > finalPrice
      ? priceDisplayConfig.discount.primaryBadgeLabel
      : specialPricingLabel;

  const amenities = useMemo(() => {
    if (!amenityCodes?.length) return [] as string[];
    const labels: string[] = [];
    const seen = new Set<string>();
    for (const code of amenityCodes) {
      const label = resolveAmenityLabel(code);
      if (!label) continue;
      const key = label.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      labels.push(label);
    }
    return labels;
  }, [amenityCodes]);

  const quickFacts = [
    {
      label: `${guests} guest${guests === 1 ? "" : "s"}`,
      icon: <Users className="h-4 w-4" aria-hidden />,
      visible: guests > 0,
    },
    {
      label: bedrooms ? `${bedrooms} BR` : "",
      icon: <BedDouble className="h-4 w-4" aria-hidden />,
      visible: Boolean(bedrooms),
    },
    {
      label: "Wi-Fi",
      icon: <Wifi className="h-4 w-4" aria-hidden />,
      visible: hasWifi,
    },
    {
      label: t('sweep.parking'),
      icon: <Car className="h-4 w-4" aria-hidden />,
      visible: hasParking,
    },
    {
      label: t('sweep.petFriendly'),
      icon: <PawPrint className="h-4 w-4" aria-hidden />,
      visible: petFriendly,
    },
  ].filter((item) => item.visible);

  // TASK-10299109: "per bed" and the dorm badge key on the LISTING's own accommodationType, never on the
  // property type - a private room in a Hostel property is sold by the room.
  const isHostel = isHostelDorm({ accommodationType });

  return (
    <article
      className="group flex flex-col overflow-hidden rounded-2xl border border-border-subtle bg-bg-surface transition duration-200 md:hover:-translate-y-1"
    >
      {href ? (
        // MKT-014: a non-interactive image wrapper when the card is itself a link, so the page
        // contains a single crawlable `<a href>` per card. The anchor (rendered further down) is
        // the focusable element; clicks on the image area follow it naturally.
        <a
          href={href}
          aria-label={t('sweep.viewPhotosAndRoom', { resolvedDisplayName })}
          className="relative block aspect-[4/3] h-56 w-full shrink-0 overflow-hidden bg-bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-[color:var(--accent-primary)]"
        >
          <OptimizedImage
            src={image?.trim() ? image : getPropertyDesignImage(id)}
            fallbackSrcs={[getPropertyDesignImage(id)]}
            alt={resolvedDisplayName}
            width={640}
            height={480}
            className="block h-full w-full object-cover transition duration-200 md:group-hover:scale-105"
            wrapperClassName="h-full w-full"
            sizes="(max-width: 768px) 100vw, 33vw"
          />
          <span className="absolute left-3 top-3 rounded-full bg-[color:color-mix(in_srgb,var(--bg-surface)_90%,transparent)] px-3 py-1 text-xs font-semibold text-text-primary">
            {propertyType}
          </span>
        </a>
      ) : (
        <button type="button" onClick={onClick} aria-label={t('sweep.viewPhotosAndRoom', { resolvedDisplayName })} className="relative block aspect-[4/3] h-56 w-full shrink-0 overflow-hidden bg-bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-[color:var(--accent-primary)]">
          <OptimizedImage
            src={image?.trim() ? image : getPropertyDesignImage(id)}
            fallbackSrcs={[getPropertyDesignImage(id)]}
            alt={resolvedDisplayName}
            width={640}
            height={480}
            className="block h-full w-full object-cover transition duration-200 md:group-hover:scale-105"
            wrapperClassName="h-full w-full"
            sizes="(max-width: 768px) 100vw, 33vw"
          />
          <span className="absolute left-3 top-3 rounded-full bg-[color:color-mix(in_srgb,var(--bg-surface)_90%,transparent)] px-3 py-1 text-xs font-semibold text-text-primary">
            {propertyType}
          </span>
        </button>
      )}

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-lg font-semibold text-text-primary">
              {href ? (
                <a href={href} className="block min-h-11 max-w-full text-left hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--accent-primary)]">
                  {resolvedDisplayName}
                </a>
              ) : (
                <button type="button" onClick={onClick} className="min-h-11 max-w-full text-left hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--accent-primary)]">
                  {resolvedDisplayName}
                </button>
              )}
            </h3>
            <p className="text-sm text-text-muted">{location}</p>
            {neighborhoods.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-2">
                {neighborhoods.map((neighborhood) => (
                  <span
                    key={neighborhood}
                    className="inline-flex items-center gap-1 rounded-full bg-[color:color-mix(in_srgb,var(--bg-muted)_40%,var(--bg-surface))] px-2 py-1 text-xs font-semibold text-text-primary"
                  >
                    <span aria-hidden>📍</span>
                    <span>{neighborhood}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
          {/* TASK-4012: Rating chip on listing cards */}
          <div className="flex flex-shrink-0 items-center">
            {hasVerifiedReviews && (reviewCount ?? 0) > 0 ? (
              <a
                href={reviewsHref}
                onClick={(e) => {
                  e.stopPropagation();
                }}
                className="inline-flex min-h-11 items-center gap-1 rounded-full bg-yellow-50 border border-yellow-200 px-2.5 py-1 text-sm font-semibold text-yellow-800 hover:bg-yellow-100 transition-colors"
                aria-label={t('propertyDetails.viewGuestReviews')}
              >
                <span aria-hidden>★</span>
                <span>{rating.toFixed(1)}</span>
                <span className="text-xs font-normal">({(reviewCount ?? 0).toLocaleString()})</span>
              </a>
            ) : hasVerifiedReviews ? (
              <a
                href={reviewsHref}
                onClick={(e) => {
                  e.stopPropagation();
                }}
                className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-text-primary hover:opacity-80 transition-opacity"
                aria-label={t('propertyDetails.viewGuestReviews')}
              >
                <span aria-hidden>★</span>
                <span>{rating.toFixed(2)}</span>
                <span className="text-text-muted">({reviews.toLocaleString()})</span>
              </a>
            ) : (
              <span className="text-xs font-semibold text-text-muted">{t('sweep.newListing')}</span>
            )}
          </div>
        </div>

        <HostIdentityLabel marketplace={marketplace} verified={hostIdentityVerified} />
        <GuestReadyHostBadge earned={isGuestReadyHost} badge={engagementBadge} compact />

        <HostelDormBadge accommodationType={accommodationType} genderPolicy={dormGenderPolicy} dormMinAge={dormMinAge} />

        {/* TASK-1360: Last-booked social-proof badge */}
        {lastBookedLabel && (
          <span className="inline-flex items-center gap-1 self-start rounded-full bg-green-50 border border-green-200 px-2.5 py-0.5 text-xs font-medium text-green-700">
            🔥 {lastBookedLabel}
          </span>
        )}

        {/* TASK-4011: Last-minute discount badge */}
        {(lastMinuteDiscountPercent ?? 0) > 0 && (
          <span className="inline-flex items-center gap-1 self-start rounded-full bg-red-50 border border-red-200 px-2.5 py-0.5 text-xs font-medium text-red-700">{t('sweep.lastMinuteSave', { round: Math.round(lastMinuteDiscountPercent!) })}</span>
        )}

        {/* TASK-1695: LOS discount badges */}
        {((losDiscountMinNights ?? 0) > 0 && (losDiscountPercent ?? 0) > 0) && (
          <div className="flex flex-wrap gap-1.5">
            <span className="inline-flex items-center gap-1 self-start rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-medium text-amber-700">{t('sweep.stayNightsSave', { losDiscountMinNights, round: Math.round(losDiscountPercent!) })}</span>
            {(losDiscount2MinNights ?? 0) > 0 && (losDiscount2Percent ?? 0) > 0 && (
              <span className="inline-flex items-center gap-1 self-start rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-medium text-amber-700">{t('sweep.stayNightsSave2', { losDiscount2MinNights, round: Math.round(losDiscount2Percent!) })}</span>
            )}
          </div>
        )}

        {quickFacts.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-text-primary sm:text-sm">
            {quickFacts.map((fact, index) => (
              <span
                key={`${fact.label}-${index}`}
                className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--bg-muted)_40%,var(--bg-surface))] px-3 py-1 font-semibold"
              >
                <span aria-hidden>{fact.icon}</span>
                <span>{fact.label}</span>
              </span>
            ))}
          </div>
        )}

        <div className="mt-auto flex flex-col gap-3 pt-2 text-sm text-text-muted">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              {quotedPrice ? (
                <div className="flex flex-col gap-1">
                  {isHostel && (
                    <span className="inline-flex w-fit items-center rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700" data-testid="hostel-per-bed-indicator">
                      {t('marketplace.startingPerBed')}
                    </span>
                  )}
                  <MarketplaceCardPriceBlock price={quotedPrice} perBed={isHostel} />
                </div>
              ) : (
              <div className="flex flex-col gap-1 text-sm text-text-muted">
                <div className="flex flex-wrap items-baseline gap-2">
                  {mayShowStruckPrice() && showDiscount && originalPrice > finalPrice && (
                    <span className="text-xs font-semibold text-text-muted line-through">
                      {formatCurrency(originalPrice)}
                    </span>
                  )}
                  {isHostel && (
                    <span
                      className="inline-flex items-center gap-1 rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-xs font-semibold text-indigo-700"
                      data-testid="hostel-per-bed-indicator"
                    >
                      {t('marketplace.startingPerBed')}
                    </span>
                  )}
                  <div className="text-2xl font-bold leading-tight text-cta-primary">
                    {showTotal && processingFeePercent !== null ? (
                      <>
                        {/* TASK-4832: use the same est-total helper/inputs as the collapsed
                            estimate so the toggle never shows two different money totals
                            (previously omitted the 3% fee and the GST-registration flag). */}
                        {formatCurrency(estTotalInclGst(finalPrice, estimateNights, processingFeePercent, isGstRegistered))}
                        <span className="ml-1 text-sm font-semibold text-text-muted">{t('sweep.total')}</span>
                      </>
                    ) : (
                      <>
                        {formatCurrency(finalPrice)}
                        <span className="ml-1 text-sm font-semibold text-text-muted" data-testid="price-unit-label">
                          {isHostel ? 'per bed / night' : '/ night'}
                        </span>
                      </>
                    )}
                  </div>
                </div>
                {/* TASK-4013: Toggle link for total with taxes; TASK-1645 / TASK-2871: Indian accommodation GST — 5% for ≤₹7,500/night, 18% above (eff. 22 Sep 2025) */}
                {showTotal && processingFeePercent !== null ? (
                  <button
                    type="button"
                    onClick={() => setShowTotal(false)}
                    className="min-h-11 text-xs text-cta-primary hover:underline font-semibold self-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--accent-primary)]"
                  >
                    {t('sweep.hideTotal')}
                  </button>
                ) : (
                  <div className="flex flex-col gap-1">
                    <span className="text-xs text-text-muted">
                      {formatEstTotalInclGst(finalPrice, estimateNights, formatCurrency, processingFeePercent, isGstRegistered)}
                    </span>
                    {processingFeePercent !== null && <button
                      type="button"
                      onClick={() => setShowTotal(true)}
                      className="min-h-11 text-xs text-cta-primary hover:underline font-semibold self-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--accent-primary)]"
                    >
                      {estimatedGstPct > 0 ? 'See total with taxes ↓' : t('sweep.seeTotal')}
                    </button>}
                  </div>
                )}
                {showDiscount && savingsAmount > 0 && (
                  <span className="text-xs font-semibold text-cta-primary">
                    {priceDisplayConfig.discount.savingsPrefix} {formatCurrency(savingsAmount)}
                  </span>
                )}
                {badgeLabel && (
                  <span className="inline-flex w-fit items-center rounded-full bg-[color:color-mix(in_srgb,var(--cta-primary)_12%,transparent)] px-3 py-1 text-xs font-semibold text-cta-primary">
                    {badgeLabel}
                  </span>
                )}
              </div>

              )}
              {amenities.length > 0 && (
                <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-text-primary">
                  {amenities.slice(0, 3).map((amenity: string) => {
                    const lower = amenity.toLowerCase();
                    const Icon =
                      lower.includes("wi-fi") || lower.includes("wifi")
                        ? Wifi
                        : lower.includes("air") || lower.includes("ac")
                          ? Snowflake
                          : lower.includes("park")
                            ? Car
                            : lower.includes("pet")
                              ? PawPrint
                              : Bath;
                    return (
                      <span key={amenity} className="inline-flex items-center gap-1">
                        <Icon className="h-4 w-4" aria-hidden />
                        <span className="truncate max-w-[140px]">{amenity}</span>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="w-full rounded-xl bg-[color:color-mix(in_srgb,var(--bg-muted)_55%,var(--bg-surface))] px-3 py-2 text-xs font-semibold text-text-primary">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-bg-surface px-2 py-1">{t('sweep.noHiddenFees')}</span>
                  {showRazorpayChip && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-bg-surface px-2 py-1">{t('sweep.secureRazorpayPayments')}</span>
                  )}
                  {/* DESIGN-028: listing-scoped free-cancel promise (tier known here). */}
                  <span
                    className="inline-flex items-center gap-1 rounded-full bg-bg-surface px-2 py-1"
                    data-testid="listing-card-cancellation-chip"
                  >
                    {cancellationChip}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-bg-surface px-2 py-1">
                    {hasVerifiedReviews ? `Avg. rating ${ratingSnippet}` : ratingSnippet}
                  </span>
                  {/* TASK-1705 / MKT-042: Owner-share trust badge */}
                  {marketplace ? (
                    <OwnerShareBadge processingFeePercent={processingFeePercent} paidOnAtlastays={paidOnAtlastays} />
                  ) : (
                    <OwnerShareBadge nightlyPrice={finalPrice} />
                  )}
                </div>
              </div>
              {href ? (
                <a
                  href={href}
                  onMouseEnter={() => scheduleGuestRoutePreload(href)}
                  onPointerDown={() => preloadGuestRouteNow(href)}
                  onFocus={() => preloadGuestRouteNow(href)}
                  className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-[color:var(--brand)] px-4 py-3 text-sm font-semibold text-[color:var(--text-on-cta)] transition duration-150 hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--brand)]"
                  aria-label={t('sweep.viewRoom', { name })}
                >
                  {t('sweep.viewRoom2')}
                </a>
              ) : (
                <button
                  type="button"
                  className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-[color:var(--brand)] px-4 py-3 text-sm font-semibold text-[color:var(--text-on-cta)] transition duration-150 hover:-translate-y-0.5  focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--brand)]"
                  onMouseEnter={() => scheduleGuestRoutePreload(`/homes/${id}`)}
                  onPointerDown={() => preloadGuestRouteNow(`/homes/${id}`)}
                  onFocus={() => preloadGuestRouteNow(`/homes/${id}`)}
                  onClick={(event) => {
                    event.stopPropagation();
                    onClick?.();
                  }}
                  aria-label={t('sweep.viewRoom', { name })}
                >
                  {t('sweep.viewRoom2')}
                </button>
              )}
              <p className="w-full text-xs font-semibold text-text-muted">{t('sweep.totalShownBeforePaymentNoHidden')}</p>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
};

export default ListingCard;
