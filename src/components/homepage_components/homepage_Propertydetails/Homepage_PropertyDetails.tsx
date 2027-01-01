import MarketplaceHostIdentity from '@/components/property/MarketplaceHostIdentity';
import GuestReadyHostBadge, { mergeHydratedGuestReadyBadge, type HostReadinessBadgeDto } from '@/components/property/GuestReadyHostBadge';
import { SleepingArrangementsSection, type BedroomConfigEntry } from '../../listing/SleepingArrangementsSection';
import './Homepage_PropertyDetails.css';
import RatingDistribution from '../../property/RatingDistribution';
import { starDistribution } from '../../property/starDistribution';
import React from 'react';
import { toast } from 'react-toastify'; // TASK-4288: share fallback feedback
import { getListingDisplayName } from '@/lib/listingDisplayName';
import {
  getTenantContext as _getTenantCtx,
  fetchListingTenantContext,
  getCachedListingTenantContext,
  type TenantInfo,
} from '@/tenant/tenantContext';
import { useListingTenantName } from '@/hooks/useListingTenantName';
import { isMarketplaceHostname, isMarketplaceMode } from '@/tenant/tenantResolver';
import { hasDirectUpiQrRail, hasOnlinePaymentRail, hasRazorpayRail } from '@/tenant/paymentRail';
import { useMessageHost } from '@/tenant/messageHost';
import { usePaidOnAtlastays } from '@/tenant/paymentCollector';
import { getTenantListingAddress, getTenantOverrides, shouldHideAtlasBranding } from '@/tenant/tenantOverrides';
import { resolveEffectiveListingAddress } from '@/utils/listingAddress';
import { dedupeLocationCity, getHostAvatarInitial } from '@/utils/mobileLayoutPolish';
import { readCanonicalIsDorm, readDormListingFields, type DormGenderPolicy } from '@/utils/dormListing';
import { readClusterListingFields } from '@/utils/clusterListing';
import { getTenantBrandName } from '@/tenant/displayBrand';
import { getGuestFacingPhone } from '@/config/contact';
import {
  REFUND_CONFIRMATION_STEP_DESC,
  REFUND_INITIATED_STEP_DESC,
  REFUND_REQUEST_STEP_DESC,
  REFUND_SETTLEMENT_STEP_DESC,
} from '@/config/refundPolicyTimelines';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { FaBed, FaShower, FaSwimmingPool, FaCar, FaWifi, FaTv, FaDumbbell } from "react-icons/fa";
import { TbAirConditioning } from "react-icons/tb";
import { PiElevatorDuotone, PiCoatHangerLight } from "react-icons/pi";
import { RiLuggageCartLine } from "react-icons/ri";
import { TfiBrushAlt } from "react-icons/tfi";
import { LiaNewspaper } from "react-icons/lia";
import { MdOutlineEmojiFoodBeverage, MdOutlineLocalLaundryService, MdOutlineDone } from "react-icons/md";
import { FaCcMastercard } from "react-icons/fa6";
import { X, ShieldCheck, CalendarClock, CreditCard } from 'lucide-react';
import { useEffect, useMemo, useState, useCallback, Suspense, lazy } from 'react';
import { useTenantListings } from '../../../hooks/useTenantListings';
import { usePropertyListings } from '../../../hooks/usePropertyListings';
import { useFocusTrap } from '../../../hooks/useFocusTrap';
import { useListingHostDescription } from '../../../hooks/useListingHostDescription';
import { useTranslation } from '@/hooks/useTranslation';
import { trackEvent } from '../../../utils/analytics';
import { trackMetaViewContent } from '../../../utils/metaPixel';
import { track } from '@/lib/events';
import { Button } from '../../ui/Button';
import { PriceDropAlertControl } from '../../PriceDropAlertModal';
import { createPortal } from 'react-dom';
import { useIsPhone } from '@/hooks/useIsPhone';
import Lightbox from '../../ui/Lightbox';
import { calculateNightlyPrice, inferUnitType } from '../../../utils/pricing';
import { appendQuerySuffix, buildHomeUnitPath } from '../../../utils/navigation';
import {
  buildPropertyDetailBackHref,
  buildSimilarStayHref,
  extractSimilarStayMeta,
  hasPropertyDetailSearchFilters,
  resolveSimilarStaySlug,
  selectSimilarStaysForParty,
  keepSimilarStaysInSameCity,
} from '@/utils/marketplaceBackHref';
import { propertySlugMatchesListing } from '../../../utils/propertySlugMatch';
import { useBooking } from '../../../contexts/BookingContext';
import { resolveListing } from '../../../utils/listingResolver';
import { previewListingDescription, withoutInternalCodeDescription } from '../../../utils/listingDescription';
import { repairMojibake } from '../../../utils/textUtils';
import {
  buildGuestImageSrcSet,
  filterGuestImageUrls,
  GUEST_IMAGE_SRCSET_WIDTHS,
  sanitizeGuestImageUrl,
  toTransformedGuestImageUrl,
} from '../../../utils/guestImageUrl';
import { getStandardStayTimes } from '../../../content/faqHighlights';
import { formatCurrency } from '../../../utils/formatting';
import { describeIncludedGuests, pickIncludedGuestFacts, readIncludedGuestFields, type IncludedGuestFields } from '../../../utils/includedGuests';
import {
  describeCancellationPolicy,
  resolveEffectiveCancellationTier,
  withRatePlanCancellation,
} from '../../../utils/cancellationPolicy';
import type { ListingDetail, PublicListing, PublicListingPhoto } from '../../../api/listingClient';
import {
    fetchListingById,
    fetchListingContact,
    fetchSimilarListings,
    normalizePublicListingPhotos,
    parseMaxGuestsFromPayload,
    resolveStaticMaxGuests,
} from '../../../api/listingClient';
import SEO from '../../SEO';
import CookieConsentBanner from '@/components/CookieConsentBanner';
import GuestGroupAndQuoteForms from '@/components/inquiries/GuestGroupAndQuoteForms';
import StateMessage from '../../StateMessage';
import { useMarketplaceListingUnavailable } from '@/hooks/useMarketplaceListingUnavailable';
import MultiPinMap, { type MapPin } from '../../map/MultiPinMap';
import SinglePinGoogleMap from '../../map/SinglePinGoogleMap';
import EmbeddedListingMap from '../../map/EmbeddedListingMap';
import ListingHouseRules from '@/components/listing/ListingHouseRules';
import { readHostRulesFields } from '@/components/listing/readHostRulesFields';
import { extractListingDetailPolicyUpdates } from '@/utils/mergeListingDetailPolicyFields';
import { selectPropertyMapMode } from './propertyMapMode';
import { centroidForCity } from '../../../utils/mapCoords';
import { buildApiUrl, getApiHeaders } from '../../../api/client';
import { addRecentlyViewed, isFavorite, toggleFavorite } from '../../../utils/guestHistory';
import { useDailyPricingSummary } from '@/hooks/useDailyPricingSummary';
import SkeletonCard from '../../apartments/SkeletonCard';
import { getTodayBreakdownFromListing } from '@/api/pricingClient';
import PropertyMobileStickyBar from '@/components/property/PropertyMobileStickyBar';
import ListingWhatsAppFloat, { buildListingWhatsAppUrl } from '@/components/property/ListingWhatsAppFloat';
import { resolvePropertyAmenityLabel } from '@/utils/amenityCodes';
import AskHostThreadDrawer from '@/components/marketplace/AskHostThreadDrawer'; // TASK-102116
import { PropertyNearbyLandmarks, type NearbyLandmarkItem } from '@/components/property/PropertyNearbyLandmarks'; // MKT-098
import { PropertySafetyAndLanguages, type SafetyDisclosures } from '@/components/property/PropertySafetyAndLanguages'; // MKT-099, MKT-100
import { recordMarketplaceFunnelEvent } from '@/api/marketplaceFunnel'; // MKT-079
import HostAboutNote from '@/components/property/HostAboutNote';
import ReviewFilterSortControls, { applyReviewFilterSort, type ReviewSortKey } from '@/components/property/ReviewFilterSort'; // TASK-102112
import AccessibilitySection from '@/components/accessibility/AccessibilitySection'; // TASK-10086
import LocalGuideAccordion from './LocalGuideAccordion'; // TASK-102117
import PropertyQaSection from '@/components/property/PropertyQaSection'; // GUEST-146
import {
  MarketplaceWave20Badges,
  VerifiedTravelerPhotoStrip,
  type PublicReviewPhoto,
} from '@/components/booking/GuestPortalWave20Cards';
import {
  computeHostResponsivenessApi,
  deriveIncludedPerksApi,
  fetchListingNeighborhoodSummaryApi,
  filterVerifiedReviewPhotosApi,
  type IncludedPerkItem,
  type NeighborhoodSummaryResult,
} from '@/api/marketplaceWave20Client';
import PublicReviewsSection, { FeaturedReviewBadge } from '@/components/reviews/PublicReviewsSection'; // MKT-117 / REV-166
import { filterReviewsBySearch } from '@/components/reviews/filterReviewsBySearch';
import type { BookingStickySummary } from '@/components/availability/UnitBookingWidget';

/** GUEST-196: longest the hero shows a loading skeleton while GET /listings/{id} is slow. */
const PHOTO_DETAIL_MAX_WAIT_MS = 6_000;
const UnitBookingWidget = lazy(() => import('../../availability/UnitBookingWidget'));
const DayUseBookingCard = lazy(() => import('../../booking/DayUseBookingCard'));
const AvailabilityCalendar = lazy(() => import('../../AvailabilityCalendar'));
const GuestAssistant = lazy(() => import('../../GuestAssistant')); // TASK-1728
const VirtualTourSection = lazy(() => import('../../VirtualTourSection')); // Task 37
const ReviewSummary = lazy(() => import('../../ReviewSummary')); // TASK-4404
import PhotoTourSection, { buildPhotoTourSpaces, type PhotoTourSpace } from '../../property/PhotoTourSection'; // MKT-083 / CLU-113 / CLU-135
import ReviewSubcategoryBars, { type ReviewSubcategoryScores } from '../../property/ReviewSubcategoryBars'; // MKT-084

interface PropertyAmenity {
    amenities_icon: string;
}

interface PropertyDetail {
    type: string;
    value: string;
}

// ---- Inline SVG atoms (pp-* design system) ----------------------------------

function PpCheckIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

function PpShieldIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  );
}

function PpWhatsAppIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
    </svg>
  );
}

function PpChevronDown({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

// ---- v2 Things-to-know icons -------------------------------------------
function PpV2UsersIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/>
      <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/>
    </svg>
  );
}
function PpV2ClockInIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>
    </svg>
  );
}
function PpV2ClockOutIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9"/><path d="M12 7v5l-3 2"/>
    </svg>
  );
}
function PpV2PinIcon({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/>
    </svg>
  );
}

function PpGridIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" />
    </svg>
  );
}

// ---- Cancellation helpers (pp-* design system) ------------------------------

type TranslateFn = (key: string, params?: Record<string, string | number>) => string;

interface PpCancellationInfo {
  headline: string;
  description: string;
  steps: Array<{ title: string; desc: string }>;
}

function getPpRefundSteps(hasOnlinePayment: boolean, t: TranslateFn): Array<{ title: string; desc: string }> {
  if (!hasOnlinePayment) {
    return [
      { title: t('propertyDetails.refundStepCancel'), desc: REFUND_REQUEST_STEP_DESC },
      { title: t('propertyDetails.refundStepWithHost'), desc: t('propertyDetails.refundStepWithHostDesc') },
      { title: t('propertyDetails.refundStepReturned'), desc: t('propertyDetails.refundStepReturnedDesc') },
      { title: t('propertyDetails.refundStepConfirm'), desc: t('propertyDetails.refundStepConfirmHostDesc') },
    ];
  }
  return [
    { title: t('propertyDetails.refundStepCancel'), desc: REFUND_REQUEST_STEP_DESC },
    { title: t('propertyDetails.refundStepInitiated'), desc: REFUND_INITIATED_STEP_DESC },
    { title: t('propertyDetails.refundStepSettled'), desc: REFUND_SETTLEMENT_STEP_DESC },
    { title: t('propertyDetails.refundStepConfirm'), desc: REFUND_CONFIRMATION_STEP_DESC },
  ];
}

// TASK-7012 (founder ruling, 2026-08-03): this panel deliberately says NOTHING about the universal
// grace window — it takes no `graceHours`. It renders with no selected check-in date, so there is
// nothing to void against, and atlas-api VOIDS the grace window when check-in falls inside it from
// booking time (`CancellationPolicyWindow.ComputeEffectiveFreeCancellationDeadlineUtc`): a same-day
// or next-day booker gets NO grace refund. A listing-level `graceHours` means the FEATURE is enabled
// for that listing, not that this guest's dates qualify — so the TASK-4405 disclosure here, which
// promised a free post-booking window irrespective of the tier policy, was an unconditional promise
// the engine does not keep. The grace window is now disclosed ONLY by the booking widget's grace strip,
// which gates on `resolveApplicableGraceHours` once the guest has picked real dates.
// Do not re-add a grace sentence here without a date-gated value to compute it from.
function getPpCancellationInfo(
  tier: string | null | undefined,
  t: TranslateFn,
  opts?: { fallbackText?: string; hasOnlinePayment?: boolean },
): PpCancellationInfo {
  const steps = getPpRefundSteps(opts?.hasOnlinePayment !== false, t);
  const policyInfo = describeCancellationPolicy(tier);

  // TASK-7539: all tiers now read from the single source of truth.
  // Flexible (0% fee): afterWindowCopy is empty, so headline alone suffices.
  // Moderate/Strict: append the after-window sentence for clarity.
  // TASK-7819: branch on the EFFECTIVE tier, not the raw one. An untiered listing is Flexible on
  // the server, so it must get the Flexible description here too — otherwise this theme and the
  // heritage fork render different descriptions for the same listing, which is the drift class
  // this task exists to remove.
  const description =
    resolveEffectiveCancellationTier(tier) === 'Flexible'
      ? (opts?.hasOnlinePayment !== false
          ? t('propertyDetails.cancelFlexibleOnlineDesc')
          : t('propertyDetails.cancelFlexibleHostDesc'))
      : policyInfo.afterWindowCopy
        ? `${policyInfo.afterWindowCopy} ${t('propertyDetails.cancelCheckBookingTerms')}`
        : t('propertyDetails.cancelCheckBookingTerms');

  if (opts?.fallbackText?.trim()) {
    return {
      headline: t('propertyDetails.cancellationPolicy'),
      description: opts.fallbackText.trim(),
      steps,
    };
  }

  return {
    headline: policyInfo.headline,
    description,
    steps,
  };
}

const PP_REVIEW_BG_COLORS = ['#4a3535', '#f08c71', '#b8472f', '#94755b', '#e9f5ef'];
const PP_REVIEW_TEXT_COLORS = ['#fff8e7', '#4a3535', '#fff8e7', '#fff8e7', '#157046'];

/** Shown while listing data is resolving (incl. API fallback). Matches loaded page layout for perceived performance. */
function PropertyDetailsSkeleton() {
    const { t } = useTranslation();
    return (
        <section
            className="w-full pt-28 md:pt-0 tracking-wide"
            data-testid="property-details-skeleton"
            aria-busy="true"
            aria-label={t('propertyDetails.loadingDetailsAria')}
        >
            <div className="pt-10 pl-32">
                <div className="h-4 w-32 rounded bg-bg-muted" />
            </div>
            <div className="max-w-[85rem] flex flex-col gap-10 mx-auto px-4 sm:px-8 lg:px-16 py-8">
                <div className="space-y-3">
                    <div className="h-9 max-w-xl rounded-lg bg-bg-muted" />
                    <div className="h-4 w-48 rounded bg-bg-muted" />
                    <div className="h-4 w-64 rounded bg-bg-muted" />
                </div>

                <div className="flex gap-2 h-64 md:h-96 lg:h-[450px] overflow-hidden">
                    <div className="flex-1 h-full rounded-md overflow-hidden bg-bg-muted" />
                    <div className="flex-1 grid grid-cols-2 grid-rows-2 gap-2 h-full">
                        {Array.from({ length: 4 }).map((_, i) => (
                            <div key={i} className="h-full w-full rounded-md bg-bg-muted" />
                        ))}
                    </div>
                </div>

                <div className="flex flex-col gap-4 sm:flex-row">
                    <div className="w-full sm:w-2/3 order-1 space-y-6">
                        <div className="pb-8 border-b border-border-subtle space-y-4">
                            <div className="h-7 w-56 rounded bg-bg-muted" />
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                                {Array.from({ length: 6 }).map((_, i) => (
                                    <div key={i} className="h-24 rounded-xl bg-bg-muted border border-border-subtle" />
                                ))}
                            </div>
                        </div>
                        <div className="space-y-3">
                            <div className="h-7 w-48 rounded bg-bg-muted" />
                            <div className="h-4 w-full rounded bg-bg-muted" />
                            <div className="h-4 w-5/6 rounded bg-bg-muted" />
                            <div className="h-4 w-4/6 rounded bg-bg-muted" />
                        </div>
                    </div>
                    <div className="w-full sm:w-1/3 order-1 sm:order-2">
                        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-6 space-y-4">
                            <div className="h-40 w-full rounded-xl bg-bg-muted" />
                            <div className="h-6 w-28 rounded bg-bg-muted" />
                            <div className="h-10 w-full rounded-xl bg-bg-muted" />
                            <div className="h-12 w-full rounded-xl bg-bg-muted" />
                        </div>
                    </div>
                </div>

                <div className="flex justify-center sm:justify-start">
                    <Button
                      onClick={() => {
                        if (typeof window !== 'undefined' && window.history.length > 1 && document.referrer) {
                          window.history.back();
                        } else {
                          window.location.href = "/";
                        }
                      }}
                      className="mt-2"
                      variant="secondary"
                    >
                        {t('propertyDetails.goBack')}
                    </Button>
                </div>
            </div>
        </section>
    );
}

interface Property {
    id: number | string;
    listingId?: number | string;
    property_name: string;
    property_img: string[];
    property_location: string;
    property_neighborhoods?: string[];
    property_amenities: PropertyAmenity[];
    property_description: string;
    property_nearplaces: string[];
    property_mapSrc: string;
    property_policy_details: PropertyDetail[];
    property_rating: number;
    property_reviews: number;
    property_price: number;
    timezoneId?: string;
    // photoCount from API is intentionally not used for display; all counts derive from galleryUrls.length
    maxGuests?: number;
    effectiveMaxGuests?: number;
    isDorm?: boolean | null;
    maxAdults?: number | null;
    maxChildren?: number | null;
    maxCapacity?: number;
    infantsCountTowardGuestLimit?: boolean | null;
    cotAvailable?: boolean;
    cotTotalOwned?: number;
    cotOptionalFeeInr?: number | null;
    /** G3-002: from API listing when available */
    checkInTime?: string | null;
    checkOutTime?: string | null;
    /** TASK-1676: nested policy times from listing DTO when present */
    unitPolicy?: { checkInTime?: string | null; checkOutTime?: string | null };
    /** AMN-001: amenity codes from API (e.g. ["wifi","ac","parking"]) */
    amenityCodes?: string[];
    /** TASK-355: host/on-site contact phone for WhatsApp CTA */
    hostPhone?: string | null;
    /** TASK-2907: property owner / host display name from listing API */
    hostName?: string | null;
    hostAbout?: string | null;
    /** Street-level address from API (TASK-1896); may be null if host chose not to expose pre-booking */
    propertyAddress?: string | null;
    /** Legacy / alternate JSON key for same */
    property_address?: string | null;
    /** TASK-1359: YouTube / Vimeo virtual tour URL */
    virtualTourUrl?: string | null;
    /** TASK-1385: Cancellation policy tier from listing — Flexible, Moderate, or Strict. */
    cancellationTier?: 'Flexible' | 'Moderate' | 'Strict' | null;
    /** TASK-4356: free-cancellation window hours before check-in (server-resolved). */
    cancellationWindowHours?: number | null;
    /** GUEST-069: the host's own rules and map link, from the public listing. */
    houseRulesText?: string | null;
    houseRulesPdfUrl?: string | null;
    houseRulesStructured?: string | null;
    googleMapsUrl?: string | null;
    /** TASK-4405: server-resolved universal grace-window hours. Null when the flag is off (flag-off parity). */
    graceHours?: number | null;
    /** TASK-5205 / TASK-956: minimum stay nights from listing payload. */
    minStay?: number | null;
    /** TL-GUEST: from GET /listings/{id} or /listings/public — drives same Google Maps JS path as Location page. */
    latitude?: number | null;
    longitude?: number | null;
    city?: string | null;
    state?: string | null;
    country?: string | null;
    /** HSL-011: dorm facts from GET /listings/{id} (API only; null for every non-dorm listing). */
    accommodationType?: string | null;
    dormGenderPolicy?: DormGenderPolicy | null;
    /** HSL-011: total beds in the dorm (Listing.Quantity). */
    dormBedCount?: number | null;
    /** HSL-109: host bunk preference toggle & lower-bunk surcharge per night (INR). */
    allowGuestBunkSelection?: boolean;
    lowerBunkSurchargePerNight?: number | null;
    /** CLU-011: `PublicListingDto.ClusterRole` / `.ClusterId` (API only). */
    clusterRole?: string | null;
    clusterId?: number | null;
    isParentCluster?: boolean | null;
    wholeRoomListingId?: number | null;
    wholeRoomName?: string | null;
    wholeRoomNightlyRate?: number | null;
    isHostelWholeRoomParent?: boolean | null;
    securityDepositAmount?: number | null;
    hasSmallPartyPricing?: boolean | null;
    /** GUEST-060: guests the price covers and the host's extra-guest nightly rate (API only; null when not sent). */
    includedGuests?: number | null;
    extraGuestRate?: number | null;
    priceChangesWithGuests?: boolean | null;
    /** CLU-135: structured photo metadata with roomTag / roomBedSummary / sortOrder for PhotoTourSection. */
    photos?: PublicListingPhoto[];
    photoTour?: PhotoTourSpace[] | null;
    /** HENG-015: server-backed guest-visible host readiness badge (white-label safe). */
    isGuestReadyHost?: boolean;
    engagementBadge?: HostReadinessBadgeDto | null;
}

function coerceProperty(item: Partial<Property> & { id?: number | string }): Property {
    return {
        id: item.id ?? 0,
        listingId: item.listingId,
        property_name: item.property_name ?? "",
        property_img: item.property_img ?? [],
        photos: Array.isArray(item.photos) ? item.photos : undefined,
        photoTour: Array.isArray(item.photoTour) ? item.photoTour : undefined,
        property_location: item.property_location ?? "",
        property_neighborhoods: item.property_neighborhoods ?? [],
        property_amenities: item.property_amenities ?? [],
        property_description: item.property_description ?? "",
        property_nearplaces: item.property_nearplaces ?? [],
        property_mapSrc: item.property_mapSrc ?? "",
        property_policy_details: item.property_policy_details ?? [],
        property_rating: item.property_rating ?? 0,
        property_reviews: item.property_reviews ?? 0,
        property_price: item.property_price ?? 0,
        timezoneId: item.timezoneId,
        maxGuests: item.maxGuests,
        maxAdults: item.maxAdults ?? null,
        maxChildren: item.maxChildren ?? null,
        infantsCountTowardGuestLimit: item.infantsCountTowardGuestLimit ?? null,
        cotAvailable: item.cotAvailable ?? false,
        cotTotalOwned: item.cotTotalOwned ?? 0,
        cotOptionalFeeInr: item.cotOptionalFeeInr ?? null,
        maxCapacity: item.maxCapacity,
        checkInTime: item.checkInTime,
        checkOutTime: item.checkOutTime,
        unitPolicy: item.unitPolicy,
        amenityCodes: item.amenityCodes,
        hostPhone: item.hostPhone,
        hostName: item.hostName,
        propertyAddress: item.propertyAddress,
        property_address: item.property_address,
        virtualTourUrl: item.virtualTourUrl,
        // GUEST-069: the host's rules and map link survive the coercion.
        houseRulesText: item.houseRulesText,
        houseRulesPdfUrl: item.houseRulesPdfUrl,
        houseRulesStructured: item.houseRulesStructured,
        googleMapsUrl: item.googleMapsUrl,
        cancellationTier: item.cancellationTier,
        cancellationWindowHours: item.cancellationWindowHours,
        graceHours: item.graceHours,
        includedGuests: item.includedGuests ?? null,
        extraGuestRate: item.extraGuestRate ?? null,
        priceChangesWithGuests: item.priceChangesWithGuests ?? null,
        minStay: item.minStay,
        latitude: item.latitude,
        longitude: item.longitude,
        city: item.city ?? ((item as unknown as Record<string, unknown>).City as string | undefined),
        state: item.state ?? ((item as unknown as Record<string, unknown>).State as string | undefined),
        country: item.country ?? ((item as unknown as Record<string, unknown>).Country as string | undefined),
        accommodationType: item.accommodationType ?? null,
        dormGenderPolicy: item.dormGenderPolicy ?? null,
        dormBedCount: item.dormBedCount ?? null,
        allowGuestBunkSelection: item.allowGuestBunkSelection,
        lowerBunkSurchargePerNight: item.lowerBunkSurchargePerNight ?? null,
        clusterRole: item.clusterRole ?? null,
        clusterId: item.clusterId ?? null,
        isParentCluster: item.isParentCluster ?? (item.clusterRole ? item.clusterRole.toUpperCase() === 'PARENT' : null),
        isGuestReadyHost: item.isGuestReadyHost,
        engagementBadge: item.engagementBadge ?? null,
    };
}

/** TASK-1664: row shape from `GET /api/listings/{id}/reviews` (camelCase JSON). */
type ListingReviewRow = {
    id: number;
    guestName?: string | null;
    rating: number;
    title?: string | null;
    body?: string | null;
    createdAt: string;
    hostResponse?: string | null;
    hostResponseAt?: string | null;
    photoUrls?: string[] | null;
    isVerifiedStay?: boolean;
    ratingCleanliness?: number | null;
    ratingValue?: number | null;
    ratingCheckin?: number | null;
    ratingCommunication?: number | null;
    ratingAccuracy?: number | null;
    ratingLocation?: number | null;
};

import {
    mergeListingAndExternalReviews,
    reviewSourceBadgeColor,
    normalizeReviewSource,
    stripReviewScraperBoilerplate,
    type ExternalReviewRow,
} from '@/components/property/reviewMerge';
// REV-046: QR "Guest feedback" notes. Own list, own block, never merged into the reviews above.
import { normalizeGuestFeedback, type GuestFeedbackItem } from '@/components/property/guestFeedback';
import GuestFeedbackSection from '@/components/property/GuestFeedbackCards';
import SellerDetailsBlock from '@/components/marketplace/SellerDetailsBlock';
import { isBrowsingAtlastays } from '@/utils/atlastaysBrowsing';
import ReviewLocaleChip from '@/components/property/ReviewLocaleChip'; // REV-041

/** TASK-1359: Convert YouTube/Vimeo watch URL to embed URL, or return null if unrecognised. */
function toEmbedUrl(url: string): string | null {
    try {
        const u = new URL(url);
        // YouTube: https://www.youtube.com/watch?v=ID or https://youtu.be/ID
        if (u.hostname === 'youtu.be') return `https://www.youtube.com/embed/${u.pathname.slice(1)}`;
        if (u.hostname.includes('youtube.com')) {
            const v = u.searchParams.get('v');
            return v ? `https://www.youtube.com/embed/${v}` : null;
        }
        // Vimeo: https://vimeo.com/ID
        if (u.hostname === 'vimeo.com') {
            const id = u.pathname.slice(1).split('/')[0];
            return id ? `https://player.vimeo.com/video/${id}` : null;
        }
        return null;
    } catch { return null; }
}

/** Avoid `new Date(x).toISOString()` on invalid URL params — throws RangeError and trips the route error boundary. */
function isoFromUrlDateParam(value: string | null): string | undefined {
    if (value == null) return undefined;
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    const d = new Date(trimmed);
    if (!Number.isFinite(d.getTime())) return undefined;
    try {
        return d.toISOString();
    } catch {
        return undefined;
    }
}

// MKT-113: on the Atlastays marketplace, similar stays are the other homes in the same city from ANY host
// (not just the current host's), and the current home is left out. Each row keeps its own tenantSlug.
async function fetchMarketplaceSimilarByCity(listingId: number, city: string, signal: AbortSignal): Promise<unknown[]> {
    const cityName = city.trim();
    if (!cityName) return [];
    const res = await fetch(buildApiUrl(`/marketplace/listings?city=${encodeURIComponent(cityName)}&pageSize=24`), {
        headers: { Accept: 'application/json', ...getApiHeaders() },
        signal,
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { items?: Array<Record<string, any>> } | null;
    const rows = json && Array.isArray(json.items) ? json.items : [];
    return rows
        .filter((it) => Number(it?.id) > 0 && Number(it.id) !== listingId)
        .map((it) => ({
            id: it.id,
            name: it.displayName || it.title,
            propertyName: it.title,
            coverPhotoUrl: it.coverImageUrl,
            city: it.city,
            maxGuests: it.maxGuests,
            pricePerNight: it.pricePerNight,
            rating: it.rating,
            reviewCount: it.reviewCount,
            tenantSlug: it.tenantSlug,
        }));
}

const PropertyDetails = () => {
    const [askHostOpen, setAskHostOpen] = useState(false);
    const location = useLocation();
    const { propertySlug: propertySlugParam, unitSlug: unitSlugParam, id: legacyIdParam } = useParams();
    const { properties: apiProperties } = useTenantListings();
    const { listingsById } = usePropertyListings();

    // TL-GUEST: same map data + branching as LocationPage (`/location`).
    const mapTenant = _getTenantCtx();
    const mapTenantSlug = mapTenant?.slug;
    const locationTenantOverrides = useMemo(
        () => getTenantOverrides(mapTenantSlug ?? ''),
        [mapTenantSlug],
    );
    const mapLocation = mapTenant?.mapLocation ?? locationTenantOverrides.mapLocation;
    const tenantNameForMap = mapTenant?.name?.trim() || getTenantBrandName();
    const propertyPins = useMemo<MapPin[]>(() => {
        const seen = new Map<number, MapPin>();
        for (const l of Object.values(listingsById)) {
            const lat = typeof l.latitude === 'number' ? l.latitude : null;
            const lng = typeof l.longitude === 'number' ? l.longitude : null;
            if (lat == null || lng == null) continue;
            const pid = l.propertyId;
            if (pid == null || !Number.isFinite(pid)) continue;
            if (seen.has(pid)) continue;
            seen.set(pid, {
                id: `property-${pid}`,
                lat,
                lng,
                title: l.propertyName?.trim() || t('sweep.property2', { pid }),
                subtitle: l.propertyAddress ?? undefined,
            });
        }
        return Array.from(seen.values());
    }, [listingsById]);
    const useMultiPin = propertyPins.length >= 2;

    const normalizedLegacyParts = (legacyIdParam ?? '').split('-');
    const legacyUnitSlug = normalizedLegacyParts.pop();
    const legacyPropertySlug = normalizedLegacyParts.join('-') || undefined;
    const propertySlug = propertySlugParam ?? legacyPropertySlug;
    const listingIdParam = unitSlugParam ?? legacyUnitSlug ?? legacyIdParam;
    const listingId = listingIdParam ? Number(listingIdParam) : NaN;
    const [data, setData] = useState<Property | null>(null);
    const [notFound, setNotFound] = useState(false);
    // TASK-7195 four-state rule: a FAILED listing fetch used to call setNotFound(true), so a
    // network/5xx error rendered "Home not found — please check the link" and told a guest the
    // property does not exist. Absent and unreachable are different states; keep them apart.
    const [loadFailed, setLoadFailed] = useState(false);
    const [listingPropertyId, setListingPropertyId] = useState<string | number | null>(null);
    const [resolvedListingId, setResolvedListingId] = useState<string | number | null>(null);
    // TASK-2739-v1: "Draft" | "Published" (undefined on legacy payloads = treated as live).
    const [publishStatus, setPublishStatus] = useState<string | undefined>(undefined);
    const [listingLookupError, setListingLookupError] = useState<string | null>(null);
    const [isListingLookupPending, setIsListingLookupPending] = useState(false);
    const [showAmenitiesModal, setShowAmenitiesModal] = useState(false);
    const amenitiesModalRef = useFocusTrap<HTMLDivElement>(showAmenitiesModal);
    const amenitiesModalTitleId = 'amenities-modal-title';
    useEffect(() => {
      if (!showAmenitiesModal) return;
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setShowAmenitiesModal(false);
      };
      document.addEventListener('keydown', onKeyDown);
      return () => document.removeEventListener('keydown', onKeyDown);
    }, [showAmenitiesModal]);
    const [showAboutMore, setShowAboutMore] = useState(false);
    const [showAllReviews, setShowAllReviews] = useState(false);
    const [failedPhotos, setFailedPhotos] = useState<Record<string, boolean>>({});
    const [bypassTransformPhotos, setBypassTransformPhotos] = useState<Record<string, boolean>>({});
    const handlePhotoError = useCallback((failedUrl: string) => {
      // GUEST-151: if /img transform fails on a gallery tile, fall back to the raw original image URL
      // once before dropping the tile, so a transform glitch never collapses the 5-photo collage to 1 photo.
      setBypassTransformPhotos((prev) => {
        if (!prev[failedUrl]) {
          return { ...prev, [failedUrl]: true };
        }
        setFailedPhotos((fp) => ({ ...fp, [failedUrl]: true }));
        return prev;
      });
    }, []);
    /** TASK-102112: guest review star filter (null = All) + sort. Pure client-side —
        filtering/sorting re-renders the already-fetched cards instantly, no reload. */
    const [reviewStarFilter, setReviewStarFilter] = useState<number | null>(null);
    const [onlyReviewsWithPhotos, setOnlyReviewsWithPhotos] = useState(false);
    // MKT-135: Wave 20 neighborhood summary, included perks, host reply speed & verified traveler photos
    const [wave20Neighborhood, setWave20Neighborhood] = useState<NeighborhoodSummaryResult | null>(null);
    const [wave20IncludedPerks, setWave20IncludedPerks] = useState<IncludedPerkItem[]>([]);
    const [wave20ReplySpeedBadge, setWave20ReplySpeedBadge] = useState<string | null>(null);
    const [wave20VerifiedReviewPhotos, setWave20VerifiedReviewPhotos] = useState<PublicReviewPhoto[]>([]);
    const [reviewSort, setReviewSort] = useState<ReviewSortKey>('recent');
    const [reviewKeyword, setReviewKeyword] = useState('');
    const [reviewTopic, setReviewTopic] = useState<string | null>(null);
    const [stickyBookingSummary, setStickyBookingSummary] = useState<BookingStickySummary | null>(null);
    const unitType = inferUnitType({ id: data?.id, property_name: data?.property_name });
    const { booking, setProperty, updateBooking } = useBooking();
    const [searchParams] = useSearchParams();
    const tenantSlugFromUrl = searchParams.get('tenant')?.trim() || null;
    const isBrandAtlastaysParam = searchParams.get('brand')?.trim().toLowerCase() === 'atlastays';
    const isMarketplaceSurface = isMarketplaceMode() || isMarketplaceHostname() || isBrandAtlastaysParam;
    const isMarketplaceHost = Boolean(_getTenantCtx()?.isMarketplaceRoot) || isMarketplaceSurface || Boolean(tenantSlugFromUrl);
    const isMarketplaceDetail = isMarketplaceHost;
    const isNonAtlasMarketplaceListing = Boolean(isMarketplaceHost && tenantSlugFromUrl && tenantSlugFromUrl.toLowerCase() !== 'atlas');
    const listingTenantName = useListingTenantName(isMarketplaceDetail ? tenantSlugFromUrl : null);

    // GUEST-199: atlastays.com only; non-null when this host has not accepted the terms yet.
    const messageHost = useMessageHost(resolvedListingId, tenantSlugFromUrl);
    const ppPaidOnAtlastays = usePaidOnAtlastays(resolvedListingId, tenantSlugFromUrl);
    const [listingTenantCtx, setListingTenantCtx] = useState<TenantInfo | null>(() => {
      if (tenantSlugFromUrl) {
        const cached = getCachedListingTenantContext(tenantSlugFromUrl);
        if (cached !== undefined) return cached;
      }
      return null;
    });

    useEffect(() => {
      if (!isNonAtlasMarketplaceListing || !tenantSlugFromUrl) {
        setListingTenantCtx(null);
        return;
      }
      let active = true;
      fetchListingTenantContext(tenantSlugFromUrl).then((ctx) => {
        if (active && ctx) {
          setListingTenantCtx(ctx);
        }
      });
      return () => {
        active = false;
      };
    }, [isNonAtlasMarketplaceListing, tenantSlugFromUrl]);
    // TASK-1039953 / TASK-1040085: Build a back-to-results link preserving ?brand=atlastays and utm_* params
    const hasSearchFilters = useMemo(
        () => hasPropertyDetailSearchFilters(searchParams),
        [searchParams],
    );

    const backToResultsHref = useMemo(
        () => buildPropertyDetailBackHref(searchParams, isMarketplaceDetail),
        [searchParams, isMarketplaceDetail],
    );
    // TASK-102485: WIRED, not removed. This "Check Availability / Try Again" panel used to sit
    // behind `const showAvailabilityPlaceholder = false` — a permanently-false guard that could
    // never render, silently masking the degraded-state UI for a failed listing lookup (the
    // lookup error string was set via setListingLookupError but destructured away and never
    // rendered, while resolvedListingId stayed null so the AvailabilityCalendar never mounted
    // and the UnitBookingWidget fail-OPENED an all-available calendar). Wire the panel to the
    // real lookup-failure state instead: no resolved id, lookup settled, and an error recorded.
    const showAvailabilityPlaceholder =
      !resolvedListingId && !isListingLookupPending && listingLookupError != null;
    const { t, language, formatDate } = useTranslation();
    const activeLocale = language && language !== 'en' ? language : undefined;

    const [fav, setFav] = useState(false);
    const [similarFromApi, setSimilarFromApi] = useState<null | { loading: boolean; items: any[] }>(null);
    /** TASK-1726: host response time badge text (e.g. "Replies in <1h"). */
    const [responseTimeBadge, setResponseTimeBadge] = useState<string | null>(null);
    /** TASK-1312: review reply-rate badge text (e.g. "Replies to 95% of reviews"). */
    const [reviewReplyRateBadge, setReviewReplyRateBadge] = useState<string | null>(null);
    /** AMN-001: amenity master code→label map */
    const [amenityMaster, setAmenityMaster] = useState<Map<string, string>>(new Map());
    const [amenityCategoryMaster, setAmenityCategoryMaster] = useState<Map<string, string>>(new Map());

    // Lightbox state
    const isPhone = useIsPhone();
    const [actionsSlot, setActionsSlot] = useState<HTMLDivElement | null>(null);
    const onPhone = (slot: HTMLDivElement | null, node: React.ReactNode) => (isPhone && slot ? createPortal(node, slot) : node);
    const [showLightbox, setShowLightbox] = useState(false);
    const [lightboxIndex, setLightboxIndex] = useState(0);
    // REV-017: Review photos lightbox state
    const [reviewLightboxImages, setReviewLightboxImages] = useState<string[] | null>(null);
    const [reviewLightboxIndex, setReviewLightboxIndex] = useState(0);

    /** G3-001: live reviews from `GET /api/listings/{id}/reviews` when listing id resolves */
    const [listingReviewsFromApi, setListingReviewsFromApi] = useState<null | {
        loading: boolean;
        averageRating: number;
        totalCount: number;
        reviews: ListingReviewRow[];
    }>(null);
    /** TASK-1979: GBP-imported reviews from `GET /api/public/listings/{id}`. */
    const [externalReviewsFromApi, setExternalReviewsFromApi] = useState<ExternalReviewRow[]>([]);
    /** REV-030: blended star counts from `GET /api/public/listings/{id}`. */
    const [publicRatingStarCounts, setPublicRatingStarCounts] = useState<number[] | null>(null);
    /** GUEST-060: what the price covers, from GET /api/public/listings/{id}; the catalog row and GET /listings/{id} may not carry it. */
    const [publicGuestFacts, setPublicGuestFacts] = useState<IncludedGuestFields | null>(null);
    /**
     * REV-046: review-QR "Guest feedback" notes (`guestFeedback` on both review endpoints). Kept apart from
     * `listingReviewsFromApi` / `externalReviewsFromApi` on purpose: nothing derived from this list may feed
     * `ppMergedReviews`, the combined count or average, the star bars, the filter counts or the JSON-LD.
     */
    const [guestFeedbackFromApi, setGuestFeedbackFromApi] = useState<GuestFeedbackItem[]>([]);

    // AMN-001: Fetch amenity master list once on mount
    useEffect(() => {
        let active = true;
        fetch(buildApiUrl('/listings/amenities/master'), { headers: getApiHeaders() })
            .then((r) => r.ok ? r.json() : Promise.reject())
            .then((items: unknown) => {
                if (!active || !Array.isArray(items)) return;
                const map = new Map<string, string>();
                const catMap = new Map<string, string>();
                (items as { code: string; label: string; category?: string }[]).forEach(({ code, label, category }) => {
                    if (code && label) {
                        map.set(code.toLowerCase(), label);
                        catMap.set(code.toLowerCase(), category || 'General');
                    }
                });
                setAmenityMaster(map);
                setAmenityCategoryMaster(catMap);
            })
            .catch(() => { /* non-critical */ });
        return () => { active = false; };
    }, []);

    // TASK-1726: Fetch host response time badge once per listing load
    useEffect(() => {
        let active = true;
        fetch(buildApiUrl('/listings/response-time'), { headers: getApiHeaders() })
            .then((r) => r.ok ? r.json() : Promise.reject())
            .then((body: { badgeText?: string | null }) => {
                if (active && body?.badgeText) setResponseTimeBadge(body.badgeText);
            })
            .catch(() => { /* non-critical */ });
        return () => { active = false; };
    }, []);

    // TASK-1312: Fetch review reply-rate badge once per listing load
    useEffect(() => {
        let active = true;
        fetch(buildApiUrl('/listings/review-reply-rate'), { headers: getApiHeaders() })
            .then((r) => r.ok ? r.json() : Promise.reject())
            .then((body: { badgeText?: string | null }) => {
                if (active && body?.badgeText) setReviewReplyRateBadge(body.badgeText);
            })
            .catch(() => { /* non-critical */ });
        return () => { active = false; };
    }, []);

    // Hydrate booking context from URL search params (passed from SearchPage or deep-link tests).
    useEffect(() => {
        const checkInIso = isoFromUrlDateParam(searchParams.get('checkIn'));
        const checkOutIso = isoFromUrlDateParam(searchParams.get('checkOut'));
        const guestsRaw = searchParams.get('guests');
        const guestsParsed = guestsRaw != null && guestsRaw.trim() !== '' ? Number(guestsRaw) : NaN;
        const guests = Number.isFinite(guestsParsed) && guestsParsed > 0 ? guestsParsed : null;
        if (checkInIso || checkOutIso || guests) {
            updateBooking({
                ...(checkInIso ? { checkIn: checkInIso } : {}),
                ...(checkOutIso ? { checkOut: checkOutIso } : {}),
                ...(guests ? { guests } : {}),
            });
        }
    }, [searchParams, updateBooking]);
    const nightlyPrice = useMemo(() => {
        if (!data) return null;
        try {
            return calculateNightlyPrice({
                unitType,
                checkInDate: new Date(),
                guests: 2,
            });
        } catch {
            return null;
        }
    }, [data, unitType]);

    const listingNumericForPricing = Number(resolvedListingId ?? data?.listingId ?? NaN);
    // TASK-2118: wait for our OWN listingId before fetching the daily pricing summary at all -- passing
    // `undefined` here used to still fire the catalog-wide (`*`) request on first render (before
    // resolvedListingId/data resolve), contradicting TASK-7823's "a property page does not price
    // the whole catalog" and surfacing as a CORS console error on that heavily-contended bucket.
    const dailyPricing = useDailyPricingSummary(
      Number.isFinite(listingNumericForPricing) && listingNumericForPricing > 0
        ? listingNumericForPricing
        : undefined,
      { skip: !(Number.isFinite(listingNumericForPricing) && listingNumericForPricing > 0) },
    );
    const dailyPricingRow = useMemo(() => {
        if (!Number.isFinite(listingNumericForPricing) || listingNumericForPricing <= 0) return undefined;
        return dailyPricing.data?.listings?.find((l) => l.listingId === listingNumericForPricing);
    }, [dailyPricing.data?.listings, listingNumericForPricing]);

    // GUEST-064: ONE from-price, the one the search card and the booking box show
    // (getTodayBreakdownFromListing().actualPrice). No synthetic estimate: until the real rate has
    // loaded this is 0 and the mobile bar shows a skeleton instead of a number that changes.
    const directBookingNightly = useMemo(() => {
        if (!dailyPricingRow) return 0;
        const actual = getTodayBreakdownFromListing(dailyPricingRow).actualPrice;
        return Number.isFinite(actual) && actual > 0 ? actual : 0;
    }, [dailyPricingRow]);


    useEffect(() => {
        const lookupId = listingIdParam;

        if (!lookupId) {
            setListingPropertyId(null);
            setResolvedListingId(null);
            setListingLookupError(t('propertyDetails.availabilityTempUnavailable'));
            setIsListingLookupPending(false);
            return;
        }

        const controller = new AbortController();
        setListingPropertyId(null);
        setResolvedListingId(null);
        setListingLookupError(null);
        setIsListingLookupPending(true);

        const loadListing = async () => {
            try {
                const listing = await resolveListing(String(lookupId), controller.signal, tenantSlugFromUrl, activeLocale);
                if (!listing) {
                    setListingLookupError(t('propertyDetails.propertyNotAvailable'));
                    return;
                }
                if (!listing.propertyId) {
                    setListingLookupError(t('propertyDetails.availabilityTempUnavailable'));
                    return;
                }
                setListingPropertyId(listing.propertyId);
                setResolvedListingId(listing.id);
                // MKT-079: record marketplace ListingOpen funnel event
                const funnelListingId = Number(listing.id);
                if (Number.isFinite(funnelListingId) && funnelListingId > 0) {
                    void recordMarketplaceFunnelEvent({ eventType: 'ListingOpen', listingId: funnelListingId });
                }
                // TASK-2739-v1: resolveListing hits GET /listings/{id} (detail, unfiltered) which
                // returns publishStatus even for Draft listings — drive noindex + the booking notice.
                const psFromResolve = (listing as { publishStatus?: unknown }).publishStatus;
                if (typeof psFromResolve === 'string') setPublishStatus(psFromResolve);
                const mgFromResolve = parseMaxGuestsFromPayload(listing as Record<string, unknown>);
                const resolveDorm = readDormListingFields(listing as Record<string, unknown>);
                const resolveIsDorm = readCanonicalIsDorm(listing as Record<string, unknown>);
                if (mgFromResolve != null) {
                    // GCP-138 (map row 66): the API's canonical effectiveMaxGuests always wins over any
                    // stale static-catalog figure (never Math.max with a larger static default).
                    setData((prev) =>
                        prev
                            ? {
                                  ...prev,
                                  maxGuests: mgFromResolve,
                                  effectiveMaxGuests: mgFromResolve,
                                  isDorm: resolveIsDorm,
                                  ...(resolveDorm.accommodationType != null ? { accommodationType: resolveDorm.accommodationType } : {}),
                                  ...(resolveDorm.bedCount != null ? { dormBedCount: resolveDorm.bedCount } : {}),
                              }
                            : prev,
                    );
                }
            } catch {
                if (controller.signal.aborted) return;
                setListingLookupError(t('propertyDetails.availabilityTempUnavailable'));
                // Fallback so booking widget still gets a listing ID from static data (e.g. when API tenant is misconfigured)
                const fallbackId = data?.listingId;
                if (typeof fallbackId === 'number' && Number.isFinite(fallbackId)) {
                    setResolvedListingId(fallbackId);
                }
            } finally {
                if (!controller.signal.aborted) {
                    setIsListingLookupPending(false);
                }
            }
        };

        loadListing();

        return () => {
            controller.abort();
        };
    }, [listingIdParam, data?.listingId, tenantSlugFromUrl, activeLocale]);

    // Public /listings only Includes cover + SortOrder==1, so catalog property_img is incomplete.
    // Hydrate full photoUrls from GET /listings/{id} once per listing for "View gallery".
    // TASK-7824 root cause: this effect listed `data` in its deps. Each setData() (photos /
    // maxGuests / hostPhone) created a new object, re-ran the effect, and stacked 2–6 identical
    // GET /listings/{id} calls (plus resolveListing on the same URL). Depend on listing-id
    // primitives only; `dedupedJsonFetch` still collapses this caller with resolveListing.
    const detailPhotosHydratedRef = React.useRef<string | null>(null);
    // GUEST-151: remember the richest photo list seen per listingId so catalog re-renders (which carry
    // only 1 cover photo from GET /listings/public) can NEVER overwrite a hydrated 5+ photo gallery.
    const hydratedGalleryByListingRef = React.useRef<Map<number, string[]>>(new Map());
    const setDataPreservingGallery = useCallback((next: Property) => {
        setData((prev) => {
            const nextLid = Number(next.listingId ?? next.id ?? NaN);
            const nextGallery = filterGuestImageUrls(next.property_img ?? []);
            const prevSameListing =
                prev != null && Number(prev.listingId ?? prev.id ?? NaN) === nextLid;
            const prevGallery = prevSameListing ? filterGuestImageUrls(prev.property_img ?? []) : [];
            const cachedGallery =
                Number.isFinite(nextLid) && nextLid > 0
                    ? (hydratedGalleryByListingRef.current.get(nextLid) ?? [])
                    : [];
            let richest = nextGallery;
            if (prevGallery.length > richest.length) richest = prevGallery;
            if (cachedGallery.length > richest.length) richest = cachedGallery;
            if (Number.isFinite(nextLid) && nextLid > 0 && richest.length > cachedGallery.length) {
                hydratedGalleryByListingRef.current.set(nextLid, richest);
            }
            const merged: Property = richest.length > nextGallery.length ? { ...next, property_img: richest } : { ...next };
            if (prevSameListing && prev) {
                if (!merged.checkInTime && prev.checkInTime) merged.checkInTime = prev.checkInTime;
                if (!merged.checkOutTime && prev.checkOutTime) merged.checkOutTime = prev.checkOutTime;
                if ((!merged.photos || merged.photos.length === 0) && prev.photos && prev.photos.length > 0) {
                    merged.photos = prev.photos;
                }
                if ((!merged.photoTour || merged.photoTour.length === 0) && prev.photoTour && prev.photoTour.length > 0) {
                    merged.photoTour = prev.photoTour;
                }
                if (prev.isGuestReadyHost === true && !merged.isGuestReadyHost) {
                    merged.isGuestReadyHost = true;
                }
                if (prev.engagementBadge && !merged.engagementBadge) {
                    merged.engagementBadge = prev.engagementBadge;
                }
            }
            return merged;
        });
    }, []);
    const [photoDetailSettledFor, setPhotoDetailSettledFor] = useState<number | null>(null);
    // GUEST-196: set when the photo detail call is slow; only lets the cover photo we already have show, never "Photos coming soon".
    const [photoWaitExpiredFor, setPhotoWaitExpiredFor] = useState<number | null>(null);
    const hasPropertyRow = data != null;
    const dataListingId = data?.listingId ?? null;
    useEffect(() => {
        if (!hasPropertyRow) return;
        const lid = Number(resolvedListingId ?? dataListingId ?? listingId ?? NaN);
        if (!Number.isFinite(lid) || lid <= 0) return;
        const hydrationKey = `${lid}:${tenantSlugFromUrl ?? ''}:${activeLocale ?? 'en'}`;
        if (detailPhotosHydratedRef.current === hydrationKey) return;

        const ac = new AbortController();
        // GUEST-196: a slow detail call must not leave an empty grey hero forever; after a bounded wait the page
        // shows the cover photo it already has (or "Photos coming soon"), and the full gallery still joins when it arrives.
        const photoWaitTimer = setTimeout(() => {
            if (!ac.signal.aborted) setPhotoWaitExpiredFor(lid);
        }, PHOTO_DETAIL_MAX_WAIT_MS);
        void fetchListingById(lid, ac.signal, {
            ...(activeLocale ? { locale: activeLocale } : {}),
            tenantSlug: tenantSlugFromUrl,
        })
            .then((detail) => {
                if (ac.signal.aborted) return;
                const d = detail as Record<string, unknown>;
                // TASK-2739-v1: GET /listings/{id} also carries publishStatus; keep state in sync.
                if (typeof d.publishStatus === 'string') setPublishStatus(d.publishStatus);
                const mg = parseMaxGuestsFromPayload(d);
                const dorm = readDormListingFields(d);
                const rawPhone = d.hostPhone ?? d.contactPhone;
                const phone = typeof rawPhone === 'string' && rawPhone.trim() ? rawPhone.trim() : null;

                const rawPhotoUrls = Array.isArray(d.photoUrls)
                    ? (d.photoUrls as unknown[])
                          .filter((v): v is string => typeof v === 'string')
                    : [];
                const photoUrls = filterGuestImageUrls(rawPhotoUrls);
                const coverUrl = sanitizeGuestImageUrl(
                    typeof d.coverPhotoUrl === 'string' ? d.coverPhotoUrl : undefined,
                );
                const hydratedImages = photoUrls.length > 0 ? photoUrls : (coverUrl ? [coverUrl] : []);
                if (hydratedImages.length > (hydratedGalleryByListingRef.current.get(lid)?.length ?? 0)) {
                    hydratedGalleryByListingRef.current.set(lid, hydratedImages);
                }
                const detailCheckIn = typeof d.checkInTime === 'string' && d.checkInTime.trim() ? d.checkInTime.trim() : null;
                const detailCheckOut = typeof d.checkOutTime === 'string' && d.checkOutTime.trim() ? d.checkOutTime.trim() : null;
                detailPhotosHydratedRef.current = hydrationKey;
                setPhotoDetailSettledFor(lid);

                setData((prev) => {
                    if (!prev) return prev;
                    const updates: Partial<typeof prev> = {
                        ...extractListingDetailPolicyUpdates(d, prev),
                    };
                    if (activeLocale) {
                        const locName =
                            (typeof d.displayName === 'string' && d.displayName.trim())
                            || (typeof d.name === 'string' && d.name.trim())
                            || null;
                        if (locName) updates.property_name = locName;
                        const locDesc =
                            (typeof d.metaDescription === 'string' && d.metaDescription.trim())
                            || (typeof d.description === 'string' && d.description.trim())
                            || null;
                        if (locDesc) updates.property_description = locDesc;
                        if (typeof d.hostAbout === 'string' && d.hostAbout.trim()) updates.hostAbout = d.hostAbout.trim();
                        if (typeof d.houseRulesText === 'string' && d.houseRulesText.trim()) updates.houseRulesText = d.houseRulesText.trim();
                    }
                    if (detailCheckIn && !prev.checkInTime) updates.checkInTime = detailCheckIn;
                    if (detailCheckOut && (!prev.checkOutTime || prev.checkOutTime.trim() === '09:00')) {
                        updates.checkOutTime = detailCheckOut;
                    }
                    // GCP-138 (map row 66): API canonical effectiveMaxGuests always wins over static catalog defaults.
                    if (mg != null && (mg !== prev.maxGuests || mg !== prev.effectiveMaxGuests)) {
                        updates.maxGuests = mg;
                        updates.effectiveMaxGuests = mg;
                    }
                    const detailIsDorm = readCanonicalIsDorm(d);
                    if (detailIsDorm !== Boolean(prev.isDorm)) {
                        updates.isDorm = detailIsDorm;
                    }
                    const rawInfantsLimit = d.infantsCountTowardGuestLimit ?? d.InfantsCountTowardGuestLimit;
                    if (typeof rawInfantsLimit === 'boolean' && rawInfantsLimit !== Boolean(prev.infantsCountTowardGuestLimit)) {
                        updates.infantsCountTowardGuestLimit = rawInfantsLimit;
                    }
                    if (phone !== null && !prev.hostPhone) {
                        updates.hostPhone = phone;
                    }
                    // HSL-011: dorm facts (type, gender rule, bed count) come from the listing detail payload only.
                    if (dorm.accommodationType !== (prev.accommodationType ?? null)) updates.accommodationType = dorm.accommodationType;
                    if (dorm.dormGenderPolicy !== (prev.dormGenderPolicy ?? null)) updates.dormGenderPolicy = dorm.dormGenderPolicy;
                    if (dorm.bedCount !== (prev.dormBedCount ?? null)) updates.dormBedCount = dorm.bedCount;
                    const rawAllowBunk = d.allowGuestBunkSelection ?? (d as Record<string, unknown>).AllowGuestBunkSelection;
                    if (typeof rawAllowBunk === 'boolean' && rawAllowBunk !== prev.allowGuestBunkSelection) updates.allowGuestBunkSelection = rawAllowBunk;
                    const rawLowerSurcharge = d.lowerBunkSurchargePerNight ?? (d as Record<string, unknown>).LowerBunkSurchargePerNight;
                    const parsedLowerSurcharge = rawLowerSurcharge != null && rawLowerSurcharge !== '' && Number.isFinite(Number(rawLowerSurcharge)) && Number(rawLowerSurcharge) >= 0 ? Number(rawLowerSurcharge) : null;
                    if (parsedLowerSurcharge !== (prev.lowerBunkSurchargePerNight ?? null)) updates.lowerBunkSurchargePerNight = parsedLowerSurcharge;
                    // CLU-011: cluster role/id from the listing detail payload only.
                    const cluster = readClusterListingFields(d);
                    if (cluster.clusterRole !== (prev.clusterRole ?? null)) updates.clusterRole = cluster.clusterRole;
                    if (cluster.clusterId !== (prev.clusterId ?? null)) updates.clusterId = cluster.clusterId;
                    const wholeId = typeof d.wholeRoomListingId === 'number' ? d.wholeRoomListingId : null;
                    const wholeName = typeof d.wholeRoomName === 'string' ? d.wholeRoomName : null;
                    const wholeRate = typeof d.wholeRoomNightlyRate === 'number' ? d.wholeRoomNightlyRate : null;
                    const wholeParent = Boolean(d.isHostelWholeRoomParent);
                    if (wholeId !== (prev.wholeRoomListingId ?? null)) updates.wholeRoomListingId = wholeId;
                    if (wholeName !== (prev.wholeRoomName ?? null)) updates.wholeRoomName = wholeName;
                    if (wholeRate !== (prev.wholeRoomNightlyRate ?? null)) updates.wholeRoomNightlyRate = wholeRate;
                    if (wholeParent !== Boolean(prev.isHostelWholeRoomParent)) updates.isHostelWholeRoomParent = wholeParent;
                    Object.assign(updates, mergeHydratedGuestReadyBadge(prev, d));
                    const prevGallery = filterGuestImageUrls(prev.property_img ?? []);
                    if (hydratedImages.length > prevGallery.length) {
                        updates.property_img = hydratedImages;
                    }
                    const hydratedPhotos = normalizePublicListingPhotos(d.photos ?? d.Photos);
                    if (
                        hydratedPhotos.length > 0 &&
                        (!prev.photos ||
                            prev.photos.length === 0 ||
                            (hydratedPhotos.some((p) => Boolean(p.roomTag)) && !prev.photos.some((p) => Boolean(p.roomTag))))
                    ) {
                        updates.photos = hydratedPhotos;
                    }
                    return Object.keys(updates).length > 0 ? { ...prev, ...updates } : prev;
                });
            })
            .catch(() => {
                // A failed detail call is a settled answer too: show what we have, not a skeleton forever.
                if (!ac.signal.aborted) setPhotoDetailSettledFor(lid);
            });
        return () => {
            clearTimeout(photoWaitTimer);
            ac.abort();
        };
    }, [hasPropertyRow, resolvedListingId, dataListingId, listingId, activeLocale, tenantSlugFromUrl]);

    // "About this home": the description the host entered under Rooms & prices → Listing details.
    const hostDescription = useListingHostDescription(Number(resolvedListingId ?? dataListingId ?? listingId ?? NaN));

    /** TASK-1466: deep links e.g. `/homes/.../123?bookingId=1&t=...` load host phone without exposing it on public catalog. */
    const bookingIdForContact = searchParams.get('bookingId');
    const contactToken = searchParams.get('t');
    const lastListingContactKeyRef = React.useRef<string>('');
    useEffect(() => {
        if (!data) return;
        const bid = Number(bookingIdForContact);
        const tok = contactToken?.trim() ?? '';
        const lid = Number(resolvedListingId ?? data.listingId ?? NaN);
        if (!Number.isFinite(bid) || bid <= 0 || !tok || !Number.isFinite(lid) || lid <= 0) return;
        const dedupeKey = `${lid}:${bid}:${tok}`;
        if (lastListingContactKeyRef.current === dedupeKey) return;
        const ac = new AbortController();
        void fetchListingContact(lid, bid, tok, ac.signal)
            .then((c) => {
                const phone = c?.hostPhone?.trim();
                if (!phone || ac.signal.aborted) return;
                setData((prev) => {
                    if (!prev) return prev;
                    lastListingContactKeyRef.current = dedupeKey;
                    return { ...prev, hostPhone: phone };
                });
            })
            .catch(() => {});
        return () => ac.abort();
    }, [bookingIdForContact, contactToken, resolvedListingId, data]);

    useEffect(() => {
        const lid = resolvedListingId;
        if (lid == null) {
            setListingReviewsFromApi(null);
            setExternalReviewsFromApi([]);
            setGuestFeedbackFromApi([]);
            return;
        }
        const num = typeof lid === 'number' ? lid : Number(lid);
        if (!Number.isFinite(num) || num <= 0) {
            setListingReviewsFromApi(null);
            setExternalReviewsFromApi([]);
            setPublicRatingStarCounts(null);
            setPublicGuestFacts(null);
            setGuestFeedbackFromApi([]);
            return;
        }
        const ac = new AbortController();
        setListingReviewsFromApi({ loading: true, averageRating: 0, totalCount: 0, reviews: [] });
        setExternalReviewsFromApi([]);
        setPublicRatingStarCounts(null);
        setPublicGuestFacts(null);
        setGuestFeedbackFromApi([]);
        void (async () => {
            try {
                const [nativeRes, publicRes] = await Promise.all([
                    fetch(buildApiUrl(`/api/listings/${num}/reviews`), {
                        headers: getApiHeaders(tenantSlugFromUrl),
                        signal: ac.signal,
                    }),
                    fetch(
                        buildApiUrl(
                            `/api/public/listings/${num}${activeLocale ? `?locale=${encodeURIComponent(activeLocale)}` : ''}`,
                        ),
                        {
                            headers: getApiHeaders(tenantSlugFromUrl),
                            signal: ac.signal,
                        },
                    ),
                ]);
                if (ac.signal.aborted) return;

                // Named type, not `typeof nativePayload`: at the assignment below the variable is
                // control-flow-narrowed to `null`, so `as typeof nativePayload` cast the response
                // to `null` and every later property read resolved to `never` (tsc TS2339).
                type NativeReviewsPayload = {
                    averageRating?: number;
                    totalCount?: number;
                    reviews?: ListingReviewRow[];
                    externalReviews?: ExternalReviewRow[];
                    /** REV-046: not part of totalCount / averageRating. */
                    guestFeedback?: unknown;
                };
                let nativePayload: NativeReviewsPayload | null = null;
                if (nativeRes.ok) {
                    nativePayload = (await nativeRes.json()) as NativeReviewsPayload;
                } else if (!ac.signal.aborted) {
                    setListingReviewsFromApi(null);
                }

                // REV-046: the same note list arrives on both endpoints; read either, so one endpoint
                // failing does not hide the notes. Never merged into the review list below.
                let publicGuestFeedback: unknown;
                if (publicRes.ok) {
                    const publicPayload = (await publicRes.json()) as {
                        externalReviews?: ExternalReviewRow[];
                        ratingStarCounts?: number[] | null;
                        RatingStarCounts?: number[] | null;
                        guestFeedback?: unknown;
                    };
                    publicGuestFeedback = publicPayload.guestFeedback;
                    if (!ac.signal.aborted) {
                        const nativeExternal = Array.isArray(nativePayload?.externalReviews) ? nativePayload.externalReviews : [];
                        const publicExternal = Array.isArray(publicPayload.externalReviews) ? publicPayload.externalReviews : [];
                        setExternalReviewsFromApi(nativeExternal.length > 0 ? nativeExternal : publicExternal);
                        const starCounts = Array.isArray(publicPayload.ratingStarCounts)
                            ? publicPayload.ratingStarCounts
                            : Array.isArray(publicPayload.RatingStarCounts)
                                ? publicPayload.RatingStarCounts
                                : null;
                        setPublicRatingStarCounts(starCounts);
                        setPublicGuestFacts(readIncludedGuestFields(publicPayload as Record<string, unknown>));
                        const publicPhotos = normalizePublicListingPhotos(
                            (publicPayload as Record<string, unknown>).photos ??
                                (publicPayload as Record<string, unknown>).Photos,
                        );
                        if (publicPhotos.length > 0) {
                            setData((prev) => {
                                if (!prev) return prev;
                                if (
                                    !prev.photos ||
                                    prev.photos.length === 0 ||
                                    (publicPhotos.some((p) => Boolean(p.roomTag)) && !prev.photos.some((p) => Boolean(p.roomTag)))
                                ) {
                                    return { ...prev, photos: publicPhotos };
                                }
                                return prev;
                            });
                        }
                    }
                } else if (!ac.signal.aborted) {
                    const nativeExternal = Array.isArray(nativePayload?.externalReviews) ? nativePayload.externalReviews : [];
                    setExternalReviewsFromApi(nativeExternal);
                    setPublicRatingStarCounts(null);
                    setPublicGuestFacts(null);
                }

                if (!ac.signal.aborted) {
                    setGuestFeedbackFromApi(normalizeGuestFeedback(nativePayload?.guestFeedback, publicGuestFeedback));
                }

                if (nativePayload && !ac.signal.aborted) {
                    setListingReviewsFromApi({
                        loading: false,
                        averageRating: nativePayload.averageRating ?? 0,
                        totalCount: nativePayload.totalCount ?? 0,
                        reviews: Array.isArray(nativePayload.reviews) ? nativePayload.reviews : [],
                    });
                } else if (!ac.signal.aborted) {
                    setListingReviewsFromApi(null);
                }
            } catch {
                if (!ac.signal.aborted) {
                    setListingReviewsFromApi(null);
                    setExternalReviewsFromApi([]);
                    setPublicRatingStarCounts(null);
                    setPublicGuestFacts(null);
                    setGuestFeedbackFromApi([]);
                }
            }
        })();
        return () => ac.abort();
    }, [resolvedListingId, activeLocale, tenantSlugFromUrl]);

    // TASK-102112: reset the guest review filter/sort when the listing changes so a stale
    // pill cannot blank a newly-loaded review set.
    useEffect(() => {
        setReviewStarFilter(null);
        setReviewSort('recent');
        setOnlyReviewsWithPhotos(false);
    }, [resolvedListingId]);

    // MKT-134 / MKT-135: Hydrate Wave 20 neighborhood summary, included perks, and host reply speed on marketplace detail pages
    useEffect(() => {
        const lid = Number(resolvedListingId ?? data?.listingId ?? NaN);
        if (!Number.isFinite(lid) || lid <= 0) {
            setWave20Neighborhood(null);
            setWave20IncludedPerks((prev) => (prev.length === 0 ? prev : []));
            setWave20ReplySpeedBadge(null);
            return;
        }
        const ac = new AbortController();
        let cancelled = false;
        const extra = (data ?? {}) as Record<string, unknown>;

        if (isMarketplaceSurface) {
            void fetchListingNeighborhoodSummaryApi(lid, tenantSlugFromUrl, ac.signal).then((summary) => {
                if (!cancelled) setWave20Neighborhood(summary);
            });
        } else {
            setWave20Neighborhood(null);
        }

        const mealPlanCode =
            typeof extra.mealPlanCode === 'string' && extra.mealPlanCode.trim()
                ? extra.mealPlanCode.trim()
                : null;
        const packageInclusions = Array.isArray(extra.packageInclusions)
            ? (extra.packageInclusions as string[])
            : null;
        if (mealPlanCode || (packageInclusions && packageInclusions.length > 0)) {
            void deriveIncludedPerksApi(mealPlanCode, packageInclusions, ac.signal).then((perks) => {
                if (!cancelled) setWave20IncludedPerks(perks);
            });
        } else {
            setWave20IncludedPerks((prev) => (prev.length === 0 ? prev : []));
        }

        const replySamples = Array.isArray(extra.replyMinutesSamples)
            ? (extra.replyMinutesSamples as number[])
            : null;
        if (replySamples && replySamples.length >= 5) {
            void computeHostResponsivenessApi(
                {
                    hostTenantId: Number(extra.tenantId ?? lid) || lid,
                    replyMinutesSamples: replySamples,
                    confirmedBookings: Number(extra.confirmedBookingsCount ?? 0) || 0,
                    totalBookingRequests: Number(extra.totalBookingRequestsCount ?? 0) || 0,
                },
                ac.signal,
            ).then((resp) => {
                if (!cancelled) {
                    setWave20ReplySpeedBadge(resp?.hasSufficientSample ? (resp.replySpeedBadge ?? null) : null);
                }
            });
        } else {
            setWave20ReplySpeedBadge(null);
        }

        return () => {
            cancelled = true;
            ac.abort();
        };
    }, [resolvedListingId, data, isMarketplaceSurface, tenantSlugFromUrl]);

    // MKT-130 / MKT-135: Filter verified traveler review photos (>= 4★ & non-hidden) via Wave 20 endpoint
    useEffect(() => {
        const nativeReviews = listingReviewsFromApi?.reviews ?? [];
        const candidates = nativeReviews.flatMap((r, idx) =>
            (Array.isArray(r.photoUrls) ? r.photoUrls : []).map((photoUrl) => ({
                reviewId: Number(r.id ?? idx + 1) || idx + 1,
                rating: Number(r.rating ?? 0),
                isHidden: false,
                guestName: r.guestName ?? '',
                photoUrl,
                isPhotoHidden: false,
                reviewExcerpt: stripReviewScraperBoilerplate(r.body) || stripReviewScraperBoilerplate(r.title) || null,
            })),
        );
        if (candidates.length === 0) {
            setWave20VerifiedReviewPhotos((prev) => (prev.length === 0 ? prev : []));
            return;
        }
        const ac = new AbortController();
        let cancelled = false;
        void filterVerifiedReviewPhotosApi(candidates, ac.signal).then((photos) => {
            if (!cancelled) setWave20VerifiedReviewPhotos(photos);
        });
        return () => {
            cancelled = true;
            ac.abort();
        };
    }, [listingReviewsFromApi]);

    useEffect(() => {
        setNotFound(false);
        setLoadFailed(false); // TASK-7195: clear the failure state on every re-resolve, like notFound.
        // GUEST-151: Only clear `data` when navigating to a DIFFERENT listing. Calling setData(null)
        // when `apiProperties` updates for the SAME listing unmounted UnitBookingWidget mid-hydration
        // (aborting in-flight rate-plans/pricing requests) and wiped hydrated photos & checkout times.
        setData((prev) => {
            if (!prev) return null;
            const prevLid = Number(prev.listingId ?? prev.id ?? NaN);
            return Number.isFinite(listingId) && listingId > 0 && prevLid === listingId ? prev : null;
        });

        if (listingIdParam && !Number.isNaN(listingId) && listingId <= 0) {
            setNotFound(true);
            return;
        }

        const normalizeSlug = (value?: string | number | null) =>
            String(value ?? '')
                .trim()
                .toLowerCase()
                .replace(/\s+/g, '-');

        const stripHyphens = (value: string) => value.replace(/-/g, '');

        const normalizedUnitSlug = normalizeSlug(listingIdParam);
        const normalizedPropertySlug = normalizeSlug(propertySlug);
        const normalizedPropertySlugStripped = stripHyphens(normalizedPropertySlug);

        // TASK-7430: URL property slug must match the listing's canonical property slug (404 otherwise).
        // TASK-7448 (P0 fix): match against the PROPERTY name (`propertyName`) as well as the unit
        // name (`property_name`). The original guard only used `property_name`, which on a
        // TenantPropertyRecord holds the UNIT name — so it rejected the very URLs the link builders
        // generate and 404'd every listing page on every tenant. See utils/propertySlugMatch.ts.
        const urlPropertySlugMatches = (item: {
            propertyName?: string | null;
            property_name?: string;
            id?: string | number;
        }) => propertySlugMatchesListing(normalizedPropertySlug, item);

        // 1) Match by listingId (PK from DB/API) — IDs 1–7 etc.
        const foundByListingId = listingIdParam && Number.isFinite(listingId) && listingId > 0
            ? apiProperties.find((item) => Number(item.listingId) === listingId)
            : null;

        if (import.meta.env.DEV && listingIdParam) {
             
            console.debug('[PropertyDetails] route params:', { propertySlug, unitSlug: listingIdParam, listingId }, 'foundByListingId:', !!foundByListingId);
        }

        if (foundByListingId) {
            if (urlPropertySlugMatches(foundByListingId)) {
                setDataPreservingGallery(coerceProperty({
                    ...foundByListingId,
                    property_neighborhoods: Array.isArray(foundByListingId.property_neighborhoods)
                        ? foundByListingId.property_neighborhoods
                        : [],
                    property_img: foundByListingId.property_img || [],
                    maxGuests:
                        resolveStaticMaxGuests(foundByListingId as unknown as Record<string, unknown>) ??
                        foundByListingId.maxGuests,
                }));
                return;
            }
            // TASK-7448 / whitelabel E2E: bundled catalog listingId 1–7 can collide with real
            // tenant listing PKs (e.g. e2e-wa-only fixture id=1). Slug mismatch must NOT 404
            // here — fall through to GET /listings/{id} which is tenant-scoped.
        }

        // 2) Match by unit slug / property name (legacy URLs)
        const foundByUnitSlug = apiProperties.find((item) => {
            const idSlug = normalizeSlug(item.id);
            const nameSlug = normalizeSlug(item.property_name);
            const unitMatches = normalizedUnitSlug && (idSlug === normalizedUnitSlug || nameSlug === normalizedUnitSlug);
            const propertySlugMatches =
                !normalizedPropertySlug ||
                nameSlug === normalizedPropertySlug ||
                nameSlug.includes(normalizedPropertySlug) ||
                stripHyphens(nameSlug) === normalizedPropertySlugStripped ||
                stripHyphens(nameSlug).includes(normalizedPropertySlugStripped) ||
                urlPropertySlugMatches(item);

            return unitMatches && propertySlugMatches;
        });

        if (foundByUnitSlug) {
            setDataPreservingGallery(coerceProperty({
                ...foundByUnitSlug,
                property_neighborhoods: Array.isArray(foundByUnitSlug.property_neighborhoods)
                    ? foundByUnitSlug.property_neighborhoods
                    : [],
                property_img: foundByUnitSlug.property_img || [],
                maxGuests:
                    resolveStaticMaxGuests(foundByUnitSlug as unknown as Record<string, unknown>) ??
                    foundByUnitSlug.maxGuests,
            }));
            return;
        }

        // If not found by slug, try to find by ID (e.g. unitSlug "7" matches item.id 501)
        const propertyId = normalizedUnitSlug || undefined;
        if (propertyId) {
            const foundById = apiProperties.find((item) => String(item.id) === String(propertyId));
            if (foundById && urlPropertySlugMatches(foundById)) {
                setDataPreservingGallery(coerceProperty({
                    ...foundById,
                    property_neighborhoods: Array.isArray(foundById.property_neighborhoods)
                        ? foundById.property_neighborhoods
                        : [],
                    property_img: foundById.property_img || [],
                    maxGuests:
                        resolveStaticMaxGuests(foundById as unknown as Record<string, unknown>) ?? foundById.maxGuests,
                }));
                return;
            }
            // Slug mismatch (or id collision with bundled catalog) — fall through to API resolve.
        }
        // If still not found, try to get from location state
        if (location.state?.property) {
            const prop = location.state.property;
            const navGallery = (location.state as { galleryImages?: string[] }).galleryImages;
            const images = filterGuestImageUrls(
                navGallery && navGallery.length > 0 ? navGallery : (prop.property_img || []),
            );
            setDataPreservingGallery({
                ...prop,
                property_neighborhoods: Array.isArray(prop.property_neighborhoods)
                    ? prop.property_neighborhoods
                    : [],
                property_img: images,
                maxGuests:
                    resolveStaticMaxGuests(prop as unknown as Record<string, unknown>) ??
                    (prop as Property).maxGuests,
            });
            return;
        }

        // API fallback: fetch from API when not in static data (handles DB numeric IDs not in propertyData).
        // TASK-1220: legacy slug-style unit params like "invalid-slug-xyz-404" can trigger a
        // failing resolver path and blank error state; only numeric listing ids should call API.
        if (listingIdParam && Number.isFinite(listingId) && listingId > 0) {
            if (import.meta.env.DEV) {
                 
                console.debug('[PropertyDetails] API fallback for listingIdParam:', listingIdParam);
            }
            const controller = new AbortController();
            let cancelled = false;
            const resolveTimeout = setTimeout(() => {
                if (!cancelled) {
                    cancelled = true;
                    controller.abort();
                    setLoadFailed(true);
                }
            }, 15_000);
            resolveListing(String(listingIdParam), controller.signal, tenantSlugFromUrl)
                .then(async (apiListing: ListingDetail | null) => {
                    clearTimeout(resolveTimeout);
                    if (cancelled || !apiListing) {
                        if (import.meta.env.DEV && !cancelled) {
                             
                            console.debug('[PropertyDetails] API returned no listing for:', listingIdParam);
                        }
                        if (!cancelled) setNotFound(true);
                        return;
                    }
                    // TASK-7430: reject when the URL property slug does not match this listing.
                    // TASK-7448: keep property vs unit names distinct — never stuff unit name into
                    // propertyName (that made slug guards accept the wrong candidate).
                    const apiPropertyName =
                        typeof (apiListing as Record<string, unknown>).propertyName === 'string'
                            ? ((apiListing as Record<string, unknown>).propertyName as string)
                            : null;
                    if (
                        normalizedPropertySlug &&
                        !urlPropertySlugMatches({
                            propertyName: apiPropertyName,
                            property_name:
                                typeof apiListing.name === 'string' ? apiListing.name : undefined,
                            id: apiListing.id,
                        })
                    ) {
                        if (!cancelled) setNotFound(true);
                        return;
                    }
                    const coverUrl = sanitizeGuestImageUrl(
                        (apiListing as Record<string, unknown>).coverPhotoUrl as string | undefined,
                    );
                    const photoUrlsRaw = (apiListing as Record<string, unknown>).photoUrls;
                    const photoUrlsList = filterGuestImageUrls(
                        Array.isArray(photoUrlsRaw)
                            ? [...new Set((photoUrlsRaw as string[]).filter(Boolean))]
                            : [],
                    );
                    const pub = apiListing as unknown as Partial<PublicListing>;
                    // TASK-2739-v1: capture publishStatus on the API-fallback render path too.
                    {
                        const psFallback = (apiListing as Record<string, unknown>).publishStatus;
                        if (typeof psFallback === 'string') setPublishStatus(psFallback);
                    }
                    const listingNumericId = Number(apiListing.id) || listingId;
                    const detailTenant = _getTenantCtx();
                    const detailOverrides = getTenantOverrides(detailTenant?.slug);
                    const overrideListingAddress = getTenantListingAddress(detailOverrides, listingNumericId);
                    const resolvedListingAddress = resolveEffectiveListingAddress(
                        apiListing as Record<string, unknown>,
                        overrideListingAddress,
                    );
                    const mapped: Property = {
                        id: listingNumericId,
                        listingId: listingNumericId,
                        property_name: (apiListing.name as string) ?? `Listing ${apiListing.id}`,
                        property_img: photoUrlsList.length > 0 ? photoUrlsList : (coverUrl ? [coverUrl] : []),
                        photos: normalizePublicListingPhotos(
                            (apiListing as Record<string, unknown>).photos ??
                                (apiListing as Record<string, unknown>).Photos,
                        ),
                        property_location: resolvedListingAddress ?? ((apiListing as Record<string, unknown>).property_location as string ?? t('propertyDetails.locationNotSpecified')),
                        property_neighborhoods: Array.isArray((apiListing as Record<string, unknown>).property_neighborhoods) ? (apiListing as Record<string, unknown>).property_neighborhoods as string[] : [],
                        property_amenities: Array.isArray((apiListing as Record<string, unknown>).property_amenities) ? (apiListing as Record<string, unknown>).property_amenities as PropertyAmenity[] : [],
                        property_description: (apiListing as Record<string, unknown>).property_description as string ?? '',
                        property_nearplaces: Array.isArray((apiListing as Record<string, unknown>).property_nearplaces) ? (apiListing as Record<string, unknown>).property_nearplaces as string[] : [],
                        property_mapSrc: (apiListing as Record<string, unknown>).property_mapSrc as string ?? '',
                        property_policy_details: Array.isArray((apiListing as Record<string, unknown>).property_policy_details) ? (apiListing as Record<string, unknown>).property_policy_details as PropertyDetail[] : [],
                        // TASK-5196: public listing DTO uses baseNightlyRate / propertyRating / reviewCount
                        property_rating: Number(apiListing.propertyRating ?? (apiListing as Record<string, unknown>).property_rating) || 0,
                        property_reviews: Number(apiListing.reviewCount ?? (apiListing as Record<string, unknown>).property_reviews) || 0,
                        property_price: Number(apiListing.baseNightlyRate ?? (apiListing as Record<string, unknown>).property_price) || 0,
                        timezoneId: (apiListing as Record<string, unknown>).timezoneId as string | undefined,
                        maxGuests: parseMaxGuestsFromPayload(apiListing as Record<string, unknown>),
                        maxAdults: (() => {
                            const raw = (apiListing as Record<string, unknown>).maxAdults ?? (apiListing as Record<string, unknown>).MaxAdults ?? pub.maxAdults;
                            if (raw == null || raw === '') return null;
                            const n = Number(raw);
                            return Number.isFinite(n) && n >= 1 ? Math.floor(n) : null;
                        })(),
                        maxChildren: (() => {
                            const raw = (apiListing as Record<string, unknown>).maxChildren ?? (apiListing as Record<string, unknown>).MaxChildren ?? pub.maxChildren;
                            if (raw == null || raw === '') return null;
                            const n = Number(raw);
                            return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
                        })(),
                        infantsCountTowardGuestLimit: Boolean(
                            (apiListing as Record<string, unknown>).infantsCountTowardGuestLimit
                            ?? (apiListing as Record<string, unknown>).InfantsCountTowardGuestLimit
                            ?? pub.infantsCountTowardGuestLimit,
                        ),
                        cotAvailable: Boolean((apiListing as Record<string, unknown>).cotAvailable ?? (apiListing as Record<string, unknown>).CotAvailable ?? pub.cotAvailable),
                        cotTotalOwned: (() => {
                            const raw = (apiListing as Record<string, unknown>).cotTotalOwned ?? (apiListing as Record<string, unknown>).CotTotalOwned ?? pub.cotTotalOwned;
                            if (raw == null || raw === '') return 0;
                            const n = Number(raw);
                            return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
                        })(),
                        cotOptionalFeeInr: (() => {
                            const raw = (apiListing as Record<string, unknown>).cotOptionalFeeInr ?? (apiListing as Record<string, unknown>).CotOptionalFeeInr ?? pub.cotOptionalFeeInr;
                            if (raw == null || raw === '') return null;
                            const n = Number(raw);
                            return Number.isFinite(n) && n >= 0 ? n : null;
                        })(),
                        checkInTime: pub.checkInTime?.trim() || (typeof (apiListing as Record<string, unknown>).checkInTime === 'string' ? ((apiListing as Record<string, unknown>).checkInTime as string).trim() : undefined) || (typeof (apiListing as Record<string, unknown>).CheckInTime === 'string' ? ((apiListing as Record<string, unknown>).CheckInTime as string).trim() : undefined) || undefined,
                        checkOutTime: pub.checkOutTime?.trim() || (typeof (apiListing as Record<string, unknown>).checkOutTime === 'string' ? ((apiListing as Record<string, unknown>).checkOutTime as string).trim() : undefined) || (typeof (apiListing as Record<string, unknown>).CheckOutTime === 'string' ? ((apiListing as Record<string, unknown>).CheckOutTime as string).trim() : undefined) || undefined,
                        unitPolicy: (() => {
                          const raw = (apiListing as Record<string, unknown>).unitPolicy;
                          if (!raw || typeof raw !== "object") return undefined;
                          const o = raw as Record<string, unknown>;
                          const cin = o.checkInTime ?? o.CheckInTime;
                          const cout = o.checkOutTime ?? o.CheckOutTime;
                          return {
                            checkInTime: typeof cin === "string" ? cin : null,
                            checkOutTime: typeof cout === "string" ? cout : null,
                          };
                        })(),
                        hostPhone: (() => {
                            const raw = (apiListing as Record<string, unknown>).hostPhone ?? (apiListing as Record<string, unknown>).contactPhone;
                            return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
                        })(),
                        hostName: (() => {
                            const raw = (apiListing as Record<string, unknown>).hostName ?? (apiListing as Record<string, unknown>).HostName;
                            return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
                        })(),
                        hostAbout: (() => {
                            const raw = (apiListing as Record<string, unknown>).hostAbout ?? (apiListing as Record<string, unknown>).HostAbout;
                            return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
                        })(),
                        amenityCodes: (() => {
                            const raw = (apiListing as Record<string, unknown>).amenityCodes;
                            if (Array.isArray(raw)) return raw.filter((c): c is string => typeof c === 'string');
                            if (typeof raw === 'string') {
                                try { const p = JSON.parse(raw); return Array.isArray(p) ? p : undefined; } catch { return undefined; }
                            }
                            return undefined;
                        })(),
                        propertyAddress: resolvedListingAddress,
                        virtualTourUrl: (() => {
                            const raw = (apiListing as Record<string, unknown>).virtualTourUrl;
                            return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
                        })(),
                        cancellationTier: (() => {
                            const raw = (apiListing as Record<string, unknown>).cancellationTier ?? pub.cancellationTier;
                            return (raw === 'Flexible' || raw === 'Moderate' || raw === 'Strict') ? raw : null;
                        })(), // TASK-1385
                        cancellationWindowHours: (() => {
                            const raw =
                                (apiListing as Record<string, unknown>).cancellationWindowHours ??
                                pub.cancellationWindowHours;
                            return typeof raw === 'number' && raw > 0 ? raw : null;
                        })(), // TASK-4356 / TASK-5205
                        ...readHostRulesFields(apiListing as Record<string, unknown>), // GUEST-069
                        ...readIncludedGuestFields(apiListing as Record<string, unknown>), // GUEST-060
                        graceHours: (() => {
                            const raw = (apiListing as Record<string, unknown>).graceHours ?? pub.graceHours;
                            return typeof raw === 'number' && raw > 0 ? raw : null;
                        })(), // TASK-4405
                        minStay: (() => {
                            const raw = (apiListing as Record<string, unknown>).minStay ?? pub.minStay;
                            const n = raw == null || raw === '' ? NaN : Number(raw);
                            return Number.isFinite(n) && n > 0 ? n : null;
                        })(), // TASK-5205
                        latitude: (() => {
                            const raw =
                                (apiListing as Record<string, unknown>).latitude ??
                                (apiListing as Record<string, unknown>).Latitude;
                            const n = raw == null || raw === '' ? NaN : Number(raw);
                            return Number.isFinite(n) ? n : null;
                        })(),
                        longitude: (() => {
                            const raw =
                                (apiListing as Record<string, unknown>).longitude ??
                                (apiListing as Record<string, unknown>).Longitude;
                            const n = raw == null || raw === '' ? NaN : Number(raw);
                            return Number.isFinite(n) ? n : null;
                        })(),
                        city: (() => {
                            const raw = (apiListing as Record<string, unknown>).city ?? (apiListing as Record<string, unknown>).City;
                            return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
                        })(),
                        state: (() => {
                            const raw = (apiListing as Record<string, unknown>).state ?? (apiListing as Record<string, unknown>).State;
                            return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
                        })(),
                        country: (() => {
                            const raw = (apiListing as Record<string, unknown>).country ?? (apiListing as Record<string, unknown>).Country;
                            return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
                        })(),
                        // HSL-011: dorm facts, API payload only.
                        ...(() => {
                            const dorm = readDormListingFields(apiListing as Record<string, unknown>);
                            return {
                                accommodationType: dorm.accommodationType,
                                dormGenderPolicy: dorm.dormGenderPolicy,
                                dormBedCount: dorm.bedCount,
                                ...(typeof ((apiListing as Record<string, unknown>).allowGuestBunkSelection ?? (apiListing as Record<string, unknown>).AllowGuestBunkSelection) === 'boolean'
                                    ? { allowGuestBunkSelection: Boolean((apiListing as Record<string, unknown>).allowGuestBunkSelection ?? (apiListing as Record<string, unknown>).AllowGuestBunkSelection) }
                                    : {}),
                                lowerBunkSurchargePerNight: (() => {
                                    const raw = (apiListing as Record<string, unknown>).lowerBunkSurchargePerNight ?? (apiListing as Record<string, unknown>).LowerBunkSurchargePerNight;
                                    if (raw == null || raw === '') return null;
                                    const n = Number(raw);
                                    return Number.isFinite(n) && n >= 0 ? n : null;
                                })(),
                            };
                        })(),
                        // CLU-011: cluster role/id, API payload only.
                        ...readClusterListingFields(apiListing as Record<string, unknown>),
                        // HENG-012: preserve Guest-Ready Host badge on cold direct-fetch hydration.
                        isGuestReadyHost: (apiListing as Record<string, unknown>).isGuestReadyHost === true,
                        engagementBadge: (() => {
                            const raw = (apiListing as Record<string, unknown>).engagementBadge;
                            return raw && typeof raw === 'object' ? (raw as HostReadinessBadgeDto) : null;
                        })(),
                    };
                    const images = filterGuestImageUrls(
                        photoUrlsList.length > 0 ? photoUrlsList : (coverUrl ? [coverUrl] : []),
                    );
                    if (cancelled) return;
                    setDataPreservingGallery({ ...mapped, property_img: images });
                })
                .catch(() => {
                    clearTimeout(resolveTimeout);
                    // TASK-7195: the fetch failed — we do NOT know the listing is absent.
                    if (!cancelled) setLoadFailed(true);
                });
            return () => {
                cancelled = true;
                clearTimeout(resolveTimeout);
                controller.abort();
            };
        }

        setNotFound(true);
    }, [propertySlug, listingIdParam, listingId, apiProperties, location.state, tenantSlugFromUrl]);
useEffect(() => {
  if (!data?.id) return;

  setProperty(data.id, data.property_name); // ✅ use property_name

  const lid = Number(resolvedListingId ?? data?.listingId ?? listingId);
  if (Number.isFinite(lid) && lid > 0) {
      setFav(isFavorite(lid));
      const basePath = buildHomeUnitPath(propertySlug ?? String(data.id), lid);
      const pathParams = new URLSearchParams();
      if (tenantSlugFromUrl) pathParams.set("tenant", tenantSlugFromUrl);
      if (isBrandAtlastaysParam) pathParams.set("brand", "atlastays");
      const path = appendQuerySuffix(basePath, pathParams.toString());
      addRecentlyViewed({
          listingId: lid,
          path,
          name: getListingDisplayName(lid, data.property_name),
          // TASK-4289: store the first *guest-displayable* image (same filter the gallery uses),
          // not the raw property_img[0] — a blocked/non-canonical blob URL would persist and render
          // blank in the Recently-viewed strip on /search.
          coverPhotoUrl: filterGuestImageUrls(data.property_img ?? [])[0],
          location: data.property_location,
          pricePerNight:
              typeof data.property_price === "number" && data.property_price > 0
                  ? data.property_price
                  : undefined,
      });
      updateBooking({ listingDetailPath: path });
  }

}, [data?.id, data?.property_name, data?.listingId, data?.property_img, data?.property_location, data?.property_price, isBrandAtlastaysParam, listingId, propertySlug, resolvedListingId, setProperty, tenantSlugFromUrl, updateBooking]);

    // Similar listings: GET /listings/{id}/similar (the host's own homes). GUEST-202: a link a host shared shows
    // only that host's homes (founder ruling 1 Dec 2026). A guest browsing inside atlastays.com also sees homes
    // from other hosts in the same city (MKT-113).
    useEffect(() => {
        const lid = Number(resolvedListingId ?? data?.listingId ?? listingId);
        if (!Number.isFinite(lid) || lid <= 0) return;
        const ac = new AbortController();
        setSimilarFromApi({ loading: true, items: [] });
        const request: Promise<unknown[]> = isMarketplaceSurface && (!tenantSlugFromUrl || isBrowsingAtlastays())
            ? fetchMarketplaceSimilarByCity(lid, typeof data?.city === 'string' ? data.city : '', ac.signal)
            : fetchSimilarListings(lid, 6, ac.signal);
        request
            .then((j) => {
                if (ac.signal.aborted) return;
                setSimilarFromApi({ loading: false, items: Array.isArray(j) ? j : [] });
            })
            .catch(() => {
                if (!ac.signal.aborted) setSimilarFromApi(null);
            });
        return () => ac.abort();
    }, [resolvedListingId, data?.listingId, data?.city, listingId, isMarketplaceSurface, tenantSlugFromUrl]);

    // TASK-2118: prefetch removed. UnitBookingWidget + AvailabilityCalendar each fetch
    // /availability-calendar on mount; an additional prefetch here pushed the listing
    // detail page to 3 GETs against the same endpoint and broke the duplicate-fetch
    // guard. The "warm" benefit was marginal because both components do their own
    // fetch immediately on render — there is no shared cache to populate.


    useEffect(() => {
        if (!data) return;
    }, [data]);

    useEffect(() => {
        if (!data) return;

        const lid = Number(resolvedListingId ?? data.listingId ?? data.id ?? listingId);
        if (Number.isFinite(lid) && lid > 0) {
            track('view_listing', lid, { tenantSlug: mapTenantSlug ?? null });
        }

        const effectivePrice = nightlyPrice?.finalNightlyPrice ?? data.property_price;
        trackEvent(
            'listing_view',
            {
                surface: 'property_details',
                propertyName: data.property_name,
                price: effectivePrice,
            },
            { listingId: data.listingId ?? data.id, unitCode: data.id, route: propertySlug && (data.listingId ?? listingId) ? buildHomeUnitPath(propertySlug, Number(data.listingId ?? listingId)) : location.pathname },
        );
        const targetListingId = data.listingId ?? data.id;
        if (targetListingId != null) {
            trackMetaViewContent({
                listingId: targetListingId,
                value: Number(effectivePrice) || undefined,
                currency: 'INR',
            });
        }
    }, [data, location.pathname, nightlyPrice?.finalNightlyPrice, propertySlug, listingIdParam, listingId]);

    /** AMN-001: maps amenity code to a React icon for guest portal display */
    const renderIconForCode = (code: string) => {
        return renderIcon(code);
    };

    const renderIcon = (iconName: string) => {
        const name = iconName.toLowerCase();
        if (name.includes('bed')) return <FaBed />;
        if (name.includes('shower') || name.includes('dryer')) return <FaShower />;
        if (name.includes('pool')) return <FaSwimmingPool />;
        if (name.includes('car') || name.includes('parking')) return <FaCar />;
        if (name.includes('wifi')) return <FaWifi />;
        if (name.includes('ac')) return <TbAirConditioning />;
        if (name.includes('lift') || name.includes('elevator')) return <PiElevatorDuotone />;
        if (name.includes('security')) return <PiCoatHangerLight />;
        if (name.includes('tv')) return <FaTv />;
        if (name.includes('luggage')) return <RiLuggageCartLine />;
        if (name.includes('cleaning') || name.includes('housekeeping')) return <TfiBrushAlt />;
        if (name.includes('newspaper')) return <LiaNewspaper />;
        if (name.includes('breakfast') || name.includes('food')) return <MdOutlineEmojiFoodBeverage />;
        if (name.includes('card') || name.includes('payment')) return <FaCcMastercard />;
        if (name.includes('laundry')) return <MdOutlineLocalLaundryService />;
        if (name.includes('gym') || name.includes('fitness') || name.includes('dumbbell')) return <FaDumbbell />;
        return <MdOutlineDone />;
    };

    const formatAmenityName = (name: string) => resolvePropertyAmenityLabel(name, amenityMaster);

    const ppApiReviews = listingReviewsFromApi;
    const ppMergedReviews = useMemo(() => {
        const raw = ppApiReviews && !ppApiReviews.loading
            ? mergeListingAndExternalReviews(ppApiReviews.reviews, externalReviewsFromApi)
            : [];
        // TASK-10299093: Ensure empty-body reviews are suppressed
        return raw.filter((r) => r.body != null && r.body.trim() !== "");
    }, [ppApiReviews, externalReviewsFromApi]);
    const ppCombinedReviewCount = ppMergedReviews.length;
    const ppCombinedAverageRating = useMemo(() => {
        return ppCombinedReviewCount > 0
            ? ppMergedReviews.reduce((sum, r) => sum + (r.rating > 0 ? r.rating : 0), 0)
                / ppMergedReviews.filter((r) => r.rating > 0).length
            : 0;
    }, [ppMergedReviews, ppCombinedReviewCount]);
    const ppHasApiReviews = Boolean(
        ppApiReviews && !ppApiReviews.loading && ppCombinedReviewCount > 0,
    );

    /** TASK-1357 / REV-013: aggregateRating + Review JSON-LD (before conditional returns — Rules of Hooks). */
    const propertyJsonLd = useMemo(() => {
        if (!data) return undefined;
        const pageUrlForLd = typeof window !== 'undefined' ? window.location.href : '';
        const primaryImageForLd = filterGuestImageUrls(data.property_img ?? [])[0];
        const useApiRatings = Boolean(ppHasApiReviews && ppCombinedReviewCount > 0 && ppCombinedAverageRating > 0);
        // TASK-2554 / REV-013: only use API-sourced rating; never fall back to static catalog counts for JSON-LD
        const ratingValue = useApiRatings ? Number(ppCombinedAverageRating.toFixed(1)) : 0;
        const reviewCount = useApiRatings ? ppCombinedReviewCount : 0;
        const reviewNodes = ppMergedReviews
            .filter((r) => Number(r.rating) >= 1 && Number(r.rating) <= 5)
            .slice(0, 8)
            .map((r) => ({
                '@type': 'Review',
                author: { '@type': 'Person', name: (r.guestName || 'Guest').trim().slice(0, 80) || 'Guest' },
                reviewRating: { '@type': 'Rating', ratingValue: r.rating, bestRating: 5, worstRating: 1 },
                reviewBody: String(r.body || r.title || '').trim().slice(0, 800),
                datePublished: r.createdAt,
            }))
            .filter((node) => node.reviewBody.length > 0);

        const displayNightly = directBookingNightly > 0 ? directBookingNightly : (nightlyPrice?.finalNightlyPrice ?? 0);
        const tenantInfo = isNonAtlasMarketplaceListing ? (listingTenantCtx ?? null) : _getTenantCtx();
        const resolvedRegion =
            data.state?.trim() ||
            (data as any).addressRegion?.trim() ||
            tenantInfo?.legalContactPack?.state?.trim() ||
            (tenantInfo?.legalContactPack as any)?.address?.state?.trim() ||
            (tenantInfo as any)?.address?.state?.trim() ||
            undefined;
        const resolvedLocality = data.city?.trim() || (data as any).addressLocality?.trim() || undefined;
        const resolvedCountry = data.country?.trim() || 'IN';

        return [
            {
                '@context': 'https://schema.org',
                '@type': 'LodgingBusiness',
                name: getListingDisplayName(data.id, data.property_name),
                description: repairMojibake(hostDescription.text || data.property_description?.trim())?.slice(0, 300) || undefined,
                image: primaryImageForLd,
                url: pageUrlForLd,
                address: {
                    '@type': 'PostalAddress',
                    streetAddress: data.property_location || undefined,
                    ...(resolvedLocality ? { addressLocality: resolvedLocality } : {}),
                    ...(resolvedRegion ? { addressRegion: resolvedRegion } : {}),
                    addressCountry: resolvedCountry,
                },
                aggregateRating:
                    ratingValue > 0 && reviewCount > 0
                        ? {
                              '@type': 'AggregateRating',
                              ratingValue,
                              reviewCount,
                          }
                        : undefined,
                review: reviewNodes.length > 0 ? reviewNodes : undefined,
                ...(displayNightly > 0
                    ? {
                          priceRange: `INR ${displayNightly}/night`,
                          makesOffer: {
                              '@type': 'Offer',
                              priceCurrency: 'INR',
                              price: displayNightly,
                              availability: 'https://schema.org/InStock',
                          },
                      }
                    : {}),
            },
            ...(Array.isArray(data.property_policy_details) && data.property_policy_details.length > 0
                ? [
                      {
                          '@context': 'https://schema.org',
                          '@type': 'FAQPage',
                          mainEntity: data.property_policy_details
                              .filter((p: any) => p?.type && p?.value)
                              .slice(0, 6)
                              .map((p: any) => ({
                                  '@type': 'Question',
                                  name: String(p.type),
                                  acceptedAnswer: { '@type': 'Answer', text: String(p.value) },
                              })),
                      },
                  ]
                : []),
            ...(reviewCount === 0
                ? [
                      {
                          '@context': 'https://schema.org',
                          '@type': 'Place',
                          name: getListingDisplayName(data.id, data.property_name),
                          description: repairMojibake(hostDescription.text || data.property_description?.trim())?.slice(0, 300) || undefined,
                          url: pageUrlForLd,
                      },
                  ]
                : []),
        ];
    }, [
        data,
        ppHasApiReviews,
        ppCombinedReviewCount,
        ppCombinedAverageRating,
        ppMergedReviews,
        directBookingNightly,
        nightlyPrice?.finalNightlyPrice,
        isNonAtlasMarketplaceListing,
        listingTenantCtx,
        hostDescription.text,
    ]);

    // TASK-10299419 (founder ruling 2026-11-06): on atlastays.com a listing whose host is hidden by billing (a cancelled
    // subscription past its period end, Closed, Blocked) answers 404 LISTING_UNAVAILABLE. Show "not taking bookings" with a
    // way back to search, never the bookable page (no Book or Pay control). The server refuses payment for that host anyway.
    const marketplaceListingUnavailable = useMarketplaceListingUnavailable(
        resolvedListingId ?? data?.listingId ?? null,
        isMarketplaceSurface,
    );
    if (marketplaceListingUnavailable) {
        return (
            <>
                <SEO
                    title={t('propertyDetails.notTakingBookingsSeo', { brand: getTenantBrandName() })}
                    description={`${t('propertyDetails.notTakingBookingsTitle')}. ${t('propertyDetails.browseOtherHomes', { brand: getTenantBrandName() })}`}
                    robots="noindex, nofollow"
                />
                <StateMessage
                    data-testid="listing-unavailable-marketplace"
                    icon="🏠"
                    title={t('propertyDetails.notTakingBookingsTitle')}
                    message={t('propertyDetails.browseOtherHomes', { brand: getTenantBrandName() })}
                    primaryAction={{ label: t('propertyDetails.browseAvailableHomes'), to: "/" }}
                />
                <div className="pp-privacy-slot mx-auto max-w-3xl px-4 pb-6" data-testid="listing-inline-cookie-consent">
                  <CookieConsentBanner inline />
                </div>
            </>
        );
    }

    if (!data) {
        // TASK-7195 four-state rule: check the FAILURE state before the absent state. A load that
        // errored tells us nothing about whether this home exists, so saying "not found" (and
        // telling the guest to check their link) is an authoritative claim we have not earned.
        if (loadFailed) {
            return (
                <>
                    <StateMessage
                        data-testid="listing-load-failed-homepage"
                        icon="⚠️"
                        title={t('propertyDetails.couldNotLoadHomeTitle')}
                        message={t('propertyDetails.couldNotLoadHomeMsg')}
                        primaryAction={{ label: t('payLink.tryAgain'), onClick: () => window.location.reload() }}
                        secondaryActions={[{ label: t('propertyDetails.browseAvailableHomes'), to: "/" }]}
                    />
                    <div className="pp-privacy-slot mx-auto max-w-3xl px-4 pb-6" data-testid="listing-inline-cookie-consent">
                      <CookieConsentBanner inline />
                    </div>
                </>
            );
        }
        if (notFound) {
            // MKT-010: a "Home not found" page must noindex so search engines do not index a
            // soft-404 as if it were a real listing page. If a future sitemap/canonical change
            // re-introduces a /homes/<x>/<y> URL that doesn't resolve, the noindex tag keeps
            // it out of the index until the mismatch is fixed. seo-only side effect; SEO returns null.
            return (
                <>
                    <SEO
                        title={t('propertyDetails.homeNotFoundSeo', { brand: getTenantBrandName() })}
                        description={t('propertyDetails.homeNotFoundMsg', { brand: getTenantBrandName() })}
                        robots="noindex, nofollow"
                    />
                    <StateMessage
                        data-testid="listing-not-found-homepage"
                        icon="🏠"
                        title={t('propertyDetails.homeNotFoundTitle')}
                        message={t('propertyDetails.homeNotFoundMsg', { brand: getTenantBrandName() })}
                        primaryAction={{ label: t('propertyDetails.browseAvailableHomes'), to: "/" }}
                        secondaryActions={[{
                          label: t('propertyDetails.goBackLower'),
                          onClick: () => {
                            if (typeof window !== 'undefined' && window.history.length > 1 && document.referrer) {
                              window.history.back();
                            } else {
                              window.location.href = "/";
                            }
                          },
                        }]}
                    />
                    <div className="pp-privacy-slot mx-auto max-w-3xl px-4 pb-6" data-testid="listing-inline-cookie-consent">
                      <CookieConsentBanner inline />
                    </div>
                </>
            );
        }
        return <PropertyDetailsSkeleton />;
    }

    const property = data;

    const resolvedCheckInTime =
      property.checkInTime?.trim() ||
      property.unitPolicy?.checkInTime?.trim() ||
      ((property as unknown as Record<string, unknown>).listing as Record<string, unknown> | undefined)?.checkInTime?.toString()?.trim() ||
      null;
    const resolvedCheckOutTime =
      data?.checkOutTime?.trim() ||
      data?.unitPolicy?.checkOutTime?.trim() ||
      ((data as unknown as Record<string, unknown>).listing as Record<string, unknown> | undefined)?.checkOutTime?.toString()?.trim() ||
      null;
    const cancellationPolicyText = (() => {
        const policies = data?.property_policy_details ?? [];
        const fromListingPolicy = policies.find((p) =>
            typeof p?.type === 'string' && p.type.toLowerCase().includes('cancellation'),
        )?.value;
        // TASK-7819: ONLY host-authored policy text may override the tier-derived copy.
        // `inlinePolicySnippets.cancellation` used to sit here, and because it is a non-empty
        // constant it made this value always truthy — which fed `fallbackText` into
        // getPpCancellationInfo, whose fallback branch returns BEFORE the tier branch. The
        // tier-derived copy was therefore unreachable, and every untiered listing rendered a
        // hardcoded "no refunds within 7 days" while the engine refunded 100%.
        // Empty here means "no host override" — let describeCancellationPolicy decide.
        return fromListingPolicy || '';
    })();

    // TASK-7539: tier-specific plain-language text now reads from the single source of truth
    // (describeCancellationPolicy). Both this surface and getPpCancellationInfo render the same
    // policy, so they cannot diverge (fixes TASK-7539 Defect 3).
    const buildCancellationTierLabel = (tier: string | null | undefined): string => {
        const policy = describeCancellationPolicy(tier);
        if (!tier) return '';
        // Capitalize tier name for the label
        const tierName = tier.charAt(0).toUpperCase() + tier.slice(1);
        // For Flexible (0% fee), afterWindowCopy is empty, so just the headline.
        // For others, append after-window copy.
        return policy.afterWindowCopy
            ? `${tierName} — ${policy.headline}; ${policy.afterWindowCopy}`
            : `${tierName} — ${policy.headline}.`;
    };
    const cancellationTierLabel: Record<string, string> = {
        Flexible: buildCancellationTierLabel('Flexible'),
        Moderate: buildCancellationTierLabel('Moderate'),
        Strict: buildCancellationTierLabel('Strict'),
    };
    const _resolvedCancellationText = data?.cancellationTier
        ? cancellationTierLabel[data.cancellationTier]
        : cancellationPolicyText;

    const pageUrl = typeof window !== 'undefined' ? window.location.href : '';

    // Marketplace tenant: construct full blob URL from relative paths (white-label uses full URLs from API).
    const buildAtlasMediaUrl = (imageUrl: string): string => {
      if (!imageUrl || !resolvedListingId) return imageUrl;
      const ctx = _getTenantCtx();
      const slug = (ctx?.slug ?? "").trim().toLowerCase();
      const useMarketplaceBlobLayout = slug === "atlas" || Boolean(ctx?.isMarketplaceRoot);
      if (!useMarketplaceBlobLayout) return imageUrl;

      // If already a fully-qualified absolute URL (any scheme/host — Azure blob OR a dev/static
      // server like http://127.0.0.1:5120/uploads/...), trust it. Rewriting absolute URLs to
      // Azure blob URLs broke local/dev where blobs don't exist (TASK-2118 console-error fix).
      if (/^https?:\/\//i.test(imageUrl)) return imageUrl;

      // Handle relative paths and filenames
      const cleanPath = imageUrl.replace(/^\/+/, '').trim();
      if (!cleanPath) return imageUrl;

      // Extract filename from path (e.g., "room201.jpg" from "photos/room201.jpg" or just "room201.jpg")
      const filename = cleanPath.split('/').pop() || cleanPath;
      return `https://atlashomestorage.blob.core.windows.net/atlas-media/atlas/${resolvedListingId}/${filename}`;
    };

    const rawGalleryUrls = filterGuestImageUrls(data?.property_img ?? []).map(buildAtlasMediaUrl);
    const galleryUrls = rawGalleryUrls.filter((url) => !failedPhotos[url]);
    const effectiveGalleryUrls = galleryUrls.length > 0 ? galleryUrls : rawGalleryUrls;
    const primaryImage = effectiveGalleryUrls[0];
    // TASK-8216 + GUEST-151: route gallery URLs through /img transform, falling back to raw URL if /img errors
    const getGalleryTransformedUrl = (url: string, width: number) =>
      bypassTransformPhotos[url] ? url : (toTransformedGuestImageUrl(url, width) ?? url);
    const getGallerySrcSet = (url: string) =>
      bypassTransformPhotos[url] ? undefined : buildGuestImageSrcSet(url, GUEST_IMAGE_SRCSET_WIDTHS);
    const mapSrcTrimmed = (data?.property_mapSrc ?? "").trim();

    // ---- hi-fi design derived values ----------------------------------------
    const ppTenantCtx = _getTenantCtx();
    const effectiveTenantCtx = isNonAtlasMarketplaceListing ? (listingTenantCtx ?? null) : ppTenantCtx;
    const ppTenantOverrides = getTenantOverrides(effectiveTenantCtx?.slug ?? ppTenantCtx?.slug ?? '');
    const ppHideAtlasBranding = shouldHideAtlasBranding(ppTenantCtx, ppTenantOverrides);
    const ppBrandName = getTenantBrandName();
    const ppHasRealHost = !!data.hostName?.trim();
    const ppHostAbout = data.hostAbout?.trim() ?? '';
    // MKT-011: On marketplace, show actual host brand name from tenantName / listing tenant context, never the raw slug
    const effectiveTenantBrand = listingTenantName || effectiveTenantCtx?.brandName || effectiveTenantCtx?.name || ppTenantCtx?.brandName || ppTenantCtx?.name;
    const ppHostDisplayName = ppHasRealHost
      ? data.hostName!.trim()
      : isMarketplaceDetail
        ? (effectiveTenantBrand ? t('propertyDetails.listedBy', { name: effectiveTenantBrand }) : t('propertyDetails.yourHost'))
        : (effectiveTenantBrand ? t('propertyDetails.listedBy', { name: effectiveTenantBrand }) : t('propertyDetails.listedBy', { name: ppBrandName }));
    const ppHostInitial = getHostAvatarInitial(ppHostDisplayName);
    // TASK-7428 / MKT-011 / TASK-10300106: `ppHasOnlinePayment` covers any online checkout (Razorpay + UPI_QR);
    // Razorpay/card/netbanking copy strictly gates on `hasRazorpayRail(effectiveTenantCtx)`.
    const ppHasOnlinePayment = !messageHost && hasOnlinePaymentRail(effectiveTenantCtx);
    const ppHasRazorpayPayment = !messageHost && hasRazorpayRail(effectiveTenantCtx);
    const ppHasDirectUpiQr = !messageHost && hasDirectUpiQrRail(effectiveTenantCtx);
    // GUEST-059: the selected rate plan's own cancellation wording wins over the listing-tier prose,
    // so this block, the trust row and the booking box never disagree about the same stay.
    // GUEST-062: a listing with no times of its own shows the standard times its tenant's FAQ states (null when the FAQ states none).
    const ppStandardStayTimes = getStandardStayTimes();
    const ppCancellationInfo = withRatePlanCancellation(
      getPpCancellationInfo(data.cancellationTier, t, {
        fallbackText: _resolvedCancellationText,
        hasOnlinePayment: ppHasOnlinePayment,
      }),
      stickyBookingSummary?.ratePlanCancellation,
      ppHasOnlinePayment,
    );
    const ppHasLocation =
        (typeof data.latitude === 'number' && Number.isFinite(data.latitude)) ||
        mapSrcTrimmed.length > 0 ||
        useMultiPin ||
        (mapLocation != null && typeof mapLocation.lat === 'number' && Number.isFinite(mapLocation.lat));
    // TASK-7192 / MKT-011: guest-facing phone precedence — on marketplace, the listing host's
    // whatsappBookingPhone / contactPhone wins over the host platform phone (Atlas).
    const listingHostDigits = (data.hostPhone?.replace(/\D/g, '') || '').trim();
    const listingTenantPhone = (
      effectiveTenantCtx?.whatsappBookingPhone ||
      effectiveTenantCtx?.legalContactPack?.contactPhone ||
      effectiveTenantCtx?.legalContactPack?.ownerPhone ||
      ''
    ).replace(/\D/g, '').trim();
    // GUEST-199: a "Message the host" listing links only to the listing owner's own WhatsApp.
    const ppHostPhone = messageHost
      ? (messageHost.whatsappDigits ?? '').replace(/\D/g, '')
      : isNonAtlasMarketplaceListing
      ? (listingTenantPhone || listingHostDigits)
      : (getGuestFacingPhone('business') || listingHostDigits);
    const ppHasHostPhone = ppHostPhone.length > 0;
    const ppWaDigits = ppHostPhone.length === 10 ? `91${ppHostPhone}` : ppHostPhone;
    const ppWaBookingUrl = ppHasHostPhone ? `https://wa.me/${ppWaDigits}?text=${encodeURIComponent(`Hi, I'm interested in booking ${data.property_name}`)}` : '';
    const ppWaAskUrl = ppHasHostPhone ? `https://wa.me/${ppWaDigits}?text=${encodeURIComponent(`Hi, I have a question about ${data.property_name}`)}` : '';
    // "About this home": the host's own description wins; the "Ask them" empty state only shows
    // once GET /listings/{id} has confirmed there is none (no flash before the detail lands).
    // GUEST-038: pass descriptions through repairMojibake to fix double-encoded UTF-8 sequences.
    const ppAboutText = repairMojibake(hostDescription.text || withoutInternalCodeDescription(data.property_description) || '');
    const ppAboutPreview = previewListingDescription(ppAboutText);
    const ppShowAboutAskHost = !ppAboutText && !!ppWaAskUrl && hostDescription.loaded;
    const ppShowRegRow = (ppTenantOverrides.gstin != null) ||
        (ppTenantOverrides.tourismRegNumbers != null && ppTenantOverrides.tourismRegNumbers.length > 0);

    // Derive amenity labels for display
    const ppAmenityLabels: string[] = data.amenityCodes && data.amenityCodes.length > 0
        ? data.amenityCodes.map((code) => resolvePropertyAmenityLabel(code, amenityMaster))
        : (data.property_amenities || []).map((a) => a.amenities_icon ? resolvePropertyAmenityLabel(a.amenities_icon, amenityMaster) : 'Amenity');

    /** TASK-102112: pill counts + the filtered/sorted review set (instant, client-side). */
    const ppReviewFilterCounts = {
        all: ppMergedReviews.length,
        five: ppMergedReviews.filter((r) => Number(r.rating) === 5).length,
        four: ppMergedReviews.filter((r) => Number(r.rating) === 4).length,
    };
    const ppFilteredSortedReviews = filterReviewsBySearch(
        applyReviewFilterSort(ppMergedReviews, { starFilter: reviewStarFilter, sort: reviewSort }),
        reviewKeyword,
        reviewTopic,
    ).filter((r) => !onlyReviewsWithPhotos || (Array.isArray(r.photoUrls) && r.photoUrls.length > 0 && Number(r.rating) >= 4));
    const ppDisplayedReviews = ppHasApiReviews
        ? (showAllReviews ? ppFilteredSortedReviews : ppFilteredSortedReviews.slice(0, 6))
        : [];
    const ppAmenityDisplay = ppAmenityLabels.slice(0, 12);
    const ppAmenityCodes = data.amenityCodes && data.amenityCodes.length > 0
        ? data.amenityCodes.slice(0, 12)
        : null;

    // TASK-2739-v1: a Draft listing is reachable by direct/preview link but is not yet live —
    // hide it from search engines (noindex) and replace the booking surfaces with a notice.
    // v1.1: scope the "Draft — not yet live" badge to admin viewers (no admin-session detection
    // exists in the guest portal today, so v1 shows it to all viewers of a Draft listing).
    const ppIsDraft = publishStatus === 'Draft';
    // TASK-2888: allow-list — only Published (or legacy undefined) listings are bookable.
    const ppIsBookable = publishStatus == null || publishStatus === 'Published';
    // TASK-4381/4386 / ADR-0068: internal (non-customer) tenants must never be indexed, in
    // addition to the existing Draft-listing noindex — the listing stays fully functional.
    const ppSeoNoIndex = (publishStatus != null && publishStatus !== 'Published') || Boolean(ppTenantCtx?.isInternal);
    const ppHasMapCoordinates =
      typeof data.latitude === 'number' &&
      typeof data.longitude === 'number' &&
      Number.isFinite(data.latitude) &&
      Number.isFinite(data.longitude);
    const ppStickyNightly = directBookingNightly;
    const ppStickyNightlyPending = dailyPricing.loading && directBookingNightly <= 0;
    // GUEST-064: hero shows a skeleton (not "Photos coming soon") until GET /listings/{id} has
    // answered; the "N photos" count waits for the same answer so it never reads 1 and then 8.
    const ppPhotoLookupId = Number(resolvedListingId ?? data?.listingId ?? listingId ?? NaN);
    const ppPhotosPending =
      Number.isFinite(ppPhotoLookupId) && ppPhotoLookupId > 0 && photoDetailSettledFor !== ppPhotoLookupId;
    // GUEST-064: the public list row carries only the cover, so until the detail answers the hero is a
    // skeleton (card rule) rather than one photo that is then joined by the rest of the gallery.
    const ppHeroUrl = ppPhotosPending && !(photoWaitExpiredFor === ppPhotoLookupId && galleryUrls[0]) ? undefined : galleryUrls[0];

    return (
        <>
        {data && (
            <SEO
                title={`${getListingDisplayName(data.id, data.property_name)} | ${getTenantBrandName()}`}
                description={data.property_description?.slice(0, 160) || `Book ${getListingDisplayName(data.id, data.property_name)}${data.property_location ? ` in ${data.property_location}` : ''} on ${getTenantBrandName()}.`}
                image={primaryImage}
                url={pageUrl}
                type="lodgingBusiness"
                jsonLd={propertyJsonLd}
                robots={ppSeoNoIndex ? 'noindex, nofollow' : undefined}
            />
        )}

        {/* =====================================================================
            HI-FI PROPERTY PAGE — pp-* design system
            All logic preserved; only layout/styling changed.
           ===================================================================== */}
        <div
          className={`pp-root${galleryUrls.length === 1 ? " pp-single-photo" : ""}${galleryUrls.length === 2 ? " pp-two-photo" : ""}${galleryUrls.length > 0 ? " pp-book-beside" : ""}`}
          style={{ scrollPaddingBottom: 'calc(var(--pp-sticky-bar-offset, 0px) + var(--atlas-cookie-bar-h, 0px) + 16px)' }}
        >
          <div className="pp-shell">

            {/* ---- Breadcrumbs & Back to Results ---- */}
            <div className="flex items-center justify-between gap-4 mb-2 flex-wrap" data-testid="detail-nav-header">
              <nav className="pp-crumbs" aria-label={t('propertyDetails.breadcrumbAria')}>
                {backToResultsHref && (hasSearchFilters || isMarketplaceDetail) ? (
                  <>
                    <Link
                      to={backToResultsHref}
                      data-testid="back-to-results"
                      className="inline-flex items-center justify-center min-w-[44px] min-h-[44px]"
                      aria-label={isMarketplaceDetail && !hasSearchFilters ? t('propertyDetails.backToAllListings') : t('propertyDetails.searchResults')}
                    >
                      {isMarketplaceDetail && !hasSearchFilters ? t('propertyDetails.backToAllListings') : t('propertyDetails.searchResults')}
                    </Link>
                    {isMarketplaceDetail && !hasSearchFilters && (
                      <Link
                        to={backToResultsHref}
                        data-testid="back-to-all-listings"
                        style={{ display: 'none' }}
                        aria-hidden="true"
                      >
                        {t('propertyDetails.backToAllListings')}
                      </Link>
                    )}
                    <span className="pp-sep" aria-hidden="true">›</span>
                  </>
                ) : (
                  <>
                    <Link to={isMarketplaceDetail ? backToResultsHref : "/"} className="inline-flex items-center justify-center min-w-[44px] min-h-[44px]">{t('propertyDetails.home')}</Link>
                    <span className="pp-sep" aria-hidden="true">›</span>
                    <Link to={isMarketplaceDetail ? backToResultsHref : "/#our-homes"} className="inline-flex items-center justify-center min-w-[44px] min-h-[44px]">{isMarketplaceDetail ? t('propertyDetails.allHomes') : t('propertyDetails.stays')}</Link>
                    <span className="pp-sep" aria-hidden="true">›</span>
                  </>
                )}
                <span aria-current="page">{getListingDisplayName(data.id, data.property_name)}</span>
              </nav>

              {/* TASK-1039953 / UX-GP-B1: Clear >=44px "Back to Results" button returning to /search or previous search state */}
              <Link
                to={backToResultsHref || (isMarketplaceDetail ? "/" : "/search")}
                data-testid="back-to-results-btn"
                className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-text-primary hover:text-black bg-bg-muted hover:bg-neutral-200/80 px-3.5 py-2 rounded-lg border border-border-subtle transition-colors"
                aria-label={t('propertyDetails.backToResults')}
              >
                ← {t('propertyDetails.backToResults')}
              </Link>
            </div>

            {/* ---- Title row ---- */}
            <div className="pp-title-row">
              <div>
                {!ppHideAtlasBranding && (
                  <p className="pp-eyebrow">{ppBrandName}</p>
                )}
                {/* TASK-2739-v1: "Draft — not yet live" badge. v1 shows it to ALL viewers of a Draft
                    listing; v1.1 will scope it to admin viewers once the guest portal gains an
                    admin-session signal. */}
                {ppIsDraft && (
                  <span
                    className="pp-draft-badge"
                    data-testid="draft-badge"
                    style={{
                      display: 'inline-block',
                      marginBottom: 8,
                      padding: '3px 10px',
                      borderRadius: 999,
                      background: 'var(--brand-soft, #ffe4d6)',
                      color: 'var(--text-primary, #4a3535)',
                      fontSize: 12,
                      fontWeight: 600,
                      border: '1px solid var(--border-strong, #e5cfc0)',
                    }}
                  >
                    {t('propertyDetails.draftBadge')}
                  </span>
                )}
                <h1 className="pp-display">{getListingDisplayName(data.id, data.property_name)}</h1>
                <div className="pp-submeta">
                  {/* TASK-8019: header must use the same combined average/count as the reviews section —
                      native-only fields render ★ 0.0 (0 reviews) when Google imports are the only source. */}
                  {ppHasApiReviews && ppCombinedReviewCount > 0 && (
                    <>
                      <a
                        href="#reviews"
                        className="pp-rating inline-flex items-center gap-1 min-h-[44px] md:min-h-0 hover:opacity-80 transition-opacity"
                        data-testid="property-header-rating"
                        title={t('propertyDetails.viewGuestReviews')}
                        onClick={() => {
                          // TASK-102616: native fragment nav scrolls but never moves
                          // keyboard focus — move it explicitly (WCAG 2.4.3).
                          window.setTimeout(() => {
                            document.getElementById('reviews')?.focus();
                          }, 0);
                        }}
                      >
                        ★ {ppCombinedAverageRating.toFixed(1)}{' '}
                        <em>({ppCombinedReviewCount === 1
                          ? t('propertyDetails.reviewsCountOne', { count: ppCombinedReviewCount })
                          : t('propertyDetails.reviewsCountMany', { count: ppCombinedReviewCount })})</em>
                      </a>
                      <span className="pp-submeta-sep" aria-hidden="true">·</span>
                    </>
                  )}
                  {(data.propertyAddress || data.property_address || data.property_location) && (
                    <>
                      <span data-testid="property-street-address">
                        {dedupeLocationCity(String(data.propertyAddress || data.property_address || data.property_location))}
                      </span>
                      <span className="pp-submeta-sep" aria-hidden="true">·</span>
                    </>
                  )}
                  {data.maxGuests != null && data.maxGuests > 0 && (
                    <span>{t('propertyDetails.sleepsCount', { count: data.maxGuests })}</span>
                  )}
                </div>
              </div>
              {onPhone(actionsSlot, <div className="pp-title-actions">
                <button
                  type="button"
                  className="pp-btn pp-btn-ghost pp-btn-sm"
                  onClick={() => {
                    const url = window.location.href;
                    // TASK-2873: do not advertise a price for a Draft (unpublished) listing.
                    const priceText = !ppIsDraft && directBookingNightly > 0 ? ` from ₹${directBookingNightly.toLocaleString('en-IN')}/night` : '';
                    const text = `Check out ${data.property_name}${priceText} on ${ppBrandName}`;
                    // TASK-4288: navigator.share() rejects on desktop ("Must be handling a user
                    // gesture") with no fallback, spamming monitoring. Guard with canShare, swallow
                    // user-cancel (AbortError), and fall back to clipboard + toast, then wa.me.
                    const shareData = { title: document.title, text, url };
                    const share = async () => {
                      if (typeof navigator.share === 'function' && (navigator.canShare?.(shareData) ?? true)) {
                        try {
                          await navigator.share(shareData);
                          return;
                        } catch (err) {
                          if ((err as Error)?.name === 'AbortError') return; // user dismissed the sheet
                        }
                      }
                      try {
                        if (navigator.clipboard?.writeText) {
                          await navigator.clipboard.writeText(url);
                          toast.success(t('propertyDetails.linkCopied'));
                          return;
                        }
                      } catch {
                        /* clipboard blocked — fall through to wa.me */
                      }
                      window.open(`https://wa.me/?text=${encodeURIComponent(text + ' ' + url)}`, '_blank', 'noopener,noreferrer');
                    };
                    void share();
                  }}
                  aria-label={t('propertyDetails.shareAria', { name: data.property_name })}
                >
                  {t('propertyDetails.share')}
                </button>
                <button
                  type="button"
                  className="pp-btn pp-btn-ghost pp-btn-sm"
                  onClick={() => {
                    const lid = Number(resolvedListingId ?? data.listingId ?? listingId);
                    if (!Number.isFinite(lid) || lid <= 0) return;
                    setFav(toggleFavorite(lid));
                  }}
                  aria-label={fav ? t('propertyDetails.removeFromSaved') : t('propertyDetails.saveListing')}
                >
                  {fav ? `♥ ${t('propertyDetails.saved')}` : `♡ ${t('propertyDetails.save')}`}
                </button>
                {/* MKT-068: On-site pre-booking Q&A placed inline beside Share/Save so it never piles over hero photos or mobile house rules */}
                {(isMarketplaceMode() || isMarketplaceHostname() || (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('brand')?.toLowerCase() === 'atlastays')) && (
                  <button
                    type="button"
                    data-testid="ask-host-button"
                    onClick={() => setAskHostOpen(true)}
                    className="pp-btn pp-btn-secondary pp-btn-sm"
                  >
                    {t('propertyDetails.askTheHost')}
                  </button>
                )}
              </div>)}
            </div>

            {/* ---- Gallery mosaic ---- */}
            <div className="pp-gallery" role="region" aria-label={t('propertyDetails.propertyPhotosAria')} data-testid="property-photo-gallery">
                {/* Hero cell — TASK-8216: real <img> via /img transform, eager hero.
                    role/name are conditional on the EMPTY state: with a photo the
                    Fancybox anchor + <img alt> carry semantics, and role="img" here
                    would nest an interactive inside img (axe nested-interactive). */}
                <div
                  className={`pp-cell pp-cell-hero${ppHeroUrl ? ' pp-cell--photo' : ''}`}
                  role={ppHeroUrl ? undefined : 'img'}
                  aria-label={ppHeroUrl ? undefined : ppPhotosPending ? t('propertyDetails.loadingPhotosAria') : t('propertyDetails.photoComingSoonAria', { name: data.property_name })}
                >
                {ppHeroUrl ? (
                  <button onClick={(e) => { e.preventDefault(); setLightboxIndex(0); setShowLightbox(true); }} className="block w-full h-full p-0 border-0 bg-transparent cursor-pointer text-left focus:outline-none focus:ring-2 focus:ring-brand-accent transition-shadow">
                    <img
                      src={getGalleryTransformedUrl(ppHeroUrl, 768)}
                      srcSet={getGallerySrcSet(ppHeroUrl)}
                      sizes="(max-width: 767px) 100vw, (max-width: 1023px) 100vw, 600px"
                      alt={t('propertyDetails.mainPhotoAlt', { name: data.property_name })}
                      loading="eager"
                      fetchPriority="high"
                      decoding="async"
                      className="pp-gallery-img"
                      style={{ width: '100%', height: '100%', objectFit: galleryUrls.length === 1 ? 'contain' : 'cover', display: 'block' }}
                      onError={() => handlePhotoError(ppHeroUrl)}
                    />
                  </button>
                ) : ppPhotosPending ? (
                  <div className="pp-gallery-skeleton" data-testid="gallery-skeleton" aria-busy="true">
                    <span className="pp-gallery-skeleton-caption">{t('propertyDetails.loadingPhotosAria')}</span>
                  </div>
                ) : (
                  <div className="pp-cell-overlay">
                    <span className="pp-dot" aria-hidden="true" />
                    <span>{t('propertyDetails.photosComingSoon')}</span>
                  </div>
                )}
              </div>

              {/* Thumbnail cells — TASK-8216: lazy, srcset over GUEST_IMAGE_SRCSET_WIDTHS */}
              {/* TASK-2889: render only cells that have a real photo — no fabricated
                  "Living/Kitchen/Bedroom/Balcony" placeholder tiles for sparse listings. */}
              {([1, 2, 3, 4] as const).map((i) => {
                const photo = galleryUrls[i];
                if (!photo || ppPhotosPending) return null;
                return (
                  <div
                    key={i}
                    className={`pp-cell pp-cell-${i + 1} pp-cell--photo`}
                  >
                    <button onClick={(e) => { e.preventDefault(); setLightboxIndex(i); setShowLightbox(true); }} className="block w-full h-full p-0 border-0 bg-transparent cursor-pointer text-left focus:outline-none focus:ring-2 focus:ring-brand-accent transition-shadow">
                      <img
                        src={getGalleryTransformedUrl(photo, 480)}
                        srcSet={getGallerySrcSet(photo)}
                        sizes="(max-width: 767px) 0px, (max-width: 1023px) 50vw, 280px"
                        alt={t('propertyDetails.galleryPhotoAlt', { name: data.property_name, index: i + 1 })}
                        loading="lazy"
                        decoding="async"
                        className="pp-gallery-img"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        onError={() => handlePhotoError(photo)}
                      />
                    </button>
                  </div>
                );
              })}

              {galleryUrls.length > 0 && (
                <button
                  type="button"
                  className="pp-gallery-more"
                  onClick={() => {
                    setLightboxIndex(0);
                    setShowLightbox(true);
                  }}
                >
                  <PpGridIcon size={13} />
                  {galleryUrls.length > 5 ? t('propertyDetails.viewAllPhotos', { count: galleryUrls.length }) : t('propertyDetails.viewGallery')}
                </button>
              )}
            </div>

            {/* Phones: the Share / Save / Ask row sits under the photo. */}
            <div ref={setActionsSlot} className="pp-actions-slot" />

            {showLightbox && (
              <Lightbox
                images={galleryUrls}
                initialIndex={lightboxIndex}
                onClose={() => setShowLightbox(false)}
              />
            )}

            {reviewLightboxImages && reviewLightboxImages.length > 0 && (
              <Lightbox
                images={reviewLightboxImages}
                initialIndex={reviewLightboxIndex}
                onClose={() => setReviewLightboxImages(null)}
              />
            )}

            {/* ---- TASK-1359: Virtual tour ---- */}
            {data.virtualTourUrl && toEmbedUrl(data.virtualTourUrl) && (
              <div className="pp-tour-block" style={{ borderRadius: 18, overflow: 'hidden', aspectRatio: '16/9', width: '100%' }}>
                <iframe
                  src={toEmbedUrl(data.virtualTourUrl)!}
                  title={t('propertyDetails.virtualTourTitle')}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  style={{ width: '100%', height: '100%', border: 0 }}
                />
              </div>
            )}
            {Number.isFinite(Number(resolvedListingId)) && Number(resolvedListingId) > 0 && (
              <Suspense fallback={null}>
                <VirtualTourSection listingId={Number(resolvedListingId)} />
              </Suspense>
            )}

            {/* GUEST-152 / UX-GP-B1: Compact collapsed stay summary directly below hero photo on mobile (<1024px) without colliding as a duplicate price wall */}
            {!ppIsDraft && (
              <details
                data-testid="mobile-top-stay-price-summary"
                className="lg:hidden mt-2.5 mb-2 rounded-xl border border-border-subtle bg-bg-surface px-3.5 py-2 shadow-sm"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 min-h-[44px]">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold uppercase tracking-wide max-sm:text-xs max-sm:tracking-normal text-text-muted">
                      {t('propertyDetails.yourStayPriceBreakdown')}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5 tabular-nums">
                      {stickyBookingSummary?.pricingPending ? (
                        <span className="text-base font-bold text-text-primary" data-testid="mobile-top-stay-calculating">
                          {t('sweep.calculating')}
                        </span>
                      ) : stickyBookingSummary?.totalAmount != null && stickyBookingSummary.totalAmount > 0 ? (
                        <span className="text-base font-bold text-text-primary" data-testid="mobile-top-stay-total">
                          {t('propertyDetails.amountTotal', { amount: `₹${Math.round(stickyBookingSummary.totalAmount).toLocaleString('en-IN')}` })}
                        </span>
                      ) : directBookingNightly > 0 ? (
                        <span className="text-base font-bold text-text-primary" data-testid="mobile-top-stay-nightly">
                          {t('propertyDetails.amountPerNight', { amount: `₹${Math.round(directBookingNightly).toLocaleString('en-IN')}` })}
                        </span>
                      ) : (
                        <span className="text-sm font-semibold text-text-primary">{t('propertyDetails.selectDatesExactTotal')}</span>
                      )}
                      {(() => {
                        const stayText =
                          stickyBookingSummary?.stayLabel ||
                          (() => {
                            const ci = searchParams.get('checkIn');
                            const co = searchParams.get('checkOut');
                            const g = searchParams.get('guests');
                            if (!ci || !co) return null;
                            const guestText = g
                              ? (Number(g) === 1
                                ? t('propertyDetails.guestsCountOne', { count: g })
                                : t('propertyDetails.guestsCountMany', { count: g }))
                              : null;
                            return `${ci} → ${co}${guestText ? ` · ${guestText}` : ''}`;
                          })();
                        return stayText ? (
                          <span className="text-xs text-text-muted" data-testid="mobile-top-stay-dates">
                            · {stayText}
                          </span>
                        ) : null;
                      })()}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full border border-border-subtle px-2.5 py-1 text-xs font-semibold text-text-primary">
                    {t('propertyDetails.details')} ▾
                  </span>
                </summary>
                <div className="mt-2.5 space-y-2 border-t border-border-subtle pt-2.5 text-xs text-text-body">
                  {stickyBookingSummary?.ratePlanLabel && (
                    <div className="flex justify-between gap-2">
                      <span className="text-text-muted">{t('propertyDetails.ratePlan')}</span>
                      <span className="font-medium text-text-primary">
                        {stickyBookingSummary.ratePlanLabel}
                        {stickyBookingSummary.mealPlanLabel ? ` · ${stickyBookingSummary.mealPlanLabel}` : ''}
                      </span>
                    </div>
                  )}
                  {directBookingNightly > 0 && (
                    <div className="flex justify-between gap-2">
                      <span className="text-text-muted">{t('propertyDetails.directNightlyRate')}</span>
                      <span className="font-medium text-text-primary">₹{Math.round(directBookingNightly).toLocaleString('en-IN')}</span>
                    </div>
                  )}
                  {stickyBookingSummary?.pricingPending ? (
                    <div className="flex justify-between gap-2 font-semibold text-text-primary" data-testid="mobile-top-stay-detail-calculating">
                      <span>{t('propertyDetails.serverVerifiedTotal')}</span>
                      <span>{t('sweep.calculating')}</span>
                    </div>
                  ) : stickyBookingSummary?.totalAmount != null && stickyBookingSummary.totalAmount > 0 && (
                    <div className="flex justify-between gap-2 font-semibold text-text-primary">
                      <span>{t('propertyDetails.serverVerifiedTotal')}</span>
                      <span>₹{Math.round(stickyBookingSummary.totalAmount).toLocaleString('en-IN')}</span>
                    </div>
                  )}
                  <div className="text-[11px] text-text-muted">
                    {stickyBookingSummary?.freeCancelUntil
                      ? t('propertyDetails.freeCancelUntil', { date: stickyBookingSummary.freeCancelUntil })
                      : ppCancellationInfo.headline}
                    {` · ${ppPaidOnAtlastays ? t('propertyDetails.payOnAtlastays', { site: 'atlastays.com' }) : t('propertyDetails.directBookingZeroCommission')}`}
                  </div>
                  <button
                    type="button"
                    data-testid="mobile-top-stay-jump-btn"
                    onClick={() => {
                      const widget = document.querySelector('[data-testid="guest-booking-form"]');
                      widget?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }}
                    className="mt-1 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-black px-4 py-2 text-xs font-semibold text-white"
                  >
                    {t('propertyDetails.changeDatesOrReserve')}
                  </button>
                </div>
              </details>
            )}

            {/* GUEST-069: the host's house rules, above the booking box and before any date is chosen. */}
            <ListingHouseRules
              houseRulesText={data.houseRulesText}
              houseRulesPdfUrl={data.houseRulesPdfUrl}
              houseRulesStructured={data.houseRulesStructured}
              googleMapsUrl={data.googleMapsUrl}
            />

            {/* ---- v2: Location/Map promoted to upper-third (below gallery) ---- */}
            {ppHasLocation && (
              <div className="pp-v2-location">
                <div className="pp-v2-location-head">
                  <h2>{t('propertyDetails.whereYoullBe')}</h2>
                  {(data.propertyAddress || data.property_address || data.property_location) && (
                    <span className="pp-v2-loc-chip">
                      <PpV2PinIcon size={12} />
                      {dedupeLocationCity(String(data.propertyAddress || data.property_address || data.property_location))}
                    </span>
                  )}
                </div>
                <div style={{ borderRadius: 16, overflow: 'hidden', border: '1px solid #f0ddd0' }}>
                  {(() => {
                    // Task 3: property's own coords win over custom embed / multi-pin / tenant default.
                    const propertyAddressStr = typeof data.propertyAddress === 'string' ? data.propertyAddress :
                      typeof data.property_address === 'string' ? data.property_address :
                      typeof data.property_location === 'string' ? data.property_location : null;

                    const mapSelection = selectPropertyMapMode({
                      latitude: data.latitude,
                      longitude: data.longitude,
                      mapSrc: mapSrcTrimmed,
                      useMultiPin,
                      mapLocation,
                      address: propertyAddressStr,
                    });
                    // TASK-102490: when the property has no coordinates and no custom embed,
                    // use the listing's city centroid instead of the tenant default so the
                    // pin lands in the right city rather than a generalized location.
                    let finalMapSelection = mapSelection;
                    if (finalMapSelection.kind === 'none' || finalMapSelection.kind === 'tenant') {
                      const cityCenter = centroidForCity(data.property_location);
                      if (cityCenter) {
                        finalMapSelection = { kind: 'coords', lat: cityCenter.lat, lng: cityCenter.lng };
                      }
                    }
                    switch (finalMapSelection.kind) {
                      case 'coords':
                        return (
                          <SinglePinGoogleMap
                            lat={finalMapSelection.lat}
                            lng={finalMapSelection.lng}
                            zoom={15}
                            markerTitle={data.property_name}
                          />
                        );
                      case 'address':
                        return (
                          <EmbeddedListingMap
                            address={finalMapSelection.address}
                            label={data.property_name}
                            zoom={15}
                            height={300}
                          />
                        );
                      case 'iframe':
                        return (
                          <iframe
                            src={mapSrcTrimmed}
                            style={{ width: '100%', height: 300, border: 0, display: 'block' }}
                            loading="lazy"
                            allowFullScreen
                            referrerPolicy="no-referrer-when-downgrade"
                            title={t('propertyDetails.propertyLocationTitle')}
                          />
                        );
                      case 'multipin':
                        return <MultiPinMap pins={propertyPins} height={300} />;
                      case 'tenant':
                        return (
                          <SinglePinGoogleMap
                            lat={finalMapSelection.lat}
                            lng={finalMapSelection.lng}
                            zoom={mapLocation && typeof mapLocation.zoom === 'number' && mapLocation.zoom > 0 ? mapLocation.zoom : 15}
                            markerTitle={mapLocation?.markerLabel ?? tenantNameForMap}
                          />
                        );
                      default:
                        return null;
                    }
                  })()}
                </div>
              </div>
            )}

            {/* ---- Two-column main ---- */}
            <div className="pp-main pb-40 max-sm:pb-0 md:pb-8">

              {/* ===== LEFT COLUMN ===== */}
              <div>

                {/* Host strip + trust panel */}
                <section className="pp-section" style={{ paddingTop: 28 }} aria-label={t('propertyDetails.aboutHostAria')}>
                  <MarketplaceHostIdentity marketplace={isMarketplaceSurface} listingId={resolvedListingId} hostSlug={tenantSlugFromUrl} />
                  {!isMarketplaceSurface && data.isGuestReadyHost && (
                    <div className="mb-2">
                      <GuestReadyHostBadge earned badge={data.engagementBadge} />
                    </div>
                  )}
                  <div className="pp-host">
                    <div className="pp-host-avatar" aria-hidden="true">{ppHostInitial}</div>
                    <div>
                      <div className="pp-host-name">
                        {ppHostDisplayName}
                      </div>
                      <div className="pp-host-sub">
                        {isMarketplaceDetail && !ppHasHostPhone ? t('propertyDetails.hostedDirectlyNoContact') : t('propertyDetails.hostedDirectlyWhatsapp')}
                        {responseTimeBadge ? ` · ${responseTimeBadge}` : ''}
                        {reviewReplyRateBadge ? ` · ${reviewReplyRateBadge}` : ''}
                      </div>
                    </div>
                    <div className="pp-host-actions">
                      {!ppIsDraft && ppHasHostPhone && (
                        <a
                          href={ppWaBookingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="pp-btn pp-btn-whatsapp pp-btn-sm"
                          style={{ minHeight: 44 }}
                          data-testid="chat-with-host-btn"
                          aria-label={t('propertyDetails.messageWhatsappAria', { name: data.property_name })}
                          onClick={() => trackEvent('whatsapp_cta_click', { listingId: resolvedListingId })}
                        >
                          <PpWhatsAppIcon size={14} /> {t('propertyDetails.messageOnWhatsapp')}
                        </a>
                      )}
                      {ppHasHostPhone && (
                        <a
                          href={ppWaAskUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`pp-btn pp-btn-sm${ppIsDraft ? ' pp-btn-whatsapp' : ' pp-btn-ghost'}`}
                          style={{ minHeight: 44 }}
                          aria-label={t('propertyDetails.askQuestionWhatsappAria')}
                          data-testid={ppIsDraft ? 'draft-listing-ask-host' : undefined}
                        >
                          {ppIsDraft ? (
                            <><PpWhatsAppIcon size={14} /> {t('propertyDetails.askAQuestion')}</>
                          ) : (
                            t('propertyDetails.askAQuestion')
                          )}
                        </a>
                      )}
                    </div>
                  </div>

                  {/* "What verified means" panel — TASK-5181: also the CROSS-LAYOUT canary
                      contract (role="note" + data-testid="pp-host-note") that used to live on the
                      fabricated "A note from your host" quote panel below. TASK-4987's E2E
                      contrast gate needs ONE always-rendered --lavender-soft/--lavender-text
                      surface per layout to corroborate the page actually painted before trusting a
                      zero-violation axe scan. That panel's content is now gated on a real
                      per-listing field (data.hostAbout) and correctly does not render when that
                      field is empty, so it can no longer anchor an unconditional canary. This
                      panel is real, always-rendered, non-fabricated platform copy — founder ruling
                      2026-07-30 re-points the gate here, resolving the TASK-4987 deadlock without
                      depending on content that may legitimately be absent. */}
                  <div
                    className="pp-verified-panel"
                    role="note"
                    data-testid="pp-host-note"
                    aria-label={t('propertyDetails.whatVerifiedMeansAria')}
                    style={{
                      background: 'var(--lavender-soft, #f0eafd)',
                      borderLeft: '4px solid var(--lavender-deep, #8e7cc3)',
                    }}
                  >
                    <div className="pp-verified-panel-head">
                      <span className="pp-shield" aria-hidden="true"><PpShieldIcon size={22} /></span>
                      <h3>
                        {t('propertyDetails.whatVerifiedMeansAt', { brand: ppBrandName })}
                        <small style={{ color: 'var(--lavender-text, #6f5aa8)' }}>{t('propertyDetails.whatVerifiedSubtitle')}</small>
                      </h3>
                    </div>
                    <ul className="pp-verified-list">
                      <li>
                        <PpCheckIcon size={16} />
                        <span>
                          <b>{t(ppPaidOnAtlastays ? 'propertyDetails.payOnAtlastays' : 'propertyDetails.directBookingNoMiddlemen', { site: 'atlastays.com' })}</b>
                          {/* TASK-7428 / TASK-10300106: only claim Razorpay when Razorpay is active;
                              UPI_QR-only hosts show direct UPI QR copy instead. */}
                          {ppHasRazorpayPayment && !ppPaidOnAtlastays && (
                            <span className="pp-meta">{t('propertyDetails.payHostViaRazorpay')}</span>
                          )}
                          {ppHasDirectUpiQr && !ppPaidOnAtlastays && (
                            <span className="pp-meta">{t('propertyDetails.payHostDirectUpiSub')}</span>
                          )}
                        </span>
                      </li>
                      {ppHasMapCoordinates ? (
                        <li>
                          <PpCheckIcon size={16} />
                          <span>
                            <b>{t('propertyDetails.mapLocationProvided')}</b>
                          </span>
                        </li>
                      ) : null}
                    </ul>
                  </div>
                </section>

                {/* A note from your host — TASK-5181: renders ONLY when the listing has a real,
                    host-authored note (data.hostAbout). No fallback string, no default copy — an
                    absent/empty field means nothing renders here at all (previously a fabricated
                    first-person quote rendered for every listing, sometimes signed with the real
                    host's name — that fabrication is the defect this task fixes). This panel no
                    longer carries the cross-layout contrast-gate canary; see the "What verified
                    means" panel above for that contract, and HostAboutNote.tsx for the gating
                    rule shared by both layouts. */}
                <HostAboutNote
                  hostAbout={ppHostAbout}
                  hasRealHost={ppHasRealHost}
                  hostDisplayName={ppHostDisplayName}
                  heading={t('home.hostNoteEyebrow')}
                  ariaLabel={t('home.hostNoteEyebrow')}
                />

                {/* GUEST-097: Visual "Where you'll sleep" room-by-room sleeping arrangements */}
                <SleepingArrangementsSection
                  bedroomsConfig={(data as { bedroomsConfig?: BedroomConfigEntry[] | string | null }).bedroomsConfig}
                />

                {/* About this home — DESIGN-031: omit invented prose; Ask host when empty */}
                {(ppAboutText ||
                  resolvedCheckInTime ||
                  resolvedCheckOutTime ||
                  (data.property_neighborhoods || []).length > 0 ||
                  ppShowAboutAskHost) && (
                <section className="pp-section" aria-label={t('propertyDetails.aboutThisHome')} data-testid="property-about-section">
                  <h2>{t('propertyDetails.aboutThisHome')}</h2>
                  {ppAboutText ? (
                    <>
                      {/* pre-wrap keeps the host's own line breaks, blank lines and bullet lines. */}
                      <p className="pp-prose whitespace-pre-wrap break-words" data-testid="property-about-description">
                        {showAboutMore ? ppAboutText : ppAboutPreview.preview}
                      </p>
                      {ppAboutPreview.truncated && (
                        <button
                          type="button"
                          className="pp-prose-more"
                          onClick={() => setShowAboutMore((s) => !s)}
                          aria-expanded={showAboutMore}
                        >
                          {showAboutMore ? t('propertyDetails.showLess') : t('propertyDetails.readMore')}
                          <PpChevronDown size={14} />
                        </button>
                      )}
                    </>
                  ) : ppShowAboutAskHost ? (
                    <p className="pp-prose" data-testid="property-about-ask-host">
                      {t('propertyDetails.noDescriptionYet')}{' '}
                      <a
                        href={ppWaAskUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline underline-offset-2"
                      >
                        {t('propertyDetails.askAboutThisHome')}
                      </a>
                      .
                    </p>
                  ) : null}
                  {/* Check-in / Check-out times — same resolver as Things to know */}
                  {(resolvedCheckInTime || resolvedCheckOutTime) && (
                    <div
                      style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 16 }}
                      data-testid="property-check-in-schedule"
                    >
                      {resolvedCheckInTime && (
                        <span style={{ fontSize: 14, color: 'var(--text-muted, #6b5a55)' }} data-testid="property-check-in-time">
                          <strong style={{ color: 'var(--text-primary, #4a3535)' }}>{t('searchPage.checkIn')}:</strong> {resolvedCheckInTime}
                        </span>
                      )}
                      {resolvedCheckOutTime && (
                        <span style={{ fontSize: 14, color: 'var(--text-muted, #6b5a55)' }}>
                          <strong style={{ color: 'var(--text-primary, #4a3535)' }}>{t('searchPage.checkOut')}:</strong> {resolvedCheckOutTime}
                        </span>
                      )}
                    </div>
                  )}
                  {/* Neighborhoods */}
                  {(data.property_neighborhoods || []).length > 0 && (
                    <div style={{ marginTop: 14, display: 'flex', flexWrap: 'wrap', gap: 8 }} role="list" aria-label={t('propertyDetails.neighborhoodsAria')}>
                      {data.property_neighborhoods!.map((n, idx) => (
                        <span key={`${n}-${idx}`} className="pp-chip" role="listitem">
                          {n}
                        </span>
                      ))}
                    </div>
                  )}
                </section>
                )}

                {/* Amenities — DESIGN-031: omit empty "What's here" heading */}
                {ppAmenityLabels.length > 0 && (
                <section className="pp-section" aria-label={t('propertyDetails.amenities')} data-testid="property-amenities-section">
                  <div className="pp-section-head">
                    <h2>{t('propertyDetails.whatsHere')}</h2>
                  </div>
                  <div className="pp-amenities">
                    {ppAmenityCodes
                      ? ppAmenityCodes.slice(0, 8).map((code) => {
                          const label = resolvePropertyAmenityLabel(code, amenityMaster);
                          return (
                            <div key={code} className="pp-amenity">
                              <span style={{ fontSize: 18, color: 'var(--brand-accent, #f08c71)', flexShrink: 0 }} aria-hidden="true">
                                {renderIconForCode(code)}
                              </span>
                              <span>{label}</span>
                            </div>
                          );
                        })
                      : ppAmenityDisplay.slice(0, 8).map((label, idx) => (
                          <div key={`${label}-${idx}`} className="pp-amenity">
                            <span style={{ fontSize: 18, color: 'var(--brand-accent, #f08c71)', flexShrink: 0 }} aria-hidden="true">
                              {renderIcon(label)}
                            </span>
                            <span>{label}</span>
                          </div>
                        ))
                    }
                  </div>
                  {ppAmenityLabels.length > 8 && (
                    <button
                      type="button"
                      className="pp-prose-more"
                      onClick={() => setShowAmenitiesModal(true)}
                      aria-expanded={showAmenitiesModal}
                    >
                      {t('propertyDetails.showAllAmenities', { count: ppAmenityLabels.length })}
                      <PpChevronDown size={14} />
                    </button>
                  )}
                </section>
                )}

                {/* TASK-10086: honest accessibility disclosure — declared features only,
                    "Not specified — ask host" when absent; no badge, claim, or inference. */}
                <AccessibilitySection
                  codes={
                    data.amenityCodes && data.amenityCodes.length > 0
                      ? data.amenityCodes
                      : (data.property_amenities ?? []).map((a) => a?.amenities_icon ?? '')
                  }
                />

                {/* CLU-113 / CLU-135 / MKT-083: Room-by-room Photo Tour renders on host websites even when a listing has 0 reviews yet */}
                <Suspense fallback={null}>
                  <PhotoTourSection
                    photoTour={buildPhotoTourSpaces(
                      property?.photoTour,
                      property?.photos,
                    )}
                  />
                </Suspense>

                {/* Guest Reviews */}
                {(() => {
                  const api = listingReviewsFromApi;
                  // TASK-2897 / GUEST-132: API-only reviews — never render static marketing snippets
                  // or an empty beige placeholder box while loading or when 0 >=4★ reviews exist.
                  if (!api || api.loading || ppMergedReviews.length <= 0) return null;
                  const rating = ppCombinedAverageRating;
                  const count = ppCombinedReviewCount;
                  // TASK-8019: "verified stay(s) / through this platform" only for native Atlas reviews.
                  // TASK-1040061: api.totalCount is native + external combined, so an external-only listing (reviews: [])
                  // read as "4 verified stays". Only the native rows the API actually returned may claim it.
                  const nativeVerifiedCount = api.reviews.length;
                  const externalSources = Array.from(
                    new Set(
                      ppMergedReviews
                        .map((r) => r.source?.trim())
                        .filter((s): s is string => Boolean(s) && s!.toLowerCase() !== 'atlas'),
                    ),
                  );
                  const externalSourcePhrase =
                    externalSources.length > 0
                      ? t('propertyDetails.fromExternalSources', { sources: externalSources.join(', ') })
                      : t('propertyDetails.fromExternalPlatforms');
                  return (
                    <section id="reviews" tabIndex={-1} className="pp-section" aria-label={t('propertyDetails.guestReviews')} data-testid="reviews-section">
                      <div className="pp-section-head">
                        <h2>
                          ★ {count === 1
                            ? t('propertyDetails.ratingFromGuestsOne', { rating: rating.toFixed(1), count })
                            : t('propertyDetails.ratingFromGuestsMany', { rating: rating.toFixed(1), count })}
                        </h2>
                      </div>

                      {/* v2 reviews summary: big rating + breakdown bars */}
                      <div className="pp-v2-reviews-summary">
                        <div>
                          <div className="pp-v2-rating-big" aria-label={t('propertyDetails.outOfFiveAria', { rating: rating.toFixed(1), max: 5 })}>
                            {rating.toFixed(1)}
                          </div>
                          <span className="pp-rating-stars" aria-hidden="true">★★★★★</span>
                          <div className="pp-v2-rating-big-sub">
                            {nativeVerifiedCount > 0
                              ? (nativeVerifiedCount === 1
                                ? t('propertyDetails.verifiedStaysOne', { count: nativeVerifiedCount })
                                : t('propertyDetails.verifiedStaysMany', { count: nativeVerifiedCount }))
                              : (count === 1
                                ? t('propertyDetails.reviewsCountOne', { count })
                                : t('propertyDetails.reviewsCountMany', { count }))}
                          </div>
                        </div>
                        <div className="pp-v2-reviews-detail">
                        {/* TASK-101380 / REV-030 / TASK-1040056: per-star distribution from blended ratingStarCounts or merged reviews. */}
                        <RatingDistribution
                          ratings={ppMergedReviews.map((r) => Math.round(Number(r.rating)))}
                          totalCount={ppCombinedReviewCount}
                          starCounts={publicRatingStarCounts}
                          otherSourcesCount={publicRatingStarCounts ? 0 : 0}
                        />
                        {/* Sub-rating bars derived from API reviews if available */}
                        {api.reviews.length > 0 && (() => {
                          const rs = api.reviews.filter((r) => r.rating > 0);
                          const avg = (vals: (number | null | undefined)[]) => {
                            const valid = vals.filter((v): v is number => v != null && v >= 1);
                            return valid.length > 0 ? (valid.reduce((a, b) => a + b, 0) / valid.length) : null;
                          };
                          const cleanliness = avg(rs.map(r => r.ratingCleanliness));
                          const comms = avg(rs.map(r => r.ratingCommunication));
                          const checkin = avg(rs.map(r => r.ratingCheckin));
                          const value = avg(rs.map(r => r.ratingValue));
                          const bars = [
                            { label: t('reviewSubmit.subCleanliness'), v: cleanliness },
                            { label: t('propertyDetails.subCommunication'), v: comms },
                            { label: t('searchPage.checkIn'), v: checkin },
                            { label: t('reviewSubmit.subValue'), v: value },
                          ].filter(b => b.v != null);
                          if (bars.length === 0) {
                            // The distribution already states the count and source; do not repeat it.
                            if (publicRatingStarCounts || starDistribution(ppMergedReviews.map((r) => Math.round(Number(r.rating))), ppCombinedReviewCount)) return null;
                            return (
                              <div style={{ fontSize: 14, color: 'var(--text-muted, #6b5a55)', lineHeight: 1.6 }}>
                                <p style={{ margin: '0 0 4px', fontWeight: 600, color: 'var(--text-primary, #4a3535)' }}>{t('propertyDetails.overallRating')}</p>
                                <p style={{ margin: 0 }}>
                                  {nativeVerifiedCount > 0
                                    ? (nativeVerifiedCount === 1
                                      ? t('propertyDetails.verifiedReviewsThroughPlatformOne', { count: nativeVerifiedCount })
                                      : t('propertyDetails.verifiedReviewsThroughPlatformMany', { count: nativeVerifiedCount }))
                                    : (count === 1
                                      ? t('propertyDetails.reviewsIncludingExternalOne', { count, sourcePhrase: externalSourcePhrase })
                                      : t('propertyDetails.reviewsIncludingExternalMany', { count, sourcePhrase: externalSourcePhrase }))}
                                </p>
                              </div>
                            );
                          }
                          return (
                            <>
                              <div className="pp-v2-rating-bars">
                                {bars.map(b => (
                                  <div key={b.label} className="pp-v2-rating-bar-row">
                                    <span>{b.label}</span>
                                    <div className="pp-v2-rating-bar">
                                      <span style={{ width: `${Math.round((b.v! / 5) * 100)}%` }} />
                                    </div>
                                    <span className="pp-v2-rating-bar-val">{b.v!.toFixed(1)}</span>
                                  </div>
                                ))}
                              </div>
                              <p style={{ fontSize: 12, color: 'var(--text-muted, #6b5a55)', marginTop: 6 }}>
                                {rs.length === 1
                                  ? t('propertyDetails.basedOnRecentReviewsOne', { count: rs.length })
                                  : t('propertyDetails.basedOnRecentReviewsMany', { count: rs.length })}
                              </p>
                            </>
                          );
                        })()}
                        </div>
                      </div>

                      {ppMergedReviews.length > 0 ? (
                        <>
                          {/* TASK-4404: review summary (sentiment + top keywords) — same id source as the reviews fetch */}
                          <Suspense fallback={null}>
                            {/* MKT-084: 6-category guest review subcategory score bars (>= 4★ visible reviews) */}
                            <ReviewSubcategoryBars
                              scores={(property as { reviewSubcategories?: ReviewSubcategoryScores | null } | null)?.reviewSubcategories}
                            />
                            <ReviewSummary listingId={Number(resolvedListingId ?? NaN)} showGuestsLove />
                          </Suspense>
                          {/* MKT-130 / MKT-135: Verified traveler photo strip (>= 4★ & non-hidden) */}
                          {wave20VerifiedReviewPhotos.length > 0 && (
                            <div className="mb-4" data-testid="property-verified-review-photos">
                              <VerifiedTravelerPhotoStrip
                                photos={wave20VerifiedReviewPhotos}
                                onToggleFilter={(onlyPhotos) => {
                                  setOnlyReviewsWithPhotos(onlyPhotos);
                                  setShowAllReviews(false);
                                }}
                              />
                            </div>
                          )}
                          {/* TASK-102112: star filter pills + Most Recent / Highest Rated sort (instant, client-side) */}
                          <ReviewFilterSortControls
                            starFilter={reviewStarFilter}
                            sort={reviewSort}
                            onStarFilterChange={(f) => { setReviewStarFilter(f); setShowAllReviews(false); }}
                            onSortChange={setReviewSort}
                            counts={ppReviewFilterCounts}
                          />
                          {isMarketplaceDetail && (
                            <PublicReviewsSection
                              keyword={reviewKeyword}
                              topic={reviewTopic}
                              onKeywordChange={(v) => { setReviewKeyword(v); setShowAllReviews(false); }}
                              onTopicChange={(v) => { setReviewTopic(v); setShowAllReviews(false); }}
                            />
                          )}
                          {ppFilteredSortedReviews.length > 0 ? (
                          <>
                          {/* v2: 3-col card layout with quote marks */}
                          <div className="pp-v2-review-grid" data-testid="reviews-grid">
                            {ppDisplayedReviews.map((r, idx) => (
                              <article key={r.displayKey} className="pp-v2-review-card">
                                <span className="pp-v2-review-quote" aria-hidden="true">&ldquo;</span>
                                {Boolean(r.isFeatured || r.isPinned) && (
                                  <div style={{ marginBottom: 8 }}>
                                    <FeaturedReviewBadge />
                                  </div>
                                )}
                                {r.isGoogle ? (
                                  <span
                                    title={t('propertyDetails.reviewFromGoogle')}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      width: 20,
                                      height: 20,
                                      borderRadius: '50%',
                                      background: '#4285F4',
                                      color: '#fff',
                                      fontSize: 12,
                                      fontWeight: 700,
                                      marginBottom: 8,
                                    }}
                                  >
                                    G
                                  </span>
                                ) : r.source ? (() => {
                                  const cardSource = normalizeReviewSource(r.source) ?? r.source;
                                  return (
                                    <span
                                      title={t('propertyDetails.reviewFromSource', { source: cardSource })}
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        padding: '2px 6px',
                                        borderRadius: 4,
                                        background: reviewSourceBadgeColor(cardSource),
                                        color: '#fff',
                                        fontSize: 11,
                                        fontWeight: 600,
                                        marginBottom: 8,
                                      }}
                                    >
                                      {cardSource}
                                    </span>
                                  );
                                })() : null}
                                {r.rating > 0 && (
                                  <div style={{ marginBottom: 8, fontSize: 13, color: 'var(--text-primary, #4a3535)' }} aria-label={t('propertyDetails.starsOutOfFiveAria', { rating: r.rating, max: 5 })}>
                                    {'★'.repeat(Math.min(5, r.rating))}{'☆'.repeat(Math.max(0, 5 - r.rating))}
                                  </div>
                                )}
                                {(() => {
                                  const cleanBody = stripReviewScraperBoilerplate(r.body);
                                  return cleanBody ? <p className="pp-v2-review-body">{cleanBody}</p> : null;
                                })()}
                                {r.photoUrls && r.photoUrls.length > 0 && (
                                  <div className="pp-review-photos" style={{ display: 'flex', gap: 8, margin: '8px 0', flexWrap: 'wrap' }} data-testid="review-photos">
                                    {r.photoUrls.map((url, pIdx) => (
                                      <button
                                        key={url + pIdx}
                                        type="button"
                                        onClick={(e) => {
                                          e.preventDefault();
                                          setReviewLightboxImages(r.photoUrls ?? []);
                                          setReviewLightboxIndex(pIdx);
                                        }}
                                        style={{
                                          padding: 0,
                                          border: '1px solid var(--border-subtle, #e2e8f0)',
                                          borderRadius: 6,
                                          overflow: 'hidden',
                                          cursor: 'pointer',
                                          background: 'none',
                                        }}
                                        aria-label={t('propertyDetails.viewReviewPhotoAria', { index: pIdx + 1, guest: r.guestName ?? t('propertyDetails.guestLower') })}
                                        data-testid={`review-photo-thumb-${pIdx}`}
                                      >
                                        <img
                                          src={url}
                                          alt={t('propertyDetails.reviewPhotoAlt', { index: pIdx + 1 })}
                                          style={{ width: 64, height: 64, objectFit: 'cover', display: 'block' }}
                                          loading="lazy"
                                        />
                                      </button>
                                    ))}
                                  </div>
                                )}
                                {(() => {
                                  const chips: { label: string; v: number }[] = [];
                                  if (r.ratingCleanliness != null && r.ratingCleanliness >= 1) chips.push({ label: t('reviewSubmit.subCleanliness'), v: r.ratingCleanliness });
                                  if (r.ratingAccuracy != null && r.ratingAccuracy >= 1) chips.push({ label: t('propertyDetails.subAccuracy'), v: r.ratingAccuracy });
                                  if (r.ratingCheckin != null && r.ratingCheckin >= 1) chips.push({ label: t('searchPage.checkIn'), v: r.ratingCheckin });
                                  if (r.ratingCommunication != null && r.ratingCommunication >= 1) chips.push({ label: t('propertyDetails.subCommunication'), v: r.ratingCommunication });
                                  if (r.ratingLocation != null && r.ratingLocation >= 1) chips.push({ label: t('propertyDetails.subLocation'), v: r.ratingLocation });
                                  if (r.ratingValue != null && r.ratingValue >= 1) chips.push({ label: t('reviewSubmit.subValue'), v: r.ratingValue });
                                  if (chips.length === 0) return null;
                                  return (
                                    <p style={{ marginBottom: 6, fontSize: 11.5, color: 'var(--text-muted, #6b5a55)' }} data-testid="review-sub-ratings">
                                      {chips.map((c, i) => <span key={c.label}>{i > 0 ? ' · ' : ''}{c.label} {c.v}/5</span>)}
                                    </p>
                                  );
                                })()}
                                {r.isVerifiedStay && (
                                  <span className="pp-review-verified" style={{ marginBottom: 10 }}>
                                    <PpCheckIcon size={10} /> {t('propertyDetails.verifiedStay')}
                                  </span>
                                )}
                                <div className="pp-v2-review-foot">
                                  <div
                                    className="pp-v2-review-avatar"
                                    aria-hidden="true"
                                    style={{
                                      background: PP_REVIEW_BG_COLORS[idx % PP_REVIEW_BG_COLORS.length],
                                      color: PP_REVIEW_TEXT_COLORS[idx % PP_REVIEW_TEXT_COLORS.length],
                                    }}
                                  >
                                    {(r.guestName ?? 'G').charAt(0).toUpperCase()}
                                  </div>
                                  <div>
                                    <div className="pp-v2-review-name">{r.guestName ?? t('propertyDetails.guestCapital')}</div>
                                    <div className="pp-v2-review-date">
                                      {formatDate(new Date(r.createdAt), { month: 'long', year: 'numeric' })}
                                    </div>
                                    <ReviewLocaleChip locale={r.locale} />
                                  </div>
                                </div>
                                {r.hostResponse && (
                                  <div className="pp-review-host-resp" style={{ marginTop: 10 }}>
                                    <div className="pp-review-host-resp-label" data-testid="review-host-response-label">
                                      {t('propertyDetails.hostResponse')}
                                      {r.hostResponseAt && !Number.isNaN(new Date(r.hostResponseAt).getTime())
                                        ? ` · ${formatDate(new Date(r.hostResponseAt), { month: 'short', year: 'numeric' })}`
                                        : ''}
                                    </div>
                                    <p>{r.hostResponse}</p>
                                  </div>
                                )}
                              </article>
                            ))}
                          </div>
                          {ppFilteredSortedReviews.length > 6 && (
                            <button
                              type="button"
                              onClick={() => setShowAllReviews((s) => !s)}
                              className="pp-prose-more"
                              style={{ marginTop: 16 }}
                              aria-expanded={showAllReviews}
                            >
                              {showAllReviews
                                ? t('propertyDetails.showFewerReviews')
                                : t('propertyDetails.viewAllReviews', { count: ppFilteredSortedReviews.length })}
                              <PpChevronDown size={14} />
                            </button>
                          )}
                          </>
                          ) : (
                            <p data-testid="reviews-empty-filter" style={{ fontSize: 14, color: 'var(--text-muted, #6b5a55)', fontStyle: 'italic' }}>
                              {reviewKeyword.trim() || reviewTopic ? t('propertyDetails.noReviewsMatchSearch') : t('propertyDetails.noStarReviewsYet', { stars: reviewStarFilter ?? 0 })}{' '}
                              <button
                                type="button"
                                onClick={() => { setReviewStarFilter(null); setReviewKeyword(''); setReviewTopic(null); }}
                                className="pp-prose-more"
                                style={{ display: 'inline' }}
                              >
                                {t('propertyDetails.clearFilter')}
                              </button>
                            </p>
                          )}
                        </>
                      ) : (
                        <p style={{ fontSize: 14, color: 'var(--text-muted, #6b5a55)', fontStyle: 'italic' }}>
                          {t('propertyDetails.ratingsOnlyNotice')}
                        </p>
                      )}
                    </section>
                  );
                })()}

                {/* REV-046: review-QR "Guest feedback" notes, after the reviews and as a block of their own.
                    Never part of the count, average, star bars or JSON-LD above (founder ruling 2026-10-28). */}
                <GuestFeedbackSection items={guestFeedbackFromApi} />

                {/* Cancellation policy */}
                <section className="pp-section" aria-label={t('propertyDetails.cancellationPolicy')}>
                  <h2 style={{ marginBottom: 18 }}>{t('propertyDetails.ifYouNeedToCancel')}</h2>
                  <div className="pp-refund">
                    <div className="pp-refund-head">
                      <div>
                        <h3>{ppCancellationInfo.headline}</h3>
                        <p>{ppCancellationInfo.description}</p>
                      </div>
                    </div>
                    <div className="pp-timeline" role="list" hidden={ppCancellationInfo.steps.length === 0}>
                      {ppCancellationInfo.steps.map((step) => (
                        <div key={step.title} className="pp-timeline-step" role="listitem">
                          <div className="pp-tl-dot" aria-hidden="true" />
                          <h6>{step.title}</h6>
                          <p>{step.desc}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>

                {/* Things to know — v2 3-card structure */}
                <section className="pp-section" aria-label={t('propertyDetails.thingsToKnow')}>
                  <h2 style={{ marginBottom: 18 }}>{t('propertyDetails.thingsToKnow')}</h2>
                  <div className="pp-v2-knowgrid">
                    {/* Base occupancy card */}
                    <div className="pp-v2-knowcard">
                      <div className="pp-v2-knowicon"><PpV2UsersIcon /></div>
                      {/* Founder ruling 2026-10-21: plain words — this is the most guests the home sleeps. */}
                      <small>{t('propertyDetails.sleepsUpTo')}</small>
                      <strong>
                        {data.maxGuests != null && data.maxGuests > 0
                          ? (data.maxGuests === 1
                            ? t('propertyDetails.guestsCountOne', { count: data.maxGuests })
                            : t('propertyDetails.guestsCountMany', { count: data.maxGuests }))
                          : t('propertyDetails.askHost')}
                      </strong>
                      <span>
                        {data.maxGuests != null && data.maxGuests > 0
                          ? `${data.maxGuests === 1
                              ? t('propertyDetails.upToGuestsWelcomeOne', { count: data.maxGuests })
                              : t('propertyDetails.upToGuestsWelcomeMany', { count: data.maxGuests })}${(() => {
                              // GUEST-060: what the price covers, from the host's own numbers; nothing when the API sends none.
                              const facts = pickIncludedGuestFacts(publicGuestFacts, data);
                              const line = describeIncludedGuests(facts.includedGuests, facts.extraGuestRate, data.maxGuests, (n) => formatCurrency(n, { maximumFractionDigits: 0 }), facts.priceChangesWithGuests);
                              return line ? ` ${line}.` : '';
                            })()}`
                          : t('propertyDetails.contactHostOccupancy')}
                      </span>
                    </div>
                    {/* Check-in card — DESIGN-031: same source as About; never invent "Confirmed after booking" */}
                    <div className="pp-v2-knowcard" data-testid="property-check-in-card">
                      <div className="pp-v2-knowicon"><PpV2ClockInIcon /></div>
                      <small>{t('searchPage.checkIn')}</small>
                      <strong data-testid={resolvedCheckInTime ? 'property-check-in-time' : 'property-check-in-pending'}>
                        {resolvedCheckInTime ?? ppStandardStayTimes?.checkIn ?? t('propertyDetails.askHost')}
                      </strong>
                      {resolvedCheckInTime ? (
                        <span>{t('propertyDetails.earlyCheckInNote')}</span>
                      ) : ppStandardStayTimes ? (
                        <span>{t('propertyDetails.standardCheckInNote')}</span>
                      ) : (
                        <span>{t('propertyDetails.hostWillConfirmCheckIn')}</span>
                      )}
                    </div>
                    {/* Check-out card */}
                    <div className="pp-v2-knowcard">
                      <div className="pp-v2-knowicon"><PpV2ClockOutIcon /></div>
                      <small>{t('searchPage.checkOut')}</small>
                      <strong data-testid={resolvedCheckOutTime ? 'property-check-out-time' : 'property-check-out-pending'}>
                        {resolvedCheckOutTime ?? ppStandardStayTimes?.checkOut ?? '12:00 PM'}
                      </strong>
                      {resolvedCheckOutTime ? (
                        <span>{t('propertyDetails.lateCheckOutNote')}</span>
                      ) : ppStandardStayTimes ? (
                        <span>{t('propertyDetails.standardCheckOutNote')}</span>
                      ) : (
                        <span>{t('propertyDetails.standardCheckOutFallbackNote')}</span>
                      )}
                    </div>
                  </div>
                </section>

                {/* MKT-098: Verified nearby transit & landmark distances */}
                <PropertyNearbyLandmarks
                  landmarks={(data as unknown as { nearbyLandmarks?: NearbyLandmarkItem[] | null })?.nearbyLandmarks}
                />

                {/* MKT-099 & MKT-100: Spoken languages & Guest Safety disclosures */}
                <PropertySafetyAndLanguages
                  spokenLanguages={(data as unknown as { spokenLanguages?: string[] | null })?.spokenLanguages}
                  safetyDisclosures={(data as unknown as { safetyDisclosures?: SafetyDisclosures | null })?.safetyDisclosures}
                />

                {/* Similar stays */}
                {(() => {
                  const s = similarFromApi;
                  if (s?.loading) return (
                    <section className="pp-section" aria-label={t('propertyDetails.similarStays')}>
                      <div className="pp-section-head"><h2>{t('propertyDetails.similarStays')}</h2></div>
                      <div style={{ height: 120, borderRadius: 16, background: '#f0ddd0' }} />
                    </section>
                  );
                  if (!s || !Array.isArray(s.items) || s.items.length === 0) return null;
                  const urlGuestCount = Number(searchParams.get('guests')) || ((Number(searchParams.get('adults')) || 0) + (Number(searchParams.get('children')) || 0));
                  const targetPartyGuests = urlGuestCount > 0 ? urlGuestCount : booking?.guests;
                  const similarItems = selectSimilarStaysForParty(keepSimilarStaysInSameCity(s.items, data.city), targetPartyGuests, 3);
                  if (similarItems.length === 0) return null;
                  return (
                    <section className="pp-section" aria-label={t('propertyDetails.similarStays')}>
                      <div className="pp-section-head"><h2>{t('propertyDetails.similarStays')}</h2></div>
                      <div className="pp-similar-grid">
                        {similarItems.map((it: any) => {
                          const id = Number(it.id);
                          const rawName = String(it.name ?? it.propertyName ?? `Listing ${it.id}`);
                          const name = getListingDisplayName(id, rawName);
                          // TASK-102647: this card used to render it.coverPhotoUrl / photoUrls[0]
                          // straight from the API — a raw atlashomestorage.blob.core.windows.net
                          // URL with no allowlist check and no /img transform, unlike the gallery
                          // above (TASK-8216). Sanitize + route through the same transform helper.
                          const rawImg = sanitizeGuestImageUrl(
                            (it.coverPhotoUrl as string | undefined) ?? (Array.isArray(it.photoUrls) ? it.photoUrls[0] : undefined),
                          );
                          const img = rawImg ? toTransformedGuestImageUrl(rawImg, 480) : undefined;
                          const imgSrcSet = rawImg ? buildGuestImageSrcSet(rawImg, GUEST_IMAGE_SRCSET_WIDTHS) : undefined;
                          const basePath = buildHomeUnitPath(resolveSimilarStaySlug(it), id);
                          // MKT-113: a marketplace card for another host's home links to that host's tenant.
                          const cardTenantSlug = isMarketplaceSurface && typeof it.tenantSlug === 'string' && it.tenantSlug.trim() ? it.tenantSlug.trim() : tenantSlugFromUrl;
                          const path = buildSimilarStayHref(basePath, cardTenantSlug, searchParams);
                          const meta = extractSimilarStayMeta(it);
                          return (
                            <Link
                              key={String(it.id)}
                              to={path}
                              data-testid="similar-stay-card"
                              style={{ display: 'block', borderRadius: 16, border: '1px solid var(--border-subtle, #f0ddd0)', overflow: 'hidden', textDecoration: 'none', background: '#fff' }}
                            >
                              {img && (
                                <img
                                  src={img}
                                  srcSet={imgSrcSet}
                                  sizes="(max-width: 640px) 50vw, 200px"
                                  alt={name}
                                  style={{ width: '100%', height: 140, objectFit: 'cover' }}
                                  loading="lazy"
                                  decoding="async"
                                  width={300}
                                  height={140}
                                />
                              )}
                              <div style={{ padding: '12px 14px' }}>
                                <p style={{ fontWeight: 600, color: 'var(--text-primary, #4a3535)', fontSize: 14, margin: '0 0 4px' }}>{name}</p>
                                {it.propertyAddress && (
                                  <p style={{ fontSize: 12.5, color: 'var(--text-muted, #6b5a55)', margin: '0 0 6px' }}>{String(it.propertyAddress).slice(0, 60)}</p>
                                )}
                                {(meta.maxGuests != null || meta.rating != null) && (
                                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-muted, #6b5a55)', marginBottom: 6 }}>
                                    {meta.maxGuests != null && (
                                      <span data-testid="similar-stay-guests">
                                        {meta.maxGuests === 1
                                          ? t('propertyDetails.upToGuestsOne', { count: meta.maxGuests })
                                          : t('propertyDetails.upToGuestsMany', { count: meta.maxGuests })}
                                      </span>
                                    )}
                                    {meta.maxGuests != null && meta.rating != null && <span aria-hidden="true">·</span>}
                                    {meta.rating != null && (
                                      <span data-testid="similar-stay-rating" style={{ fontWeight: 600, color: 'var(--text-primary, #4a3535)' }}>
                                        ★ {meta.rating.toFixed(1)}{meta.reviewCount != null ? ` (${meta.reviewCount})` : ''}
                                      </span>
                                    )}
                                  </div>
                                )}
                                <p data-testid="similar-stay-price-hint" style={{ fontWeight: 700, color: 'var(--text-primary, #4a3535)', fontSize: 13.5, margin: 0 }}>
                                  {t('homeLocations.seePriceForDates')}
                                </p>
                              </div>
                            </Link>
                          );
                        })}
                      </div>
                    </section>
                  );
                })()}

                {/* MKT-131 / MKT-133 / MKT-134 / MKT-135: Host reply-speed, included perks & neighborhood walkability */}
                <div className="mt-4">
                  <MarketplaceWave20Badges
                    replySpeedBadge={wave20ReplySpeedBadge}
                    includedPerks={wave20IncludedPerks}
                    vibeTags={wave20Neighborhood?.vibeTags ?? []}
                    walkabilitySummary={wave20Neighborhood?.walkabilitySummary ?? null}
                  />
                </div>

                {/* TASK-102117: Explore the Neighborhood — categorized accordion over
                    the listing's own `property_nearplaces` strings (distances render
                    only when embedded in the source entry; section omitted when empty). */}
                <LocalGuideAccordion places={data.property_nearplaces} />

                <SellerDetailsBlock listingId={Number(resolvedListingId ?? data.listingId)} />

                {Number(resolvedListingId ?? data.listingId) > 0 && (
                    <PropertyQaSection
                        listingId={Number(resolvedListingId ?? data.listingId)}
                        tenantSlug={tenantSlugFromUrl ?? undefined}
                    />
                )}

              </div>
              {/* ===== END LEFT COLUMN ===== */}

              {/* ===== RIGHT COLUMN — sticky booking ===== */}
              <aside className="pp-booking-col" aria-label={t('propertyDetails.bookingAria')}>
                {!ppIsBookable ? (
                  <div
                    className="pp-draft-notice"
                    data-testid="draft-booking-notice"
                    aria-label={t('propertyDetails.notYetBookableAria')}
                    style={{
                      border: '1px solid var(--border-subtle, #f0ddd0)',
                      borderRadius: 12,
                      padding: '20px 18px',
                      background: 'var(--bg-muted, #f5ebe0)',
                      color: 'var(--text-muted, #6b5a55)',
                      textAlign: 'center',
                      opacity: 0.85,
                    }}
                  >
                    <div style={{ fontWeight: 600, color: 'var(--text-primary, #4a3535)', marginBottom: 6 }}>
                      {t('propertyDetails.notYetBookableTitle')}
                    </div>
                    <div style={{ fontSize: 13 }}>
                      {t('propertyDetails.notYetBookableBody')}
                    </div>
                  </div>
                ) : (
                  <>
                    <Suspense fallback={<SkeletonCard />}>
                      <UnitBookingWidget
                        listingId={resolvedListingId ?? undefined}
                        propertyId={listingPropertyId ?? undefined}
                        listingName={getListingDisplayName(data.id ?? data.listingId, data.property_name) || 'This property'}
                        timezoneId={data.timezoneId}
                        coverPhotoUrl={primaryImage}
                        maxGuests={data.effectiveMaxGuests ?? data.maxGuests}
                        effectiveMaxGuests={data.effectiveMaxGuests ?? data.maxGuests ?? null}
                        isDorm={data.isDorm ?? null}
                        maxAdults={data.maxAdults ?? null}
                        maxChildren={data.maxChildren ?? null}
                        infantsCountTowardGuestLimit={Boolean(data.infantsCountTowardGuestLimit)}
                        cotAvailable={Boolean(data.cotAvailable)}
                        cotTotalOwned={data.cotTotalOwned ?? 0}
                        cotOptionalFeeInr={data.cotOptionalFeeInr ?? null}
                        propertySlug={propertySlug}
                        unitSlug={unitSlugParam}
                        // TASK-102485: tell the widget the listing lookup FAILED (vs still
                        // resolving) so that with listingId undefined it fail-closes with the
                        // availability error + retry UI instead of an all-available calendar.
                        lookupFailed={!resolvedListingId && !isListingLookupPending && listingLookupError != null}
                        reviewRating={ppHasApiReviews && ppCombinedReviewCount > 0 ? ppCombinedAverageRating : undefined}
                        reviewCount={ppHasApiReviews && ppCombinedReviewCount > 0 ? ppCombinedReviewCount : undefined}
                        minStayNights={
                          data.minStay != null && Number.isFinite(data.minStay) && data.minStay > 0
                            ? data.minStay
                            : 1
                        }
                        cancellationTier={data.cancellationTier ?? null}
                        cancellationWindowHours={data.cancellationWindowHours ?? null}
                        graceHours={data.graceHours ?? null}
                        accommodationType={data.accommodationType ?? null}
                        dormGenderPolicy={data.dormGenderPolicy ?? null}
                        dormBedCount={data.dormBedCount ?? null}
                        allowGuestBunkSelection={data.allowGuestBunkSelection}
                        lowerBunkSurchargePerNight={data.lowerBunkSurchargePerNight ?? null}
                        wholeRoomListingId={data.wholeRoomListingId ?? null}
                        wholeRoomName={data.wholeRoomName ?? null}
                        wholeRoomNightlyRate={data.wholeRoomNightlyRate ?? null}
                        isHostelWholeRoomParent={Boolean(data.isHostelWholeRoomParent)}
                        isParentCluster={data.isParentCluster ?? (data.clusterRole ? data.clusterRole.toUpperCase() === 'PARENT' : undefined)}
                        clusterRole={data.clusterRole ?? null}
                        clusterId={data.clusterId ?? null}
                        securityDepositAmount={data.securityDepositAmount ?? null}
                        includedGuests={pickIncludedGuestFacts(publicGuestFacts, data).includedGuests}
                        extraGuestRate={pickIncludedGuestFacts(publicGuestFacts, data).extraGuestRate}
                        priceChangesWithGuests={pickIncludedGuestFacts(publicGuestFacts, data).priceChangesWithGuests ?? null}
                        hasSmallPartyPricing={Boolean(data.hasSmallPartyPricing || (data as unknown as { occupancyPricingEnabled?: boolean }).occupancyPricingEnabled)}
                        onStickySummaryChange={setStickyBookingSummary}
                        tenantContext={effectiveTenantCtx}
                        messageHost={messageHost}
                        paidOnAtlastays={ppPaidOnAtlastays}
                      />
                      {resolvedListingId != null && !messageHost && (
                        <DayUseBookingCard
                          listingId={resolvedListingId}
                          listingName={getListingDisplayName(data.id ?? data.listingId, data.property_name) || 'This property'}
                        />
                      )}
                    </Suspense>

                  </>
                )}

                {/* Trust band — consolidates legitimacy, cancellation & payment
                    (DESIGN-003). Absorbs the former standalone verified pill.
                    Each row degrades gracefully on missing data. */}
                <div className="pp-trust" data-testid="property-trust-band" aria-label={t('propertyDetails.bookingTrustAria')}>
                  <div className="pp-trust-row">
                    <ShieldCheck className="pp-trust-ic" size={18} aria-hidden="true" />
                    <div>
                      <div className="pp-trust-t">
                        {ppHasOnlinePayment ? t('propertyDetails.instantBook') : t('propertyDetails.hostConfirmedBooking')}
                      </div>
                    </div>
                  </div>
                  <div className="pp-trust-row">
                    <CalendarClock className="pp-trust-ic" size={18} aria-hidden="true" />
                    <div>
                      {/* GUEST-048: headline only here; the full policy sentence is printed once, under "Things to know", and the booking box carries the date-specific line. */}
                      <div className="pp-trust-t">{ppCancellationInfo.headline}</div>
                    </div>
                  </div>
                  <div className="pp-trust-row">
                    <CreditCard className="pp-trust-ic" size={18} aria-hidden="true" />
                    <div>
                      <div className="pp-trust-t">
                        {ppPaidOnAtlastays ? t('checkout.securePayment') : t('propertyDetails.directBookingNoOtaFees')}
                      </div>
                      <div className="pp-trust-s">
                        {ppPaidOnAtlastays
                          ? t('propertyDetails.payOnAtlastays', { site: 'atlastays.com' })
                          : ppHasRazorpayPayment
                          ? t('propertyDetails.payHostOnlineSub')
                          : ppHasDirectUpiQr
                          ? t('propertyDetails.payHostDirectUpiSub')
                          : t('propertyDetails.payHostOfflineSub')}
                      </div>
                    </div>
                  </div>
                </div>

                {/* WhatsApp CTA (sidebar) — TASK-2873: draft listings are question-only, not book-via-WhatsApp.
                    Guard: only render when ppHasHostPhone — never show a recipient-less wa.me link on a
                    white-label tenant with no configured number (cross-tenant data leak). */}
                {ppHasHostPhone && (
                  <div style={{ marginTop: 12 }}>
                    {!ppIsBookable ? (
                      <>
                        <p className="pp-host-sub" style={{ marginBottom: 8 }}>
                          {t('propertyDetails.draftAskNote')}
                        </p>
                        <a
                          href={ppWaAskUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="pp-btn pp-btn-whatsapp pp-btn-block"
                          data-testid="draft-listing-ask-host-sidebar"
                          aria-label={t('propertyDetails.askAboutWhatsappAria', { name: data.property_name })}
                        >
                          <PpWhatsAppIcon size={16} />
                          {t('propertyDetails.askAQuestion')}
                        </a>
                      </>
                    ) : (
                      <a
                        href={ppWaBookingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="pp-btn pp-btn-whatsapp pp-btn-block"
                        data-testid="chat-with-host-btn"
                        aria-label={t('propertyDetails.chatHostWhatsappAria', { name: data.property_name })}
                        onClick={() => trackEvent('whatsapp_cta_click', { listingId: resolvedListingId })}
                      >
                        <PpWhatsAppIcon size={16} />
                        {t('propertyDetails.chatWithHost')}
                      </a>
                    )}
                  </div>
                )}

                {/* NOTIF-142: Price-drop alert control directly on the listing page where guests look at dates */}
                {(resolvedListingId ?? data.listingId ?? data.id) ? (
                  <div className="mt-3" data-testid="listing-price-drop-alert-slot">
                    <PriceDropAlertControl
                      listingId={Number(resolvedListingId ?? data.listingId ?? data.id)}
                      listingName={getListingDisplayName(data.id ?? data.listingId, data.property_name) || 'This stay'}
                      nightlyRateInr={ppStickyNightly && ppStickyNightly > 0 ? ppStickyNightly : Number((data as { pricePerNight?: number; baseNightlyRate?: number }).pricePerNight ?? (data as { baseNightlyRate?: number }).baseNightlyRate ?? 0)}
                      maxGuests={(data.effectiveMaxGuests ?? data.maxGuests) || undefined}
                    />
                  </div>
                ) : null}

                {/* GUEST-079: "Booking for a group?" and "Send me a quote" triggers */}
                <GuestGroupAndQuoteForms
                  listingId={resolvedListingId ?? data.listingId ?? data.id ?? null}
                  listingName={getListingDisplayName(data.id ?? data.listingId, data.property_name)}
                  defaultCity={data.property_location || data.property_name}
                  tenantSlug={effectiveTenantCtx?.slug ?? tenantSlugFromUrl ?? null}
                  showGroupTrigger
                  showQuoteTrigger
                />

                {/* Availability Calendar */}
                {resolvedListingId && (
                  <Suspense fallback={
                    <div style={{ borderRadius: 12, border: '1px solid #f0ddd0', background: '#f9f5f0', height: 256, marginTop: 16 }} />
                  }>
                    <AvailabilityCalendar
                      listingId={resolvedListingId}
                      onDateSelect={(ymd) => {
                        const ev = new CustomEvent('atlas:set-checkin', { detail: ymd });
                        window.dispatchEvent(ev);
                      }}
                    />
                  </Suspense>
                )}

                {showAvailabilityPlaceholder && (
                  <div data-testid="availability-lookup-fallback" style={{ borderRadius: 18, border: '1px solid #f0ddd0', background: '#fff', padding: 24, marginTop: 16 }}>
                    <h3 style={{ fontSize: 18, fontWeight: 600, color: '#4a3535', marginBottom: 8 }}>{t('propertyDetails.checkAvailabilityTitle')}</h3>
                    <p style={{ fontSize: 14, color: 'var(--text-muted, #6b5a55)', marginBottom: 16 }}>
                      {t('propertyDetails.availabilityCheckUnavailable')}
                    </p>
                    <Button
                      variant="primary"
                      fullWidth
                      onClick={() => window.location.reload()}
                      disabled={isListingLookupPending}
                    >
                      {isListingLookupPending ? t('propertyDetails.loadingLabel') : t('propertyDetails.tryAgainTitleCase')}
                    </Button>
                  </div>
                )}
              </aside>

            </div>
            {/* ===== END pp-main ===== */}

            {/* Tourism registration row */}
            {ppShowRegRow && (
              <div className="pp-reg-row" aria-label={t('propertyDetails.operatorRegAria')}>
                <b>{t('propertyDetails.registeredOperator')}</b>{' '}
                {ppTenantOverrides.gstin && (
                  <>{t('propertyDetails.gstinLabel')} <code>{ppTenantOverrides.gstin}</code>{' '}</>
                )}
                {ppTenantOverrides.tourismRegNumbers?.map((reg) => (
                  <span key={reg}>· {t('propertyDetails.tourismRegLabel')} <code>{reg}</code>{' '}</span>
                ))}
                · {ppBrandName}
              </div>
            )}

            {/* GUEST-198: In-flow DPDP cookie consent slot at the bottom of listing detail — never floats over hero photo or sticky Reserve / Host / WhatsApp CTAs */}
            <div className="pp-privacy-slot" data-testid="listing-inline-cookie-consent">
              <CookieConsentBanner inline />
            </div>

          </div>
          {/* ===== END pp-shell ===== */}

          {/* Mobile sticky CTA — TASK-5192: any non-bookable status (Draft/Archived/Unlisted)
              shows a notice instead of price + Reserve (sidebar already uses ppIsBookable).
              hostWhatsAppUrl: on phone the bar's Chat chooser keeps the HOST reachable (same number
              and message as the desktop host WhatsApp bubble below; empty = no host number). */}
          <PropertyMobileStickyBar
            bookable={ppIsBookable}
            nightlyFallback={ppStickyNightly}
            nightlyIsSynthetic={false}
            nightlyPending={ppStickyNightlyPending}
            summary={stickyBookingSummary}
            primaryLabel={
              messageHost
                ? t(messageHost.whatsappDigits || messageHost.phoneDigits ? 'checkout.messageTheHost' : 'checkout.notTakingOnlineBookings')
                : undefined
            }
            onReserveClick={() => {
              const widget = document.querySelector('[data-testid="guest-booking-form"]');
              widget?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }}
            hostWhatsAppUrl={buildListingWhatsAppUrl(
              ppHostPhone,
              getListingDisplayName(data.id ?? data.listingId, data.property_name) || 'This property',
              ppBrandName,
            )}
            listingId={resolvedListingId ?? data.listingId ?? null}
          />

        </div>
        {/* ===== END pp-root ===== */}

        {/* Amenities Modal — preserved from original */}
        {showAmenitiesModal && (
          <div
            ref={amenitiesModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={amenitiesModalTitleId}
            className="fixed inset-0 bg-[color:color-mix(in_srgb,var(--text-primary)_70%,transparent)] backdrop-blur-[2px] z-[var(--z-modal-scrim,90)] flex items-center justify-center p-4"
          >
            <div className="bg-bg-surface rounded-lg max-w-3xl w-full max-h-[90vh] overflow-hidden flex flex-col border border-border-subtle">
              <div className="flex items-center justify-between p-6 border-b border-border-subtle">
                <h3 id={amenitiesModalTitleId} className="text-xl sm:text-2xl font-semibold text-text-primary">{t('propertyDetails.allAmenities')}</h3>
                <button
                  onClick={() => setShowAmenitiesModal(false)}
                  aria-label={t('propertyDetails.closeLabel')}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center p-2 hover:bg-bg-muted rounded-full transition"
                >
                  <X className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
                </button>
              </div>
              <div className="overflow-y-auto p-6" role="region" aria-label={t('propertyDetails.allAmenitiesListAria')} tabIndex={0}>
                {/* TASK-8231 a11y fix: role="list" must sit directly on the element whose
                    children are role="listitem" (axe aria-required-children). The outer
                    wrapper spans multiple categories, each with its own heading + grid, so
                    it no longer claims to be a list itself — each grid below does instead. */}
                <div className="flex flex-col gap-8">
                  {(() => {
                    if (data.amenityCodes && data.amenityCodes.length > 0) {
                      const groups: Record<string, string[]> = {};
                      data.amenityCodes.forEach((code) => {
                        const cat = amenityCategoryMaster.get(code.toLowerCase()) || 'General';
                        if (!groups[cat]) groups[cat] = [];
                        groups[cat].push(code);
                      });
                      return Object.entries(groups).map(([cat, codes]) => (
                        <div key={cat}>
                          <h4 className="text-lg font-medium text-text-primary mb-4">{cat}</h4>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6" role="list">
                            {codes.map((code) => {
                              const label = resolvePropertyAmenityLabel(code, amenityMaster);
                              return (
                                <div key={code} className="flex items-center gap-3 sm:gap-4" role="listitem">
                                  <span className="text-xl sm:text-2xl text-text-primary" aria-hidden="true">
                                    {renderIconForCode(code)}
                                  </span>
                                  <span className="text-text-primary text-sm sm:text-base">{label}</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ));
                    }
                    return (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6" role="list">
                        {(data.property_amenities || []).map((amenity, idx) => {
                          const icon = amenity?.amenities_icon || '';
                          const displayName = icon ? formatAmenityName(icon) : 'Amenity';
                          return (
                            <div key={`amenity-${idx}-${displayName}`} className="flex items-center gap-3 sm:gap-4" role="listitem">
                              <span className="text-xl sm:text-2xl text-text-primary" aria-hidden="true">
                                {renderIcon(icon) || '•'}
                              </span>
                              <span className="text-text-primary text-sm sm:text-base">{displayName}</span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              </div>
              <div className="p-6 border-t border-border-subtle">
                <Button onClick={() => setShowAmenitiesModal(false)} fullWidth variant="secondary">{t('propertyDetails.closeLabel')}</Button>
              </div>
            </div>
          </div>
        )}

        {/* TASK-1728 / TASK-10298986: Guest Assistant FAQ widget with target tenant scoping */}
        <Suspense fallback={null}>
          <GuestAssistant
            listingId={resolvedListingId ?? data.listingId ?? null}
            tenantSlug={effectiveTenantCtx?.slug ?? tenantSlugFromUrl ?? null}
            tenantId={effectiveTenantCtx?.id ?? (data as { tenantId?: number | null })?.tenantId ?? null}
          />
        </Suspense>

        {/* TASK-102116: floating "Chat with Host on WhatsApp" bubble with pre-filled
            room query. Phone comes from the listing/tenant data already on this page
            (ppHostPhone) — the bubble hides itself when no host number is available. */}
        <ListingWhatsAppFloat
          listingName={getListingDisplayName(data.id ?? data.listingId, data.property_name) || 'This property'}
          phoneDigits={ppHostPhone}
          brandName={ppBrandName}
          listingId={resolvedListingId ?? data.listingId ?? null}
        />

        {/* MKT-068: On-site pre-booking Q&A drawer (opened from inline Ask the host button in header actions) */}
        {(isMarketplaceMode() || isMarketplaceHostname() || (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('brand')?.toLowerCase() === 'atlastays')) && (
          <AskHostThreadDrawer
            open={askHostOpen}
            onClose={() => setAskHostOpen(false)}
            listingId={resolvedListingId ?? data.listingId ?? data.id ?? 0}
            listingTitle={getListingDisplayName(data.id ?? data.listingId, data.property_name) || 'This property'}
            hostName={data.hostName || ppBrandName || 'the host'}
            tenantSlug={effectiveTenantCtx?.slug ?? tenantSlugFromUrl ?? undefined}
            checkIn={typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('checkIn') : null}
            checkOut={typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('checkOut') : null}
            guests={typeof window !== 'undefined' ? Number(new URLSearchParams(window.location.search).get('guests')) || null : null}
          />
        )}
        </>
    );
};

export default PropertyDetails;
