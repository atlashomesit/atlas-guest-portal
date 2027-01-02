import { feePercent, feeAmount } from "../../utils/paymentFeeCopy";
import { formatPackageItemBasis } from '@/utils/packageBasisLabel';

import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { forgetSavedDayEvent } from '@/utils/savedDayEvent';
import { addDays, differenceInCalendarDays, format, startOfMonth } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import { getNetworkErrorMessage } from './unitBookingPaymentOrderErrors';
import {
  formatAdultsChildrenLimitLabel,
  parseOptionalNonNegativeInt,
  parseOptionalPositiveInt,
} from '@/utils/guestLimits';
import { ReserveWhatsAppHandoff } from './ReserveWhatsAppHandoff';
import { buildReserveWhatsAppUrl } from './reserveHandoffLink';
import { Button } from '@/components/ui/Button';
import { preloadGuestRouteNow, scheduleGuestRoutePreload } from '@/router/routePrefetch';
import { type AtlasDateRangePickerValue } from '@/components/date/AtlasDateRangePicker';
import { AtlasBookingCalendar } from './AtlasBookingCalendar';
import { useBooking } from '@/contexts/BookingContext';
import { hasRuntimeConfig } from '@/runtime-config';
import ErrorBanner from '@/components/ErrorBanner';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { dedupedAvailabilityCalendarFetch } from '@/api/availabilityCalendarClient';
// CALENDAR basis throughout this widget — see the header comment in utils/date.ts. Every
// Date held in widget state (today, dateRange, shownDate, availabilityRange) is a
// local-midnight civil date, matching the cells AtlasBookingCalendar hands to disabledDay.
// Instants are converted at the boundary with getIstCalendarDate and never leak inward.
import {
  getIstCalendarDate,
  istInstantFromCalendarDate,
  startOfCalendarDay,
  toCalendarISO,
} from '@/utils/date';
import { calculateNights, formatDateInTimezone, formatIsoDateInTimezone } from '@/utils/dateHelpers';
import {
  type CancellationTier,
  describeRatePlanCancellation,
  resolveFreeCancellationTrustCopy,
} from '@/utils/cancellationPolicy';
import { describeIncludedGuests } from '@/utils/includedGuests';
import { doesRangeIntersectBlocked } from '@/utils/dateRange';
import { normalizePromoCodeSubmit } from '@/utils/promoCodeInput';
import { rememberLinkPromo } from '@/utils/linkPromo';
import { captureDirectLeadAttribution, resolveDirectLeadSrc } from '@/utils/directLeadAttribution';
import { formatCurrency } from '@/utils/formatting';
import { isPricingNotConfiguredError } from '@/utils/pricingNotConfigured';
import { isSmallParty, SMALL_PARTY_HINT_DEFAULT } from '@/utils/smallParty';
import { FeeInfoTip } from '@/components/ui/FeeInfoTip';
import { useDailyPricingSummary } from '@/hooks/useDailyPricingSummary';
import DirectSavingRow from '@/components/pricing/DirectSavingRow';
import { mayShowStruckPrice } from '@/tenant/struckPrice';
import PricingTierDisplay, { isInternalOrDefaultRatePlanName } from '@/components/pricing/PricingTierDisplay';
import { directDiscountFigure, directPriceDisplay, plainMealLabel } from '@/utils/directBookingPrice';
import {
  fetchCalendarPricing,
  fetchGuestPriceBreakdown,
  fetchPublicListingRatePlans,
  includedLongStaySavingsAmount,
  netChargeableRoomFare,
  type GuestPriceBreakdown,
  type PublicListingRatePlanDto,
  type RatePlanPackageDto,
} from '@/api/pricingClient';
import { fetchAvailabilityRatesForMonths } from '@/api/availabilityRatesClient';
import { fetchListingCotAvailability, fetchPublicListings, type PublicCotAvailability } from '@/api/listingClient';
import { useListingPhotosFromApi } from '@/contexts/ListingPhotosContext';
import OptimizedImage from '@/components/ui/OptimizedImage';
import FomoBar from '@/components/FomoBar';
import BookDirectPerks from '@/components/trust/BookDirectPerks';
import { useTranslation } from '@/i18n';
import ParentChildCrossSellBanner, { isParentListing, type ChildRoomPreview } from '../cluster/ParentChildCrossSellBanner';
import MultiRoomDrawer, { getRoomFreeCapacity } from './MultiRoomDrawer';
import { PartyTooBigNote } from './PartyTooBigNote';
import { getWhatsAppLink, hasHostContact } from '@/config/contact';
import { splitDormBeds, splitPartyAcrossRooms } from '@/utils/splitParty';
import { useMultiRoomQuotes, type RoomQuoteRequest } from './useMultiRoomQuotes';
import { allocateChildrenAcrossMultiRooms, createMultiRoomOrder, fetchMultiRoomOptions, type MultiRoomOption, type MultiRoomOptionsResponse } from '@/api/multiRoomClient';
import { fetchClusterChildrenAvailability, type ClusterChildrenAvailability } from '@/api/clusterChildrenClient';
import { fetchSisterAvailability, type SisterPartyParams, type SisterSpillover } from '@/api/sisterAvailabilityClient';
import SisterPropertySpillover from './SisterPropertySpillover';
import {
  PrivatePromoAndBlendedStayCard,
  type BlendedNightLine,
  type PublicRatePlanOffer,
} from './PrivatePromoAndBlendedStayCard';
import RatePlanBadgesWave9 from './RatePlanBadgesWave9';
import DaytimeEventSurchargeCard from './DaytimeEventSurchargeCard';
import { fetchUpgradeWaterfallOffer, type PublicUpgradeWaterfallOffer } from '@/api/upgradeWaterfallClient';
import { UpgradeWaterfallBanner, resolveUpgradeWaterfallDateAlert } from './UpgradeWaterfallBanner';
import HostelDormBadge from '../hostel/HostelDormBadge';
import { DormNightlyGenderSchedule, type DormNightGenderSlot } from '../hostel/DormNightlyGenderSchedule';
import BunkPreferenceSelector, { type BunkPositionPreference } from '../booking/BunkPreferenceSelector';
import RoomChoiceSelector from '../booking/RoomChoiceSelector';
import {
  bedsLeftForNights,
  evaluateFlexibleDormSelection,
  isHostelDormType,
  type DormGenderKind,
  type DormGenderPolicy,
  type FlexibleDormNightLock,
} from '@/utils/dormListing';
import { guestCapacityHint, guestCapacityMismatchMessage } from '@/utils/guestCapacityHint';
import { track } from '@/lib/events'; // TASK-1480
import { getCurrentOriginHost } from '@/lib/originHost'; // GUEST-166
import { trackEvent } from '@/utils/analytics';
import { hasDirectUpiQrRail, hasOnlinePaymentRail, hasRazorpayRail } from '@/tenant/paymentRail';
import type { MessageHostContact } from '@/tenant/messageHost';
import { getTenantContext, type TenantInfo } from '@/tenant/tenantContext';
import { isMarketplaceHostname, isMarketplaceMode } from '@/tenant/tenantResolver';
import DirectBookingTrustCallout from '@/components/booking/DirectBookingTrustCallout';
import DirectVsOtaComparisonCard from '@/components/booking/DirectVsOtaComparisonCard';
import { RatePlanCancellationTimeline } from '@/components/booking/CancellationMilestoneTimeline';
import { guestErrorText } from '@/utils/serverReason';
import {
  accommodationGstLineAmount,
  accommodationGstSlabPercentForChargedRate,
} from '@/utils/guestPriceEstimate';

declare global {
  interface Window {
    Razorpay: new (...args: unknown[]) => {
      open: (options?: unknown) => void;
      on: (event: string, handler: (r: unknown) => void) => void;
    };
  }
}

export interface UnitBookingWidgetProps {
  listingId?: string | number;
  propertyId?: string | number;
  listingName?: string;
  /** IANA timezone for date display (e.g. Asia/Kolkata). From listing/property. */
  timezoneId?: string;
  /** Cover image from listing/API (e.g. property gallery). Falls back to /listings/public cache. */
  coverPhotoUrl?: string;
  /** Maximum guests for this listing. Defaults to 16 if not provided. */
  maxGuests?: number;
  /** NEW-GCP-114: Optional per-room adult ceiling (null/undefined = bounded only by maxGuests). */
  maxAdults?: number | null;
  /** NEW-GCP-114: Optional per-room child ceiling (0 = adults-only; null/undefined = bounded by maxGuests). */
  maxChildren?: number | null;
  /** GCP-079 (F4): When true, infants count toward this room's maximum guest limit (off by default). */
  infantsCountTowardGuestLimit?: boolean;
  /** NEW-GCP-117: Baby cot/crib availability from PublicListingDto. */
  cotAvailable?: boolean;
  cotTotalOwned?: number;
  cotOptionalFeeInr?: number | null;
  /** Optional host WhatsApp/phone for payment-failure support CTA. */
  hostPhone?: string | null;
  /** TASK-2612: Property route slug — used for navigate to /book/:propertySlug/:unitSlug/details */
  propertySlug?: string;
  /** TASK-2612: Unit route slug — used for navigate to /book/:propertySlug/:unitSlug/details */
  unitSlug?: string;
  /** TASK-2623: Average rating from the listing API (e.g. 4.92). Only shown when reviewCount > 0. */
  reviewRating?: number;
  /** TASK-2623: Total review count from the listing API. 0 or undefined = hide rating row. */
  reviewCount?: number;
  /** TASK-956: minimum nights required — shown before the calendar opens. */
  minStayNights?: number;
  /** TASK-5205: when parent already has listing policy, skip fetchPublicListings scan. */
  cancellationTier?: CancellationTier | null;
  cancellationWindowHours?: number | null;
  graceHours?: number | null;
  /** DESIGN-003: live total + free-cancel deadline for the mobile sticky bar. */
  onStickySummaryChange?: (summary: BookingStickySummary) => void;
  /**
   * TASK-102485: true when the parent property-details listing lookup FAILED (settled with an
   * error and no resolved id) — as opposed to still resolving. With `listingId` undefined the
   * availability GET early-returns without ever setting `availabilityFailed`, which left the
   * empty maps reading as all-available with Reserve enabled (fail-OPEN). This prop lets the
   * widget distinguish "resolving" (pending — keep interactive) from "failed" (fail closed).
   */
  lookupFailed?: boolean;
  /** MKT-011: optional listing tenant context (used on marketplace to match listing host's bookingMode) */
  tenantContext?: TenantInfo | null;
  /** GUEST-199: set on atlastays.com when this host has not accepted the terms: no online payment, "Message the host". */
  messageHost?: MessageHostContact | null;
  /** GUEST-201 / GUEST-211: true on atlastays.com when Atlastays collects payment instead of the host directly. */
  paidOnAtlastays?: boolean;
  /** CLU-004: parent cluster indicator for child room cross-sell */
  isParentCluster?: boolean;
  clusterRole?: string | null;
  /** CLU-011: `PublicListingDto.ClusterId` - a Parent only has Children to offer when it belongs to a cluster. */
  clusterId?: number | null;
  /** GCP-138: canonical maximum guests from API (preferred over raw maxGuests). */
  effectiveMaxGuests?: number | null;
  /** GCP-138: canonical quantity-aware dorm flag from API. */
  isDorm?: boolean | null;
  accommodationType?: string | null;
  /** HSL-011: `Listing.DormGenderPolicy` from the API (HostelDorm only). Never guessed from the listing name. */
  dormGenderPolicy?: DormGenderPolicy | null;
  /** HSL-011: total beds in the dorm (`Listing.Quantity`) - the "Y" of "X of Y beds left". */
  dormBedCount?: number | null;
  /** HSL-034: `Listing.DormMinAge` from the API (e.g. 18). */
  dormMinAge?: number | null;
  /** HSL-050: optional pre-loaded night-by-night flexible gender slots for a dorm. */
  flexibleGenderSlots?: DormNightGenderSlot[];
  /** HSL-117: true when night-by-night flexible Mixed / Female-Only dorm mode is enabled. */
  flexibleGenderEnabled?: boolean;
  /** HSL-053: optional lower-bunk surcharge in INR for a hostel dorm. */
  lowerBunkFeeInr?: number;
  /** HSL-109: whether host enabled guest bunk selection on this dorm (false hides selector). */
  allowGuestBunkSelection?: boolean;
  /** HSL-109: per-bed per-night lower-bunk surcharge in INR from listing config. */
  lowerBunkSurchargePerNight?: number | null;
  /** HSL-034: Optional link to private rooms at the same property for families / under-age guests. */
  privateRoomsHref?: string | null;
  /** HSL-029: Linked whole-room private listing info for mixed dorms. */
  wholeRoomListingId?: number | null;
  wholeRoomName?: string | null;
  wholeRoomNightlyRate?: number | null;
  isHostelWholeRoomParent?: boolean;
  /** TASK-1039977 / PAY-006: listing security deposit (INR); forwarded to checkout */
  securityDepositAmount?: number | null;
  /** TASK-10299183: small-party pricing configured on listing. */
  hasSmallPartyPricing?: boolean;
  /** GUEST-060: guests the price covers and the host's extra-guest nightly rate, when the listing sends them. Display only. */
  includedGuests?: number | null;
  extraGuestRate?: number | null;
  priceChangesWithGuests?: boolean | null;
  /** Custom small-party hint text. Defaults to "Special rate available for 1-2 guests". */
  smallPartyHint?: string | null;
  /** GUEST-066: listing type label from the API (e.g. "4 BHK") for capacity mismatch hint. */
  listingType?: string | null;
  /** Server-known host GST registration flag (gates offline fallback only; server quote always wins). */
  isGstRegistered?: boolean;
}

export type BookingStickySummary = {
  hasCompleteDates: boolean;
  totalAmount: number | null;
  pricingPending: boolean;
  freeCancelUntil: string | null;
  /** DESIGN-030: selected range cannot be booked — sticky must not show a bookable total. */
  datesUnavailable?: boolean;
  /** Navigation readiness from the same state that enables the existing Reserve action. */
  canReviewBooking?: boolean;
  /** GUEST-022: selected rate plan name and meal badge for mobile sticky bar visibility. */
  ratePlanLabel?: string | null;
  mealPlanCode?: string | null;
  mealPlanLabel?: string | null;
  hasMultipleRatePlans?: boolean;
  /** TOP10-2026-10-27-01-C: "14–16 Nov · 2 guests" for the phone sticky bar (display only). */
  stayLabel?: string | null;
  /**
   * GUEST-059: the selected rate plan's own cancellation wording, so the listing's "If you need to
   * cancel" block and trust row say the same thing as the rate option the guest picked.
   */
  ratePlanCancellation?: { headline: string; nonRefundable: boolean } | null;
};

/**
 * MRP-120: Resolve guest-facing public title for a rate plan card while never leaking
 * internal staff/OTA SKU codes (e.g. "OTA-NR-10", "CORP-Q4", "Standard BAR", "Atlas101 . Double").
 */
export function resolveRatePlanPublicTitle(
  plan: Pick<PublicListingRatePlanDto, 'name' | 'publicTitle' | 'mealPlanLabel' | 'mealPlanCode'>,
): string | null {
  const raw = plan.publicTitle?.trim();
  if (!raw) return null;
  const internalName = (plan.name ?? '').trim();
  if (raw.toLowerCase() !== internalName.toLowerCase()) {
    return raw;
  }
  if (isInternalOrDefaultRatePlanName(raw)) return null;
  if (/^[A-Z0-9]+(?:[-_][A-Z0-9]+)+$/.test(raw)) return null;
  const meal = plainMealLabel(plan.mealPlanLabel || plan.mealPlanCode).trim().toLowerCase();
  if (raw.toLowerCase() === meal) return null;
  return raw;
}

/** One quiet automatic re-fetch after a real pricing failure (a dropped connection, a busy API), then the guest's own "Try again". */
const PRICING_AUTO_RETRIES = 1;
const PRICING_AUTO_RETRY_DELAY_MS = 1500;
const PRICE_TRY_AGAIN_STYLE = { background: 'transparent', color: '#c2410c', border: '1px solid #c2410c', borderRadius: 8, padding: '2px 10px', fontSize: 13, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer' } as const;

/** Detect network/connection failures (timeout, offline, ECONNREFUSED, etc.). */
/**
 * GUEST-048: the cover preview above the date fields. Until the picture has really loaded - and for good
 * when it fails - nothing is painted: the old block showed OptimizedImage's empty pink placeholder (a
 * 144px tinted box with a tiny icon) above the dates, which read as a broken element.
 */
export const BookingCoverPreview: React.FC<{ src: string; alt: string }> = ({ src, alt }) => {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const prevSrcRef = useRef(src);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  // TASK-10300104: Never reset loaded on initial mount, and sync already-cached images
  // via img.complete && img.naturalWidth > 0 so browser-cached covers never stay hidden.
  useLayoutEffect(() => {
    const img = imgRef.current ?? wrapperRef.current?.querySelector('img');
    const alreadyLoaded = Boolean(img && img.complete && img.naturalWidth > 0);
    if (prevSrcRef.current !== src) {
      prevSrcRef.current = src;
      setFailed(false);
      setLoaded(alreadyLoaded);
      return;
    }
    if (alreadyLoaded) {
      setLoaded(true);
      setFailed(false);
    }
  }, [src]);

  if (failed) return null;
  return (
    <div
      ref={wrapperRef}
      className="lv-booking-preview overflow-hidden rounded-xl border border-border-subtle mb-2"
      style={{ marginTop: 'var(--lv-preview-mt, -4px)', display: loaded ? undefined : 'none' }}
      data-testid="bw-cover-preview"
    >
      <OptimizedImage
        ref={imgRef}
        src={src}
        alt={alt}
        className="w-full h-36 sm:h-40 object-cover"
        loading="eager"
        showSkeleton={false}
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
      />
    </div>
  );
};

function isNetworkError(error: unknown): boolean {
  const err = error as { code?: string; message?: string; response?: { status?: number } };
  const msg = (err?.message ?? '').toLowerCase();
  const code = (err?.code ?? '').toLowerCase();
  if (err?.response?.status === 0 || err?.response === undefined) {
    if (msg.includes('network') || msg.includes('timeout') || msg.includes('failed to fetch')) return true;
  }
  if (code === 'econnrefused' || code === 'etimedout' || code === 'err_network' || code === 'econnreset') return true;
  if (msg.includes('econnrefused') || msg.includes('etimedout') || msg.includes('network error')) return true;
  if (err?.response?.status === 502 || err?.response?.status === 503 || err?.response?.status === 504) return true;
  return false;
}

/** Map API error to actionable guest-facing message (quote/availability/payment/duplicate/network). */
function getBookingErrorMessage(error: unknown, context: 'order' | 'verify'): string {
  if (isNetworkError(error)) return getNetworkErrorMessage();
  const status = (error as { response?: { status?: number } })?.response?.status;
  const data = (error as { response?: { data?: { message?: string } } })?.response?.data;
  const message = (typeof data?.message === 'string' ? data.message : '') || (error as Error)?.message || '';

  const lower = message.toLowerCase();
  if (lower.includes('expired') || lower.includes('quote') && (lower.includes('invalid') || lower.includes('expired'))) {
    return 'Your quote has expired. Please select dates again and complete the booking.';
  }
  if (status === 409 && (lower.includes('confirmed booking') || lower.includes('already exists'))) {
    return 'A confirmed booking already exists for these dates. Check your email for the booking confirmation.';
  }
  if (lower.includes('not available') || lower.includes('no longer available') || lower.includes('sold out') || status === 409) {
    return 'Those dates are no longer available. Please choose different dates and try again.';
  }
  if (context === 'verify') {
    if (lower.includes('already') && (lower.includes('confirm') || lower.includes('verified'))) {
      return 'This payment was already confirmed. Check your email for the booking details.';
    }
    return `Payment verification failed. ${message ? `${message}. ` : ''}Please contact support with your payment ID if you were charged.`;
  }
  if (status === 400 && (lower.includes('date') || lower.includes('availability'))) {
    return 'The selected dates are no longer available. Please pick different dates and try again.';
  }
  if (lower.includes('consent') && lower.includes('booking')) {
    return 'Please accept the data processing consent below and try again.';
  }
  return context === 'order'
    ? 'We couldn\'t start checkout. Please check your dates and try again, or contact support.'
    : 'Payment verification failed. Please contact support with your payment ID.';
}

/** Day-level status derived from public availability calendar API. */
type ListingCalendarDayStatus = 'Blocked' | 'Available' | 'Hold' | 'Turnover';

const UnitBookingWidget: React.FC<UnitBookingWidgetProps> = ({
  listingId,
  propertyId,
  listingName,
  timezoneId,
  coverPhotoUrl,
  maxGuests = 16,
  maxAdults = null,
  maxChildren = null,
  infantsCountTowardGuestLimit = false,
  cotAvailable,
  cotTotalOwned = 0,
  cotOptionalFeeInr = null,
  hostPhone,
  propertySlug,
  unitSlug,
  reviewRating,
  reviewCount,
  minStayNights: minStayNightsProp,
  cancellationTier: cancellationTierProp,
  cancellationWindowHours: cancellationWindowHoursProp,
  graceHours: graceHoursProp,
  onStickySummaryChange,
  lookupFailed = false,
  tenantContext,
  messageHost = null,
  paidOnAtlastays = false,
  isParentCluster,
  clusterRole,
  clusterId,
  effectiveMaxGuests: effectiveMaxGuestsProp = null,
  isDorm: isDormProp = null,
  accommodationType,
  dormGenderPolicy = null,
  dormBedCount = null,
  dormMinAge = null,
  flexibleGenderSlots,
  flexibleGenderEnabled = false,
  lowerBunkFeeInr = 0,
  allowGuestBunkSelection,
  lowerBunkSurchargePerNight = null,
  privateRoomsHref = null,
  wholeRoomListingId = null,
  wholeRoomName = null,
  wholeRoomNightlyRate = null,
  isHostelWholeRoomParent = false,
  securityDepositAmount = null,
  hasSmallPartyPricing = false,
  includedGuests = null,
  extraGuestRate = null,
  priceChangesWithGuests = null,
  smallPartyHint,
  listingType = null,
  isGstRegistered,
}) => {
  if (import.meta.env.DEV) {
    console.assert(Boolean(propertyId), '[UnitBookingWidget] propertyId is required for unit mode');
  }

  const navigate = useNavigate();
  const { t, intlLocale } = useTranslation();
  const isMinStayMessage = (msg: string | null | undefined): boolean => {
    if (!msg) return false;
    const [pre, post] = t('r5.unit.minStayNights', { nights: '\u0000' }).split('\u0000');
    return msg.startsWith(pre) && msg.endsWith(post ?? '');
  };
  const { booking, updateBooking, setChildAges: contextSetChildAges } = useBooking();
  const syncChildAges = useCallback(
    (nextAges: number[]) => {
      if (typeof contextSetChildAges === 'function') {
        contextSetChildAges(nextAges);
      } else {
        updateBooking({ childAges: nextAges, children: nextAges.length });
      }
    },
    [contextSetChildAges, updateBooking],
  );
  const { getUrlsForListingId } = useListingPhotosFromApi();
  const isBookingDisabled = !hasRuntimeConfig();

  // TASK-2612: WhatsApp direct-booking handled on GuestDetailsPage (after Reserve).
  // Widget now only handles init-hold; provider routing happens on details page.

  const coverFromPublicListings = useMemo(() => {
    const id = listingId != null ? Number(listingId) : NaN;
    if (!Number.isFinite(id) || id <= 0) return undefined;
    return getUrlsForListingId(id)?.[0];
  }, [listingId, getUrlsForListingId]);

  const displayCoverUrl = (coverPhotoUrl?.trim() || coverFromPublicListings || '').trim() || undefined;
  void hostPhone; // passed through for listing pages; payment-failure support lives on GuestDetailsPage

  // The property's "today" is the IST civil date, carried as a calendar-basis Date so it can
  // be compared directly against the calendar's cells in every guest timezone.
  const today = useMemo(() => getIstCalendarDate(), []);
  const maxBookingDate = useMemo(() => addDays(today, 365), [today]);

  const calendarButtonRef = useRef<HTMLButtonElement | null>(null);
  // TASK-4911: separate ref for the check-out cell so an incomplete-date Reserve click can
  // focus whichever field is actually missing.
  const checkoutCellRef = useRef<HTMLButtonElement | null>(null);
  const dateErrorId = useId();

  // GUEST-151: synchronously hydrate ?checkIn=&checkOut=&guests= from BookingContext OR URL query
  // params on render 0 so the mount effects NEVER fire an undated GET /api/listings/{id}/rate-plans/public
  // that immediately aborts (net::ERR_ABORTED) once BookingContext hydrates a tick later.
  const initialHydratedDates = useMemo<AtlasDateRangePickerValue>(() => {
    const pickIso = (fromCtx: string | null | undefined, param: string): string | null => {
      if (fromCtx && fromCtx.trim()) return fromCtx.trim();
      if (typeof window === 'undefined') return null;
      try {
        const raw = new URLSearchParams(window.location.search).get(param);
        return raw && raw.trim() ? raw.trim() : null;
      } catch {
        return null;
      }
    };
    const ci = pickIso(booking.checkIn, 'checkIn');
    const co = pickIso(booking.checkOut, 'checkOut');
    if (!ci || !co) return { startDate: null, endDate: null };
    const start = getIstCalendarDate(new Date(ci));
    const end = getIstCalendarDate(new Date(co));
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end.getTime() <= start.getTime()) {
      return { startDate: null, endDate: null };
    }
    return { startDate: start, endDate: end };
    // Run only once on mount — subsequent changes go through the booking context effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [dateRange, setDateRange] = useState<AtlasDateRangePickerValue>(initialHydratedDates);
  const [openCalendar, setOpenCalendar] = useState(false);
  // TASK-10298823: Listing owner tenant slug for marketplace mode / cross-tenant calls
  const verifiedTenantSlug = useMemo(() => {
    return (
      tenantContext?.slug?.trim() ||
      (typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('tenant')?.trim()
        : null) ||
      null
    );
  }, [tenantContext?.slug]);

  // CLU-157: remember the guest's day event for checkout, which sends the visitor count to the server.
  // The card also reports "no event" on load; that is saved only when it clears one planned earlier.
  const hasSavedDayEvent = useRef(false);
  hasSavedDayEvent.current = booking.dayEventVisitors != null;
  const handleDayEventChange = useCallback(
    (selection: { visitorCount: number; acceptedTerms: boolean; quote: { eventSurchargeInr: number } | null }) => {
      if (!selection.quote) forgetSavedDayEvent();
      if (!selection.quote && !hasSavedDayEvent.current) return;
      updateBooking({
        dayEventListingId: listingId != null ? Number(listingId) : null,
        dayEventVisitors: selection.quote ? selection.visitorCount : null,
        dayEventTermsAccepted: selection.acceptedTerms,
        dayEventSurchargeInr: selection.quote?.eventSurchargeInr ?? null,
      });
    },
    [listingId, updateBooking],
  );

  // AGT-1122: Capture ?src=ai_receptionist|instagram_link on landing even before Reserve is tapped,
  // scoped to the tenant slug so sibling-room hops retain attribution without bleeding across hosts.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    captureDirectLeadAttribution(window.location.search, Date.now(), verifiedTenantSlug);
  }, [verifiedTenantSlug, listingId]);

  // TANA-099: Emit session-deduplicated view_listing funnel step with mobile/desktop deviceType.
  useEffect(() => {
    const lid = listingId != null ? Number(listingId) : NaN;
    if (!Number.isFinite(lid) || lid <= 0) return;
    track('view_listing', lid, { tenantSlug: verifiedTenantSlug });
  }, [listingId, verifiedTenantSlug]);
  const [shownDate, setShownDate] = useState<Date>(today);
  const shownMonthIso = useMemo(() => toCalendarISO(startOfMonth(shownDate)), [shownDate]);
  const [calendarDailyPrices, setCalendarDailyPrices] = useState<Map<string, number>>(new Map());
  const [calendarConvenienceFeePercent, setCalendarConvenienceFeePercent] = useState<number | undefined>(undefined);
  const [calendarPricingLoading, setCalendarPricingLoading] = useState(false);
  // TASK-4629: while calendar-open pricing refetch is in flight, keep showing the last settled
  // headline instead of a mid-refetch lower total (fee/GST flash under F1 latency).
  const [calendarOpenPricingPending, setCalendarOpenPricingPending] = useState(false);
  const lastSettledHeadlineRef = useRef(0);
  const calendarOpenFetchGenRef = useRef(0);
  const openPricingInflightRef = useRef(0);
  // TASK-4303 / TASK-102023: pricing fetch terminally failed (network/API error, not an abort).
  // Split into shown-month and selected-range states so a success on one does not overwrite
  // a genuine failure on the other.
  const [shownMonthPricingFailed, setShownMonthPricingFailed] = useState(false);
  const [selectedRangePricingFailed, setSelectedRangePricingFailed] = useState(false);
  // A pricing fetch that failed for a transient reason (dropped connection, a busy API) used to strand the guest on
  // "Couldn't load prices" with a disabled Reserve and no way forward except re-picking the dates. The nonce re-runs
  // BOTH pricing effects: once by itself shortly after the first failure, and on the guest's "Try again" tap.
  const [pricingRetryNonce, setPricingRetryNonce] = useState(0);
  // One automatic re-fetch PER pricing effect (shown month / selected range): a success on the other effect must not hand a
  // failing one a fresh allowance, or a stay that keeps failing would re-fetch every 1.5 s for ever.
  const pricingAutoRetriesRef = useRef({ month: 0, range: 0 });
  const pricingAutoRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryPricing = useCallback(() => {
    if (pricingAutoRetryTimerRef.current) {
      clearTimeout(pricingAutoRetryTimerRef.current);
      pricingAutoRetryTimerRef.current = null;
    }
    setPricingRetryNonce((n) => n + 1);
  }, []);
  /** Called by a pricing effect when its fetch failed for real (not an abort): one quiet automatic retry, then the guest decides. */
  const scheduleAutomaticPricingRetry = useCallback((which: 'month' | 'range') => {
    if (pricingAutoRetriesRef.current[which] >= PRICING_AUTO_RETRIES || pricingAutoRetryTimerRef.current) return;
    pricingAutoRetriesRef.current[which] += 1;
    pricingAutoRetryTimerRef.current = setTimeout(() => {
      pricingAutoRetryTimerRef.current = null;
      setPricingRetryNonce((n) => n + 1);
    }, PRICING_AUTO_RETRY_DELAY_MS);
  }, []);
  useEffect(() => () => {
    if (pricingAutoRetryTimerRef.current) clearTimeout(pricingAutoRetryTimerRef.current);
  }, []);
  // TASK-4331 / TASK-7016: authoritative server quote (charge engine, not calendar display engine).
  const [serverPriceBreakdown, setServerPriceBreakdown] = useState<GuestPriceBreakdown | null>(null);
  // GUEST-048: which stay (dates | rate plan | guests) the quote above was fetched for, and which stay's fetch has finished (answered OR failed).
  // Without these the quote of the PREVIOUS dates was shown as the quote of the new ones until the new fetch landed.
  const [serverPriceBreakdownKey, setServerPriceBreakdownKey] = useState<string | null>(null);
  const [quoteSettledKey, setQuoteSettledKey] = useState<string | null>(null);
  // TASK-1040051: the server REFUSED to quote this stay (409 PRICING_NOT_CONFIGURED: the host has not set this room's pricing).
  // Keyed like the quote, so it only ever speaks for the stay it was fetched for. While set, no total and no Reserve.
  const [quoteRefused, setQuoteRefused] = useState<{ key: string | null; message: string } | null>(null);
  // A quote that failed for a transient reason (a dropped connection, a busy API) is asked for once more by itself, per stay, while the
  // price skeleton stays up; after that the guest has "Try again". It used to be asked for once only, so one dropped request was a dead end.
  const [quoteRetryNonce, setQuoteRetryNonce] = useState(0);
  const quoteAutoRetriedKeyRef = useRef<string | null>(null);
  const retryQuote = useCallback(() => {
    setQuoteSettledKey(null); // back to "Fetching latest prices…" while it is asked for again
    setQuoteRetryNonce((n) => n + 1);
  }, []);
  // MRP-002: Public rate plans for this listing & selected rate plan ID.
  const [publicRatePlans, setPublicRatePlans] = useState<PublicListingRatePlanDto[]>([]);
  // GUEST-193: the stay (dates | guests | children | promo code) the rate plans above were fetched for, so their embedded quote is only used for that stay.
  const [publicRatePlansStayKey, setPublicRatePlansStayKey] = useState<string | null>(null);
  const [selectedRatePlanId, setSelectedRatePlanId] = useState<number | null>(null);
  // MRP-111: Unlocked private promo rate code (?rateCode= URL param or PrivatePromoAndBlendedStayCard submit).
  const [unlockedRateCode, setUnlockedRateCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = new URLSearchParams(window.location.search).get('rateCode');
      return raw?.trim() || null;
    } catch {
      return null;
    }
  });
  const [unlockedPrivateOffers, setUnlockedPrivateOffers] = useState<PublicRatePlanOffer[]>([]);
  const [openPackageModal, setOpenPackageModal] = useState<RatePlanPackageDto | null>(null);
  // CFB-009 / BNB-009 / BNB-010: Optional "Add breakfast" toggle on Room-Only (EP) direct bookings.
  const [includeBreakfast, setIncludeBreakfast] = useState(false);
  const [guests, setGuests] = useState<number>(() => {
    const cap = Math.max(1, effectiveMaxGuestsProp ?? maxGuests);
    if (typeof booking.guests === 'number' && booking.guests >= 1) {
      return Math.min(cap, Math.floor(booking.guests));
    }
    if (typeof window !== 'undefined') {
      try {
        const raw = new URLSearchParams(window.location.search).get('guests');
        const parsed = raw ? Number(raw) : NaN;
        if (Number.isFinite(parsed) && parsed >= 1) {
          return Math.min(cap, Math.floor(parsed));
        }
      } catch {
        /* ignore */
      }
    }
    return Math.min(cap, 2);
  });
  const [guestsOverLimit, setGuestsOverLimit] = useState<number | null>(null);
  const [guestsOpen, setGuestsOpen] = useState(false);

  // TASK-10299183: small-party pricing hint in booking box
  const smallPartyPricingConfigured = Boolean(
    hasSmallPartyPricing ||
    publicRatePlans.some(
      (p) =>
        p.guests > 0 &&
        p.guests <= 2 &&
        (!p.isDefault ||
          p.effectiveNightlyRate <
            (publicRatePlans.find((d) => d.isDefault)?.effectiveNightlyRate ?? Infinity)),
    ),
  );
  const showSmallPartyHint = smallPartyPricingConfigured && isSmallParty(guests);
  const [_bookedDates, setBookedDates] = useState<Date[]>([]);
  const [blockedSet, setBlockedSet] = useState<Set<string>>(new Set());
  const [dateStatusMap, setDateStatusMap] = useState<Map<string, ListingCalendarDayStatus>>(new Map());
  // TASK-1039690: per-date minStayArrival overrides from GET /api/public/listings/{id}/availability-calendar
  // when GapNightDirectMinStay is enabled for the tenant.
  const [perDateMinStayMap, setPerDateMinStayMap] = useState<Map<string, number>>(new Map());
  const [dayHintMap, setDayHintMap] = useState<Map<string, string>>(new Map());
  // TASK-7491 (Rate Sync Authority opt-out): per-date `bookable` flag from GET
  // /api/pricing/availability-rates. `false` = fail-closed — no usable inbound rate for that
  // date (beyond the carry-forward cap, or none at all) — never render a price or allow
  // selection. A Map (not a Set) so a later fetch's value for a date always overwrites an
  // earlier one; see the merge note on the fetch effects below for why a plain accumulating
  // Set would be wrong here. Additive/empty for every tenant that never opts out (zero
  // behaviour change — nothing in this Map, every read below is a no-op `=== false` miss).
  const [dateBookabilityMap, setDateBookabilityMap] = useState<Map<string, boolean>>(new Map());
  // HSL-011: per-date `roomsAvailable` from the same /api/pricing/availability-rates call. For a HostelDorm that is the
  // number of beds still free that night; it feeds the "X of Y beds left" line and is never read for any other listing.
  const [dateRoomsAvailableMap, setDateRoomsAvailableMap] = useState<Map<string, number>>(new Map());
  // Availability fetch must NOT gate Reserve (TASK-4277 / 2026-07-12 hosted-dev: a prior
  // `isLoading` flag left Reserve disabled during F1 availability latency after check-in-only).
  //
  // TASK-4830: a *terminal failure* of the availability fetch is different from mere latency.
  // When the GET fails (404 / CORS / `Failed to fetch` / 5xx / parse error), `dateStatusMap`
  // and `blockedSet` stay empty — which `checkInteriorNightOverlap`/`checkinUnavailable` read
  // as "every night is free". That would leave Reserve enabled on already-booked nights. This
  // flag lets the UI fail *closed* on failure (disable Reserve + offer retry) while STILL not
  // gating on the loading/latency window (that stays TASK-4277-compliant — see the fetch effect).
  const [availabilityFailed, setAvailabilityFailed] = useState(false);
  // TASK-102485: the parent property-details listing lookup FAILED after settling (not still
  // resolving) and no listingId was resolved. The availability fetch effect below early-returns
  // on a falsy listingId without ever setting `availabilityFailed`, so without this the empty
  // dateStatusMap/blockedSet would read as "every night is free" with Reserve enabled
  // (fail-OPEN). Fold it into the same fail-closed posture as a terminal fetch failure.
  const listingLookupFailed = lookupFailed && listingId == null;
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const lastAvailabilityKeyRef = useRef<string | null>(null);
  const hasHydratedFromContextRef = useRef(false);
  // TASK-4726 fix: the URL-hydration effect below runs as soon as ?checkIn=/?checkOut= are
  // parsed — typically before the async availability-calendar GET (fetchBlockedDates) has
  // resolved, so blockedSet/dateStatusMap are still empty and an interior-night overlap is
  // invisible to `checkInteriorNightOverlap` at that moment. Remember the hydrated range here
  // so a second effect (below) can re-validate it once real availability data arrives, without
  // re-deriving dateRange from the URL every time blockedSet/dateStatusMap change (which would
  // clobber a date range the guest has since edited by hand).
  const hydratedRangeRef = useRef<{ start: Date; end: Date } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [dateError, setDateErrorMessage] = useState<string | null>(null);
  // TASK-4277 / DESIGN-030: `dateError` carries TWO different kinds of message — ordinary
  // validation copy ("Add a check-in date to continue.", "Check-out must be after check-in.",
  // min-stay, advance notice) and genuine unavailability ("These dates overlap an existing
  // booking or hold."). Only the LATTER may disable Reserve. DESIGN-030 (326df4d6) folded
  // `Boolean(dateError)` into `datesUnavailable`, so every ordinary validation message killed the
  // CTA — relabelled "Unavailable" with a tooltip contradicting the inline text — and only a
  // calendar click could revive it. This flag isolates the availability-conflict subset.
  const [availabilityConflict, setAvailabilityConflict] = useState(false);
  // Ordinary validation copy: shows the inline message, leaves Reserve clickable (TASK-4277).
  // Clearing the conflict flag here is what keeps the two states from drifting — a writer cannot
  // set a validation message and accidentally inherit a stale conflict from an earlier selection.
  const setDateError = useCallback((message: string | null) => {
    setDateErrorMessage(message);
    setAvailabilityConflict(false);
  }, []);
  // Genuine unavailability: the selected nights really are taken / unbookable. Disables Reserve
  // and collapses the purchase chrome (DESIGN-030). Use ONLY where availability was actually
  // evaluated against blockedSet/dateStatusMap.
  const setDateConflictError = useCallback((message: string) => {
    setDateErrorMessage(message);
    setAvailabilityConflict(true);
  }, []);
  const [resolvedMinStay, setResolvedMinStay] = useState(1);
  // TASK-4334: cancellation tier drives the trust-strip deadline computation below.
  const [resolvedCancellationTier, setResolvedCancellationTier] = useState<CancellationTier | null>(null);
  // TASK-4356: server-computed window (hours), source of truth — overrides the local tier→hours map.
  const [resolvedCancellationWindowHours, setResolvedCancellationWindowHours] = useState<number | null>(null);
  // TASK-4405: server-resolved universal grace-window hours. Null when Cancellation:UniversalGraceEnabled
  // is off server-side — never hardcode a fallback here (flag-off parity).
  const [resolvedGraceHours, setResolvedGraceHours] = useState<number | null>(null);
  const minAdvanceDays: number = 0;

  useEffect(() => {
    // TASK-5205: parent (property details) already loaded the listing — apply props and skip
    // the linear scan of every public listing (Azure F1 latency killer).
    const hasMinStayProp =
      minStayNightsProp != null && Number.isFinite(minStayNightsProp) && minStayNightsProp > 0;
    const policyFromParent =
      cancellationTierProp !== undefined ||
      cancellationWindowHoursProp !== undefined ||
      graceHoursProp !== undefined;

    if (hasMinStayProp) {
      setResolvedMinStay(Math.max(1, Math.floor(minStayNightsProp!)));
    }
    if (policyFromParent) {
      setResolvedCancellationTier(cancellationTierProp ?? null);
      setResolvedCancellationWindowHours(
        cancellationWindowHoursProp != null &&
          Number.isFinite(cancellationWindowHoursProp) &&
          cancellationWindowHoursProp > 0
          ? cancellationWindowHoursProp
          : null,
      );
      setResolvedGraceHours(
        graceHoursProp != null && Number.isFinite(graceHoursProp) && graceHoursProp > 0
          ? graceHoursProp
          : null,
      );
    }
    if (hasMinStayProp && policyFromParent) return;

    const id = listingId != null ? Number(listingId) : NaN;
    if (!Number.isFinite(id) || id <= 0) {
      if (!hasMinStayProp) setResolvedMinStay(1);
      return;
    }
    const ctrl = new AbortController();
    fetchPublicListings(ctrl.signal)
      .then((listings) => {
        const match = listings.find((l) => l.id === id);
        if (!hasMinStayProp) {
          setResolvedMinStay(Math.max(1, match?.minStay ?? 1));
        }
        if (!policyFromParent) {
          setResolvedCancellationTier(match?.cancellationTier ?? null);
          setResolvedCancellationWindowHours(match?.cancellationWindowHours ?? null);
          setResolvedGraceHours(match?.graceHours ?? null);
        }
      })
      .catch(() => {
        if (!hasMinStayProp) setResolvedMinStay(1);
        if (!policyFromParent) {
          setResolvedCancellationTier(null);
          setResolvedCancellationWindowHours(null);
          setResolvedGraceHours(null);
        }
      });
    return () => ctrl.abort();
  }, [
    listingId,
    minStayNightsProp,
    cancellationTierProp,
    cancellationWindowHoursProp,
    graceHoursProp,
  ]);

  const minStayNights = resolvedMinStay;
  const getEffectiveMinStayForDate = useCallback(
    (checkInDate?: Date | null): number => {
      if (checkInDate && !Number.isNaN(checkInDate.getTime())) {
        const iso = toCalendarISO(startOfCalendarDay(checkInDate));
        const override = perDateMinStayMap.get(iso);
        if (override != null && Number.isFinite(override) && override >= 1) {
          return override;
        }
      }
      return minStayNights;
    },
    [perDateMinStayMap, minStayNights],
  );
  const effectiveMinStayNights = getEffectiveMinStayForDate(dateRange.startDate);
  const effectiveMaxGuests =
    effectiveMaxGuestsProp != null && Number.isFinite(effectiveMaxGuestsProp) && effectiveMaxGuestsProp > 0
      ? effectiveMaxGuestsProp
      : maxGuests;
  // GCP-138 / HSL-011: quantity-aware dorm detection (prefers canonical API isDorm; handles legacy Hostel with bedCount > 1,
  // while keeping whole-dorm private rooms Hostel qty=1 as private rooms).
  const isDorm = isHostelDormType(accommodationType, dormBedCount, isDormProp);
  // GCP-079 (F4): When host opted in per room, infants count toward maxGuests (never priced).
  const urlInfantsInitial = useMemo(() => {
    if (typeof window === 'undefined') return 0;
    const params = new URLSearchParams(window.location.search);
    return Math.max(0, Math.min(5, Math.floor(Number(params.get('infants')) || 0)));
  }, []);
  const activeInfants = Math.max(0, Number(booking.infants ?? urlInfantsInitial) || 0);
  const countedInfants = infantsCountTowardGuestLimit ? activeInfants : 0;
  const maxNonInfantGuests = Math.max(1, effectiveMaxGuests - countedInfants);
  // NEW-GCP-114 / R11-P22 Row 8: Per-room & dorm adult/child caps (0 maxChildren = adults-only)
  // derived from listing capacity without any hardcoded 6-child cap, matching backend ListingCapacity.ValidateParty.
  const normalizedMaxAdults = parseOptionalPositiveInt(maxAdults);
  const normalizedMaxChildren = parseOptionalNonNegativeInt(maxChildren);
  const effectiveMaxAdults =
    normalizedMaxAdults !== null ? Math.min(maxNonInfantGuests, normalizedMaxAdults) : maxNonInfantGuests;
  const effectiveMaxChildren =
    normalizedMaxChildren !== null
      ? Math.max(0, Math.min(maxNonInfantGuests - 1, normalizedMaxChildren))
      : Math.max(0, maxNonInfantGuests - 1);
  const isAdultsOnlyRoom = normalizedMaxChildren === 0;
  const showDormChildren = isDorm && normalizedMaxChildren !== null && normalizedMaxChildren > 0;
  const adultsChildrenLimitLabel = formatAdultsChildrenLimitLabel(
    normalizedMaxAdults !== null ? Math.min(effectiveMaxGuests, normalizedMaxAdults) : null,
    normalizedMaxChildren !== null ? Math.min(effectiveMaxGuests, normalizedMaxChildren) : null,
    t,
  );
  const infantsExceedLimit =
    infantsCountTowardGuestLimit &&
    effectiveMaxGuests >= 1 &&
    guests + countedInfants > effectiveMaxGuests;
  const capacityMismatch = useMemo(
    () =>
      !isDorm
        ? guestCapacityHint({
            maxGuests: effectiveMaxGuests,
            listingType,
            listingName,
            accommodationType,
          })
        : null,
    [isDorm, effectiveMaxGuests, listingType, listingName, accommodationType],
  );
  const dormBedsLeft = useMemo(() => {
    if (!isDorm || !dateRange.startDate || !dateRange.endDate) return null;
    const nights: string[] = [];
    let d = startOfCalendarDay(dateRange.startDate);
    const end = startOfCalendarDay(dateRange.endDate);
    while (d.getTime() < end.getTime()) {
      nights.push(toCalendarISO(d));
      d = addDays(d, 1);
    }
    const left = bedsLeftForNights(nights, dateRoomsAvailableMap);
    // Never print a count the data contradicts (more free than the dorm has): show nothing instead of a guess.
    if (left == null || (dormBedCount != null && left > dormBedCount)) return null;
    return left;
  }, [isDorm, dateRange.startDate, dateRange.endDate, dateRoomsAvailableMap, dormBedCount]);
  /** Beds the guest may ask for: the dorm's cap, and no more than are free when that is known. */
  const dormMaxBeds = dormBedsLeft != null ? Math.max(1, Math.min(effectiveMaxGuests, dormBedsLeft)) : effectiveMaxGuests;
  const dormOverBeds = isDorm && dormBedsLeft != null && guests > dormBedsLeft;
  // HSL-050 / HSL-117: night-by-night flexible gender locks & selector state
  const [fetchedFlexibleSlots, setFetchedFlexibleSlots] = useState<DormNightGenderSlot[]>([]);
  const [apiFlexibleGenderEnabled, setApiFlexibleGenderEnabled] = useState(false);
  const [flexibleNightLocks, setFlexibleNightLocks] = useState<FlexibleDormNightLock[]>([]);
  const [dormGenderKind, setDormGenderKind] = useState<DormGenderKind>('Mixed');
  const resolvedFlexibleGenderSlots = flexibleGenderSlots && flexibleGenderSlots.length > 0 ? flexibleGenderSlots : fetchedFlexibleSlots;
  const isFlexibleDorm = isDorm && Boolean(flexibleGenderEnabled || apiFlexibleGenderEnabled);
  const flexGenderSelection = useMemo(
    () => evaluateFlexibleDormSelection(flexibleNightLocks),
    [flexibleNightLocks],
  );
  const flexibleDormBothClosed = isFlexibleDorm && !flexGenderSelection.mixedOpen && !flexGenderSelection.femaleOnlyOpen;
  // HSL-053: lower/upper bunk preference state
  const [bunkPreference, setBunkPreference] = useState<BunkPositionPreference>('any');
  // BNB-105: the named room the guest picked, when the host lets them.
  const [pickedRoom, setPickedRoom] = useState<string | null>(null);
  // NEW-GCP-117: date-scoped baby cot availability (fetched when listing offers cots).
  const [cotAvailability, setCotAvailability] = useState<PublicCotAvailability | null>(null);

  useEffect(() => {
    if (!isFlexibleDorm) return;
    if (dormGenderKind === 'Mixed' && !flexGenderSelection.mixedOpen && flexGenderSelection.femaleOnlyOpen) {
      setDormGenderKind('FemaleOnly');
    } else if (dormGenderKind === 'FemaleOnly' && !flexGenderSelection.femaleOnlyOpen && flexGenderSelection.mixedOpen) {
      setDormGenderKind('Mixed');
    }
  }, [isFlexibleDorm, dormGenderKind, flexGenderSelection.mixedOpen, flexGenderSelection.femaleOnlyOpen]);

  useEffect(() => {
    if (!isDorm || !listingId || !dateRange.startDate || !dateRange.endDate) {
      return;
    }
    let cancelled = false;
    const from = format(dateRange.startDate, 'yyyy-MM-dd');
    const to = format(dateRange.endDate, 'yyyy-MM-dd');
    fetch(
      buildApiUrl(`/api/public/dorms/${listingId}/flexible-gender-nights?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
      { headers: getApiHeaders(verifiedTenantSlug) },
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        const enabled = Boolean(data?.flexibleGenderEnabled);
        setApiFlexibleGenderEnabled(enabled);
        const rawNights = Array.isArray(data?.nights) ? data.nights : [];
        const locks: FlexibleDormNightLock[] = rawNights
          .filter((n: { night?: string }) => typeof n?.night === 'string')
          .map((n: { night: string; lockedKind?: string | null; openKinds?: string[]; closedKinds?: string[] }) => {
            const lockedKind: DormGenderKind | null =
              n.lockedKind === 'FemaleOnly' ? 'FemaleOnly' : n.lockedKind === 'Mixed' ? 'Mixed' : null;
            const openKinds: DormGenderKind[] = Array.isArray(n.openKinds)
              ? n.openKinds.filter((k): k is DormGenderKind => k === 'Mixed' || k === 'FemaleOnly')
              : lockedKind
                ? [lockedKind]
                : ['Mixed', 'FemaleOnly'];
            const closedKinds: DormGenderKind[] = Array.isArray(n.closedKinds)
              ? n.closedKinds.filter((k): k is DormGenderKind => k === 'Mixed' || k === 'FemaleOnly')
              : lockedKind === 'Mixed'
                ? ['FemaleOnly']
                : lockedKind === 'FemaleOnly'
                  ? ['Mixed']
                  : [];
            return { night: n.night, lockedKind, openKinds, closedKinds };
          });
        setFlexibleNightLocks(locks);
        if (!flexibleGenderSlots || flexibleGenderSlots.length === 0) {
          const lockedSlots: DormNightGenderSlot[] = locks
            .filter((l) => l.lockedKind !== null)
            .map((l) => ({
              date: l.night,
              genderMode: l.lockedKind as DormGenderKind,
              availableBeds: dormBedsLeft ?? dormBedCount ?? 0,
            }));
          setFetchedFlexibleSlots(lockedSlots);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFlexibleNightLocks([]);
          if (!flexibleGenderSlots || flexibleGenderSlots.length === 0) {
            setFetchedFlexibleSlots([]);
          }
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isDorm, listingId, dateRange.startDate, dateRange.endDate, flexibleGenderSlots, verifiedTenantSlug, dormBedsLeft, dormBedCount]);
  /**
   * The Reserve init-hold answered 422 PAYMENT_PROVIDER_NOT_CONFIGURED_*: this tenant cannot take an online
   * payment (TASK-101182's fail-closed guard), so the guest is handed to the host on WhatsApp instead of
   * the generic "couldn't start checkout" line. It NEVER replaces the form -
   * the dates and guest count the guest picked stay on screen. Reset on every new Reserve attempt.
   */
  const [providerHandoff, setProviderHandoff] = useState(false);

  // TASK-4551: Availability range must cover the full selectable booking range (today + 365 days)
  // to prevent booked dates beyond 60 days from appearing available. Re-fetch when shown month changes.
  const availabilityRange = useMemo(() => {
    const startDate = today; // Always start from today
    const endDate = maxBookingDate; // Cover full 365-day range
    return { startDate, endDate };
  }, [today, maxBookingDate]);

  useEffect(() => {
    if (!isBookingDisabled || !openCalendar) return;
    setOpenCalendar(false);
  }, [isBookingDisabled, openCalendar]);

  useEffect(() => {
    if (!openCalendar) {
      lastAvailabilityKeyRef.current = null;
    }
  }, [openCalendar, listingId]);

  // Reset shownDate to current month whenever calendar opens
  // This ensures calendar always opens from current month, regardless of selected dates or previous navigation
  useEffect(() => {
    if (openCalendar) {
      setShownDate(today);
    }
  }, [openCalendar, today]);

  // TASK-4629: rising-edge open with a selected range starts a headline freeze. Open-triggered
  // pricing fetches (shown-month + selected-month) clear it via openPricingInflightRef.
  // If neither fetch starts (effects early-return), the timeout clears the freeze.
  useEffect(() => {
    if (!openCalendar) {
      calendarOpenFetchGenRef.current += 1; // invalidate in-flight open fetches
      openPricingInflightRef.current = 0;
      setCalendarOpenPricingPending(false);
      return;
    }
    if (!dateRange.startDate || !dateRange.endDate) {
      setCalendarOpenPricingPending(false);
      return;
    }
    const gen = ++calendarOpenFetchGenRef.current;
    openPricingInflightRef.current = 0;
    setCalendarOpenPricingPending(true);
    const t = window.setTimeout(() => {
      if (gen === calendarOpenFetchGenRef.current && openPricingInflightRef.current === 0) {
        setCalendarOpenPricingPending(false);
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, [openCalendar, dateRange.startDate, dateRange.endDate]);

  const openCalendarRef = useRef(openCalendar);
  openCalendarRef.current = openCalendar;
  const hasRangeRef = useRef(false);
  hasRangeRef.current = Boolean(dateRange.startDate && dateRange.endDate);

  const beginCalendarOpenPricingFetch = (gen: number) => {
    if (gen !== calendarOpenFetchGenRef.current) return;
    openPricingInflightRef.current += 1;
  };
  const endCalendarOpenPricingFetch = (gen: number) => {
    if (gen !== calendarOpenFetchGenRef.current) return;
    openPricingInflightRef.current = Math.max(0, openPricingInflightRef.current - 1);
    if (openPricingInflightRef.current === 0) {
      setCalendarOpenPricingPending(false);
    }
  };

  // Reset hydration flag when listing changes so URL/`BookingContext` dates re-apply after
  // PropertyDetails resolves listingId (undefined→id).
  useEffect(() => {
    hasHydratedFromContextRef.current = false;
  }, [listingId]);


  useEffect(() => {
    try {
      // Persist referral code from URL to localStorage so GuestDetailsPage can pick it up
      const url = new URL(window.location.href);
      const ref = (url.searchParams.get('ref') || '').trim().slice(0, 32);
      if (ref) {
        window.localStorage.setItem('atlas_guest_referral_code', ref);
      }
    } catch {
      // no-op
    }
  }, []);

  // Close guests popover on outside click
  useEffect(() => {
    if (!guestsOpen) return;
    const handler = (e: MouseEvent) => {
      if (!(e.target as Element).closest('.bw-guests')) setGuestsOpen(false);
    };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, [guestsOpen]);

  // TASK-1708: Persist promo code from ?promo= URL param to localStorage so GuestDetailsPage can pick it up
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      const promo = normalizePromoCodeSubmit(url.searchParams.get('promo') || '');
      if (promo) rememberLinkPromo(promo);
    } catch {
      // no-op
    }
  }, []);

  // AGT-003: a checkout link's ?promo= code that validates for THIS listing gets one plain line by the price.
  // BNB-081: when hidePublicRatesWhenApplied=true, show only the discounted private rate cleanly as "Private offer applied"
  // without displaying the standard public rack rate or strike-through clutter alongside it.
  const [linkOfferLine, setLinkOfferLine] = useState<string | null>(null);
  const [privatePromoOffer, setPrivatePromoOffer] = useState<{
    hidePublicRatesWhenApplied: boolean;
    discountedTotalInr?: number | null;
    percent?: number | null;
  } | null>(null);
  const bookingRef = useRef(booking);
  bookingRef.current = booking;
  useEffect(() => {
    if (listingId == null) return;
    let promo = '';
    try { promo = normalizePromoCodeSubmit(new URL(window.location.href).searchParams.get('promo') || ''); } catch { /* ignore */ }
    if (!promo || !booking.checkIn || !booking.checkOut) {
      setLinkOfferLine(null);
      setPrivatePromoOffer(null);
      return;
    }
    const ac = new AbortController();
    void (async () => {
      try {
        const bk = bookingRef.current;
        const dayOf = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : toCalendarISO(getIstCalendarDate(new Date(v))));
        // AGT-005: the same server quote checkout uses; the line shows its percent.
        const res = await fetch(buildApiUrl('/api/promo-codes/quote'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getApiHeaders(verifiedTenantSlug) },
          body: JSON.stringify({
            code: promo,
            listingId: Number(listingId),
            checkIn: dayOf(bk.checkIn as string),
            checkOut: dayOf(bk.checkOut as string),
            guests: bk.guests ?? 2,
          }),
          signal: ac.signal,
        });
        if (!res.ok) { setLinkOfferLine(null); setPrivatePromoOffer(null); return; }
        const data = (await res.json()) as {
          valid?: boolean;
          percent?: number;
          hidePublicRatesWhenApplied?: boolean;
          discountedTotalInr?: number;
        };
        if (!data.valid) { setLinkOfferLine(null); setPrivatePromoOffer(null); return; }
        if (data.hidePublicRatesWhenApplied) {
          setPrivatePromoOffer({
            hidePublicRatesWhenApplied: true,
            discountedTotalInr: typeof data.discountedTotalInr === 'number' ? data.discountedTotalInr : null,
            percent: typeof data.percent === 'number' ? data.percent : null,
          });
          setLinkOfferLine('Private offer applied');
        } else {
          setPrivatePromoOffer(null);
          setLinkOfferLine(
            Number(data.percent) > 0
              ? `Your ${Number(data.percent)}% offer is applied at checkout.`
              : 'Your offer is applied at checkout.',
          );
        }
      } catch { if (!ac.signal.aborted) { setLinkOfferLine(null); setPrivatePromoOffer(null); } }
    })();
    return () => ac.abort();
  }, [listingId, verifiedTenantSlug, booking.checkIn, booking.checkOut, booking.guests]);

  // TASK-2630: Listen for custom event from bottom Availability calendar (BUG-15b).
  // When user clicks a date in the AvailabilityCalendar, it dispatches atlas:set-checkin with the date (ISO string).
  // We update the booking widget to reflect that check-in date.
  useEffect(() => {
    const handleAvailabilityDateSelect = (event: Event) => {
      const customEvent = event as CustomEvent<string>;
      const dateStr = customEvent.detail;
      if (!dateStr || typeof dateStr !== 'string') return;

      try {
        // Parse the date string (expected format: YYYY-MM-DD). `new Date('YYYY-MM-DD')` is a
        // UTC-midnight INSTANT; convert to calendar basis at this boundary so it compares and
        // keys identically to a cell the guest could have clicked in the grid.
        const selectedDate = getIstCalendarDate(new Date(dateStr));
        if (Number.isNaN(selectedDate.getTime())) return;

        // Update the date range: set check-in to the selected date, clear check-out
        // This prompts the user to select a check-out date
        setDateRange({ startDate: selectedDate, endDate: null });
        // The availability grid lives below the booking form. Keep the conversion flow
        // continuous by opening the range picker so the guest can choose check-out immediately
        // after selecting a check-in there.
        setOpenCalendar(true);

        // Optionally scroll to the date picker to make it visible.
        // On mobile (<=760px), AtlasBookingCalendar opens as a fixed bottom sheet, so scrolling
        // the background page away from AvailabilityCalendar causes a smooth-scroll jump (and
        // return bounce via useFocusTrap on close) that swallows the guest's next touch tap.
        const isBottomSheetViewport =
          typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(max-width: 760px)').matches;
        if (calendarButtonRef.current && !isBottomSheetViewport) {
          calendarButtonRef.current.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        }
      } catch {
        // Silently handle parse errors
      }
    };

    window.addEventListener('atlas:set-checkin', handleAvailabilityDateSelect);
    return () => window.removeEventListener('atlas:set-checkin', handleAvailabilityDateSelect);
  }, []);

  // Helper function to check if a date range has interior-night overlaps with blocked/hold dates.
  // Used by URL hydration, handleRangeChange, and handleReserve to ensure consistent validation.
  const checkInteriorNightOverlap = useCallback(
    (startDate: Date, endDate: Date): boolean => {
      const start = startOfCalendarDay(startDate);
      const end = startOfCalendarDay(endDate);

      let cursor = start;
      while (cursor.getTime() < end.getTime()) {
        const dayISO = toCalendarISO(cursor);
        const status = dateStatusMap.get(dayISO);
        // TASK-7491: a no-usable-rate NIGHT blocks the range exactly like a Blocked/Hold night —
        // fail closed on price. The checkout date itself is exclusive (this loop stops BEFORE
        // endIST), so a no-usable-rate checkout day alone does not block the range, matching the
        // same "guest is never charged for the checkout night" semantics as the Blocked/Hold case.
        if (blockedSet.has(dayISO) || status === 'Blocked' || status === 'Hold' || dateBookabilityMap.get(dayISO) === false) {
          return true;
        }
        // TASK-4628: re-normalize each step so the iterated dayISO can never drift off the civil
        // day and MISS an occupied night — the divergence behind the E13 overlap-block message
        // firing locally but not on remote dev. On the calendar basis `addDays` already preserves
        // local midnight across a DST boundary; `startOfCalendarDay` keeps that guarantee explicit
        // and keeps these per-night ISOs in lockstep with the calendar's own block rendering.
        cursor = startOfCalendarDay(addDays(cursor, 1));
      }
      return false;
    },
    [blockedSet, dateStatusMap, dateBookabilityMap],
  );
  const checkInteriorNightOverlapRef = useRef(checkInteriorNightOverlap);
  checkInteriorNightOverlapRef.current = checkInteriorNightOverlap;

  // Hydrate widget from booking context (e.g. ?checkIn=&checkOut=&guests= from property URL)
  // TASK-2630: Ensure AtlasBookingCalendar displays URL-param dates, not today+1/today+2 defaults
  // TASK-4293: `listingId` is a dep so this re-runs after PropertyDetails resolves the listing
  // id (undefined→N) and the listingId-change effect clears hasHydratedFromContextRef.
  useEffect(() => {
    const ci = booking.checkIn;
    const co = booking.checkOut;
    if (!ci || !co) return;
    // ?checkIn=/?checkOut= carry instants (ISO strings); convert to calendar basis at this
    // boundary so a URL-hydrated range gates identically to a calendar-picked one.
    const start = getIstCalendarDate(new Date(ci));
    const end = getIstCalendarDate(new Date(co));
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return;
    if (end.getTime() <= start.getTime()) return;
    const setRangeIfChanged = (nextStart: Date, nextEnd: Date) => {
      setDateRange((prev) => {
        if (
          prev.startDate &&
          prev.endDate &&
          prev.startDate.getTime() === nextStart.getTime() &&
          prev.endDate.getTime() === nextEnd.getTime()
        ) {
          return prev;
        }
        return { startDate: nextStart, endDate: nextEnd };
      });
    };
    // TASK-4285: URL-param dates (?checkIn=&checkOut=) bypass the calendar's past-date guard.
    // Reject a past-dated check-in — still hydrate the fields so the guest sees what was
    // requested, but surface an explicit error and let `invalidIstStayRange` keep the Reserve
    // button disabled + the price quote hidden (no wasted quote, no past-dated hold).
    if (start.getTime() < today.getTime()) {
      setRangeIfChanged(start, end);
      setDateError(t('r5.unit.checkInPast'));
      hasHydratedFromContextRef.current = true;
      hydratedRangeRef.current = { start, end };
      return;
    }
    // TASK-4556 / TASK-1039690: enforce min-stay (including per-date minStayArrival) on URL-hydrated dates
    const nights = calculateNights(start, end);
    const effectiveHydratedMinStay = getEffectiveMinStayForDate(start);
    if (effectiveHydratedMinStay > 1 && nights < effectiveHydratedMinStay) {
      setRangeIfChanged(start, end);
      setDateError(t('r5.unit.minStayNights', { nights: effectiveHydratedMinStay }));
      hasHydratedFromContextRef.current = true;
      hydratedRangeRef.current = { start, end };
      return;
    }
    // TASK-4726: check interior-night overlaps on URL-hydrated dates. NOTE: at first run this
    // effect very likely fires before the availability-calendar GET resolves, so blockedSet/
    // dateStatusMap can still be empty here — see the hydratedRangeRef re-validation effect
    // below, which catches an overlap that only becomes visible once that fetch settles.
    if (checkInteriorNightOverlapRef.current(start, end)) {
      setRangeIfChanged(start, end);
      setDateConflictError(t('r5.unit.datesOverlap'));
      hasHydratedFromContextRef.current = true;
      hydratedRangeRef.current = { start, end };
      return;
    }
    setRangeIfChanged(start, end);
    hasHydratedFromContextRef.current = true;
    hydratedRangeRef.current = { start, end };
  }, [booking.checkIn, booking.checkOut, today, listingId, minStayNights, getEffectiveMinStayForDate, setDateConflictError, setDateError]);

  // TASK-4726 fix: re-validate a URL-hydrated range against interior-night overlaps once the
  // availability-calendar fetch (blockedSet/dateStatusMap) has actually loaded. The hydration
  // effect above runs on mount using whatever blockedSet/dateStatusMap happen to be in scope at
  // that instant — on a fresh page load that's before the async GET resolves, so a booked night
  // in the MIDDLE of the URL-hydrated range (edges still open) was silently missed and Reserve
  // stayed enabled. Only acts while the guest hasn't changed the selection away from the
  // hydrated range (compares against hydratedRangeRef), so it never clobbers a manual edit.
  useEffect(() => {
    const hydrated = hydratedRangeRef.current;
    if (!hydrated) return;
    if (
      !dateRange.startDate ||
      !dateRange.endDate ||
      dateRange.startDate.getTime() !== hydrated.start.getTime() ||
      dateRange.endDate.getTime() !== hydrated.end.getTime()
    ) {
      return;
    }
    if (checkInteriorNightOverlap(hydrated.start, hydrated.end)) {
      setDateConflictError(t('r5.unit.datesOverlap'));
      return;
    }
    // TASK-1039690: re-evaluate per-date minStayArrival once availability-calendar settles
    const nights = calculateNights(hydrated.start, hydrated.end);
    const effectiveHydratedMinStay = getEffectiveMinStayForDate(hydrated.start);
    if (effectiveHydratedMinStay > 1 && nights < effectiveHydratedMinStay) {
      setDateError(t('r5.unit.minStayNights', { nights: effectiveHydratedMinStay }));
    } else if (isMinStayMessage(dateError)) {
      setDateError(null);
    }
  }, [blockedSet, dateStatusMap, perDateMinStayMap, dateRange.startDate, dateRange.endDate, checkInteriorNightOverlap, getEffectiveMinStayForDate, dateError, setDateError, setDateConflictError]);

  useEffect(() => {
    const g = booking.guests;
    const cap = maxNonInfantGuests;
    if (typeof g === 'number' && g >= 1 && g <= cap) {
      setGuests(g);
      setGuestsOverLimit(null);
    } else if (typeof g === 'number' && g > cap && cap >= 1) {
      // GUEST-060 / GCP-079: clamp to room capacity (including counted infants when enabled) and report the original count.
      setGuests(cap);
      setGuestsOverLimit(g);
    }
  }, [booking.guests, effectiveMaxGuests, isDorm, maxNonInfantGuests]);

  useEffect(() => {
    const cap = maxNonInfantGuests;
    setGuests((current) => Math.min(cap, Math.max(1, current)));
  }, [effectiveMaxGuests, isDorm, maxNonInfantGuests]);

  // Bumped after an availability conflict (409) to force a fresh calendar fetch.
  const [availabilityRefreshNonce, setAvailabilityRefreshNonce] = useState(0);

  // Fetch availability automatically on component load and when the calendar is opened
  // Availability always starts from today, independent of selected dates
  useEffect(() => {
    if (!listingId || isBookingDisabled) return;

    // Fetch on mount only - availability range is recalculated on mount and doesn't need constant refetching

    let isActive = true;

    const fetchBlockedDates = async () => {
      try {
        const url = new URL(buildApiUrl(`/api/public/listings/${Number(listingId)}/availability-calendar`));
        url.searchParams.set('from', toCalendarISO(availabilityRange.startDate));
        url.searchParams.set('to', toCalendarISO(availabilityRange.endDate));

        const availabilityKey = url.toString();
        if (lastAvailabilityKeyRef.current === availabilityKey) {
          return;
        }
        lastAvailabilityKeyRef.current = availabilityKey;

        setStatusMessage(t('r5.unit.checkingAvailability'));

        // TASK-2118: use dedupedAvailabilityCalendarFetch — module-level in-flight
        // dedup shares a single GET with the sibling AvailabilityCalendar component
        // and across React StrictMode double-mount. Single attempt (no apiFetch
        // retries on 5xx/network — retries against a cold dev API push the count
        // above MAX_GETS=4).
        const response = await dedupedAvailabilityCalendarFetch(availabilityKey, { headers: getApiHeaders(verifiedTenantSlug) });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const data = await response.json() as unknown;
        const entries = Array.isArray(data)
          ? (data as Array<{ date?: string; status?: string; minStayArrival?: number | null; closedToArrival?: boolean; closedToDeparture?: boolean }>)
          : [];
        
        if (!isActive) return;
        
        // Filter out past dates and process availability with status
        const newBlockedDates = new Set<string>();
        const newDateStatusMap = new Map<string, ListingCalendarDayStatus>();
        const newPerDateMinStayMap = new Map<string, number>();
        const newDayHintMap = new Map<string, string>();
        
        entries.forEach((item) => {
          const dateStr = item?.date;
          if (!dateStr) return;
          
          // API date strings are instants (UTC midnight); convert at this boundary so
          // `itemDate` compares against calendar-basis `today` below on the same footing.
          const itemDate = getIstCalendarDate(new Date(dateStr));
          const itemISO = toCalendarISO(itemDate);
          
          // Filter out past dates - only process dates from today onwards (inclusive)
          // Use <= instead of < to ensure today is included, but we want >= today, so keep <
          if (itemDate.getTime() < today.getTime()) return;
          
          const normalizedStatus = String(item?.status ?? '').toLowerCase();
          const status: ListingCalendarDayStatus =
            normalizedStatus === 'booked'
              ? 'Blocked'
              : normalizedStatus === 'blocked'
                ? 'Blocked'
                : normalizedStatus === 'hold'
                  ? 'Hold'
                  : normalizedStatus === 'turnover'
                    ? 'Turnover'
                    : 'Available';

          // Store status for rendering
          newDateStatusMap.set(itemISO, status);

          if (
            typeof item?.minStayArrival === 'number' &&
            Number.isFinite(item.minStayArrival) &&
            item.minStayArrival >= 1
          ) {
            newPerDateMinStayMap.set(itemISO, Math.max(1, Math.floor(item.minStayArrival)));
          }

          const hints = [
            item?.closedToArrival ? 'No check-in on this day' : '',
            item?.closedToDeparture ? 'No check-out on this day' : '',
            (item?.minStayArrival ?? 0) > 1 ? `${Math.floor(item.minStayArrival!)} nights minimum if you check in on this day` : '',
          ].filter(Boolean);
          if (hints.length > 0) newDayHintMap.set(itemISO, hints.join('. '));

          // Update blockedSet for backward compatibility with existing logic
          // Booked, Blocked and Hold dates should be in blockedSet (all are non-selectable). Turnover is bookable.
          const isBlocked =
            status === 'Blocked' ||
            status === 'Hold';
          
          if (isBlocked) {
            newBlockedDates.add(itemISO);
          }
        });
        
        setBlockedSet(newBlockedDates);
        setDateStatusMap(newDateStatusMap);
        setPerDateMinStayMap(newPerDateMinStayMap);
        setDayHintMap(newDayHintMap);
        // TASK-4830: a successful load means the maps are authoritative again — clear any
        // prior failure so Reserve is re-enabled (or correctly gated by real blocked dates).
        setAvailabilityFailed(false);
        setBookedDates(Array.from(newBlockedDates).map(date => new Date(date)));
        // Founder ruling 2026-10-21: plain words — no "Turnover", "blocked" or "on hold" in front of guests.
        setStatusMessage(
          newBlockedDates.size > 0
            ? t('r5.unit.greyDatesUnavailable')
            : t('r5.unit.allDatesAvailable')
        );
      } catch (error) {
        // A cancelled request (StrictMode double-mount / unmount abort) is NOT a real
        // failure — leave existing availability state untouched and do not fail-close.
        const isCancelled = error instanceof Error && error.name === 'AbortError';
        if (isCancelled || !isActive) return;

        // TASK-4830: every other error (404 / CORS / `Failed to fetch` / 5xx / JSON parse)
        // is a genuine failure. Previously these were swallowed silently, leaving the empty
        // dateStatusMap/blockedSet to read as "all nights open" with Reserve still enabled —
        // a guest could reserve already-booked nights and only hit a later server 409 (if any).
        // Fail CLOSED instead: flag the failure so the Reserve button disables and a retry is
        // offered. Do NOT confuse this with the loading window (TASK-4277 — never gated).
        const errorMessage = (error as { message?: string })?.message ?? String(error);
        const is404 = errorMessage.includes('HTTP 404') || errorMessage.includes('404');
        const isCors = errorMessage.includes('CORS') || errorMessage.includes('Failed to fetch');
        // Keep the noisy console.error only for genuinely unexpected errors; 404/CORS are
        // known-transient shapes (cold F1 dev API, cross-origin) and stay quiet.
        if (!is404 && !isCors) {
          console.error('Error fetching blocked dates:', error);
        }
        setAvailabilityFailed(true);
        setStatusMessage('');
        // Allow a manual retry to re-issue the GET for the same range: the effect early-returns
        // when lastAvailabilityKeyRef still holds this URL, so clear it here (the retry handler
        // bumps availabilityRefreshNonce to re-run the effect).
        lastAvailabilityKeyRef.current = null;
      }
    };

    fetchBlockedDates();
    
    return () => {
      isActive = false;
    };
    // availabilityRange is memoized and stable; rely on lastAvailabilityKeyRef deduplication for same requests
  }, [listingId, isBookingDisabled, availabilityRange, today, availabilityRefreshNonce, verifiedTenantSlug]);

  // TASK-4830: manual retry after an availability-fetch failure. Clear the dedup key (the fetch
  // effect early-returns while lastAvailabilityKeyRef still holds this URL) and bump the nonce so
  // the effect re-runs and re-issues the GET. `availabilityFailed` stays true until a load
  // succeeds, so Reserve remains fail-closed through the retry's loading window.
  const handleAvailabilityRetry = useCallback(() => {
    lastAvailabilityKeyRef.current = null;
    setAvailabilityRefreshNonce((n) => n + 1);
  }, []);

  // Fetch per-day calendar pricing so price updates when user selects dates.
  // Fetch on mount and when calendar opens or month changes; do not clear when calendar closes.
  //
  // TASK-4327: MERGE fetched months into the existing map instead of replacing it wholesale.
  // Calendar open resets `shownDate` to today (below), which re-fires this effect for
  // months 0-2 from today. A prior `setCalendarDailyPrices(result.dateToPrice)` REPLACE
  // wiped out any far-out months a guest had already selected/priced, so
  // `selectedRangeTotalFromCalendar` fell back to today's rate for a range 4+ months out —
  // silently changing the displayed total on nothing but a close/reopen. Each server
  // response is authoritative for its OWN date range (30s cache per PricingController), so
  // merging never leaves stale data for the months it actually returns.
  useEffect(() => {
    if (!listingId || String(listingId).trim() === '') return;
    const controller = new AbortController();
    const gen = calendarOpenFetchGenRef.current;
    const trackOpen = openCalendarRef.current && hasRangeRef.current;
    if (trackOpen) beginCalendarOpenPricingFetch(gen);
    setCalendarPricingLoading(true);
    // TASK-101920: clear error flag when starting a new fetch so transient failures don't
    // permanently disable the button. We'll re-set it only if this specific fetch fails.
    setShownMonthPricingFailed(false);
    fetchCalendarPricing(listingId, shownMonthIso, 3, controller.signal, verifiedTenantSlug)
      .then((result) => {
        setCalendarDailyPrices((prev) => new Map([...prev, ...result.dateToPrice]));
        if (result.convenienceFeePercent != null) setCalendarConvenienceFeePercent(result.convenienceFeePercent);
        setShownMonthPricingFailed(false);
        pricingAutoRetriesRef.current.month = 0;
      })
      .catch((error: unknown) => {
        // Fetch failure: leave any already-merged prices in place rather than clearing the
        // whole map (a transient failure for the current month shouldn't blank out prices
        // already fetched for the selected range).
        // TASK-4303: flag a genuine failure (not an unmount/StrictMode abort) so the
        // pricing-pending gate below can degrade to the fallback estimate instead of
        // holding the skeleton forever.
        // A fetch that was superseded (the effect re-ran, or unmounted) says nothing about the CURRENT stay: it must neither
        // raise the failure flag a newer fetch just cleared nor spend the automatic retry.
        if ((error as Error)?.name !== 'AbortError' && !controller.signal.aborted) {
          setShownMonthPricingFailed(true);
          scheduleAutomaticPricingRetry('month');
        }
      })
      .finally(() => {
        setCalendarPricingLoading(false);
        if (trackOpen) endCalendarOpenPricingFetch(gen);
      });
    return () => controller.abort();
  }, [listingId, shownMonthIso, verifiedTenantSlug, pricingRetryNonce, scheduleAutomaticPricingRetry]);

  // TASK-4327: when a range is selected, ensure ITS months are (re-)fetched on calendar
  // open — not just the 3 months from `shownMonthIso` (which resets to today's month on
  // every open, see the shownDate-reset effect above). Without this, a far-out selected
  // range's prices could go stale (past the 30s server cache TTL) across a close/reopen
  // with no refetch to correct them, since `shownMonthIso` may not itself change value if
  // the calendar happened to already be showing today's month before this open.
  useEffect(() => {
    if (!openCalendar) return;
    if (!listingId || String(listingId).trim() === '') return;
    if (!dateRange.startDate || !dateRange.endDate) return;
    const selectedMonthIso = toCalendarISO(startOfMonth(dateRange.startDate));
    if (selectedMonthIso === shownMonthIso) return; // already covered by the effect above
    const controller = new AbortController();
    const gen = calendarOpenFetchGenRef.current;
    beginCalendarOpenPricingFetch(gen);
    fetchCalendarPricing(listingId, selectedMonthIso, 3, controller.signal, verifiedTenantSlug)
      .then((result) => {
        setCalendarDailyPrices((prev) => new Map([...prev, ...result.dateToPrice]));
        if (result.convenienceFeePercent != null) setCalendarConvenienceFeePercent(result.convenienceFeePercent);
      })
      .catch(() => {
        // Leave existing prices in place; selectedRangeTotalFromCalendar's own
        // effectiveDailyPricing fallback covers a fully-failed fetch.
      })
      .finally(() => {
        endCalendarOpenPricingFetch(gen);
      });
    return () => {
      controller.abort();
    };
  }, [openCalendar, listingId, dateRange.startDate, dateRange.endDate, shownMonthIso, verifiedTenantSlug]);

  // TASK-4303: does every night of the selected range have a REAL per-date price from the
  // pricing API? Until then, any total the widget could compute rides on the base-rate
  // fallback (no weekend uplift) with a ₹0 processing fee — the exact provisional number
  // that later "jumps" +~12% once the API resolves. Used below to hold a loading skeleton
  // instead of that misleading number.
  const selectedRangeNightsPriced = useMemo(() => {
    if (!dateRange.startDate || !dateRange.endDate) return false;
    let d = startOfCalendarDay(dateRange.startDate);
    const end = startOfCalendarDay(dateRange.endDate);
    if (end.getTime() <= d.getTime()) return false;
    while (d.getTime() < end.getTime()) {
      if (!calendarDailyPrices.has(toCalendarISO(d))) return false;
      d = addDays(d, 1);
    }
    return true;
  }, [dateRange.startDate, dateRange.endDate, calendarDailyPrices]);

  // TASK-4303: ensure the SELECTED range's months get fetched even when the guest never opens
  // the calendar (e.g. dates hydrated from ?checkIn=&checkOut= URL params for a range beyond
  // the mount-fetched 3-month window). Without this, such a range would previously show the
  // silent base-rate fallback total — and with the pending gate below it would instead hold
  // the skeleton forever, since no fetch would ever cover its nights.
  const selectedStartMonthIso = dateRange.startDate ? toCalendarISO(startOfMonth(dateRange.startDate)) : null;
  useEffect(() => {
    if (!listingId || String(listingId).trim() === '') return;
    if (!selectedStartMonthIso || !dateRange.endDate) return;
    if (selectedRangeNightsPriced) return; // already covered by a prior fetch
    if (selectedStartMonthIso === shownMonthIso) return; // covered by the mount/month effect above
    const controller = new AbortController();
    // TASK-101920: clear error flag when starting a new fetch so transient failures don't
    // permanently disable the button. We'll re-set it only if this specific fetch fails.
    setSelectedRangePricingFailed(false);
    fetchCalendarPricing(listingId, selectedStartMonthIso, 3, controller.signal, verifiedTenantSlug)
      .then((result) => {
        setCalendarDailyPrices((prev) => new Map([...prev, ...result.dateToPrice]));
        if (result.convenienceFeePercent != null) setCalendarConvenienceFeePercent(result.convenienceFeePercent);
        setSelectedRangePricingFailed(false);
        pricingAutoRetriesRef.current.range = 0;
      })
      .catch((error: unknown) => {
        if ((error as Error)?.name !== 'AbortError' && !controller.signal.aborted) {
          setSelectedRangePricingFailed(true);
          scheduleAutomaticPricingRetry('range');
        }
      });
    return () => controller.abort();
  }, [listingId, selectedStartMonthIso, dateRange.endDate, selectedRangeNightsPriced, shownMonthIso, verifiedTenantSlug, pricingRetryNonce, scheduleAutomaticPricingRetry]);

  // TASK-7491: fetch per-day `bookable` (rate-sync-authority opt-out) so the calendar can fail
  // closed on a date with no usable inbound rate — never a guessed price. Three effects mirror
  // the three fetchCalendarPricing effects above exactly (same mount/open/hydrated-range
  // triggers, same 3-month window) but are a FULLY SEPARATE fetch/state pair, not merged into
  // an existing one: two independent async sources writing the same state race (see
  // `fetchBlockedDates` above, which REPLACES blockedSet wholesale on every resolve — adding a
  // second writer there would silently clobber whichever effect settles last). This endpoint is
  // pricing-shaped like `/pricing/breakdown`, so on fetch failure it stays best-effort (leaves
  // whatever's already known in place) rather than fail-closing Reserve the way TASK-4830's
  // availability-calendar failure does — that flag is reserved for the booking-CONFLICT source
  // of truth, not this rate-usability signal.
  const mergeAvailabilityRates = useCallback((days: { date: string; bookable: boolean; roomsAvailable?: number }[]) => {
    if (days.length === 0) return;
    setDateBookabilityMap((prev) => {
      const next = new Map(prev);
      for (const day of days) next.set(day.date, day.bookable);
      return next;
    });
    // HSL-011: remember the per-night free count - beds, for a dorm only. Same last-write-wins merge as above.
    if (!isDorm) return;
    setDateRoomsAvailableMap((prev) => {
      const next = new Map(prev);
      for (const day of days) {
        if (typeof day.roomsAvailable === 'number' && Number.isFinite(day.roomsAvailable)) {
          next.set(day.date, day.roomsAvailable);
        }
      }
      return next;
    });
  }, [isDorm]);

  useEffect(() => {
    if (!listingId || String(listingId).trim() === '') return;
    const controller = new AbortController();
    fetchAvailabilityRatesForMonths(listingId, shownMonthIso, 3, controller.signal)
      .then(mergeAvailabilityRates)
      .catch((error: unknown) => {
        if ((error as Error)?.name !== 'AbortError') {
          console.error('Error fetching availability-rates:', error);
        }
      });
    return () => controller.abort();
  }, [listingId, shownMonthIso, mergeAvailabilityRates]);

  useEffect(() => {
    if (!openCalendar) return;
    if (!listingId || String(listingId).trim() === '') return;
    if (!dateRange.startDate || !dateRange.endDate) return;
    const selectedMonthIso = toCalendarISO(startOfMonth(dateRange.startDate));
    if (selectedMonthIso === shownMonthIso) return; // already covered by the effect above
    const controller = new AbortController();
    fetchAvailabilityRatesForMonths(listingId, selectedMonthIso, 3, controller.signal)
      .then(mergeAvailabilityRates)
      .catch(() => {
        // Best-effort; leave whatever's already known in dateBookabilityMap in place.
      });
    return () => controller.abort();
  }, [openCalendar, listingId, dateRange.startDate, dateRange.endDate, shownMonthIso, mergeAvailabilityRates]);

  useEffect(() => {
    if (!listingId || String(listingId).trim() === '') return;
    if (!selectedStartMonthIso || !dateRange.endDate) return;
    if (selectedStartMonthIso === shownMonthIso) return; // covered by the mount/month effect above
    const controller = new AbortController();
    fetchAvailabilityRatesForMonths(listingId, selectedStartMonthIso, 3, controller.signal)
      .then(mergeAvailabilityRates)
      .catch(() => {
        // Best-effort; leave whatever's already known in dateBookabilityMap in place.
      });
    return () => controller.abort();
  }, [listingId, selectedStartMonthIso, dateRange.endDate, shownMonthIso, mergeAvailabilityRates]);

  // TASK-4322: previously fetched a "LOS discount" here via the calendar breakdown client and
  // rendered it as a "Long-stay discount" row — but that value was actually the summed
  // per-day tenant GLOBAL discount (CalendarPricingDayDto has no genuine LOS field), and
  // it was being subtracted a SECOND time from `breakdownPrice` below, which is already
  // discount-net (see fetchCalendarPricing's `actualPrice = base - discount`,
  // src/api/pricingClient.ts). That double subtraction understated the displayed total
  // vs. the server's charged amount. Removed entirely until TASK-571 wires a real
  // per-day LOS field into the calendar pricing DTO — at which point this should fetch
  // and render genuine LOS data instead of re-deriving it from the global discount.

  const gstRangeStartIso = dateRange?.startDate ? toCalendarISO(dateRange.startDate) : null;
  const gstRangeEndIso = dateRange?.endDate ? toCalendarISO(dateRange.endDate) : null;

  // MRP-086 / MRP-106: Active child ages from BookingContext or ?childAges= URL query param
  const activeChildAges = useMemo<number[]>(() => {
    if (Array.isArray(booking.childAges)) {
      return booking.childAges
        .filter((a) => Number.isFinite(a) && a >= 0 && a <= 17)
        .map((a) => Math.floor(a));
    }
    try {
      const raw = new URLSearchParams(window.location.search).get('childAges');
      if (raw) {
        return raw
          .split(',')
          .map((s) => Number(s.trim()))
          .filter((a) => Number.isFinite(a) && a >= 0 && a <= 17)
          .map((a) => Math.floor(a));
      }
    } catch {
      // ignore
    }
    return [];
  }, [booking.childAges]);
  const activeChildAgesKey = activeChildAges.join(',');

  // GCP-021: search passes children as a count (?children=1) with no ages. Show them as children and let the guest pick each age
  // (each starts where the "+" button starts it), instead of counting them as adults.
  const childrenFromSearchApplied = useRef(false);
  // GCP-028: the infants picked in search travel with the stay to checkout. They are outside the guest count and change nothing here.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!params.has('infants') && !params.has('guests')) return;
    updateBooking({ infants: Math.max(0, Math.min(5, Math.floor(Number(params.get('infants')) || 0))) });
  }, [updateBooking]);
  useEffect(() => {
    if (childrenFromSearchApplied.current) return;
    childrenFromSearchApplied.current = true;
    if ((isDorm && normalizedMaxChildren === null) || effectiveMaxGuests <= 1) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('childAges')) return;
    const asked = Math.floor(Number(params.get('children')));
    if (!Number.isFinite(asked) || asked < 1) return;
    if (isAdultsOnlyRoom || effectiveMaxChildren <= 0) {
      if (activeChildAges.length > 0) syncChildAges([]);
      return;
    }
    const count = Math.min(asked, effectiveMaxChildren);
    const askedAdults = Math.floor(Number(params.get('adults')) || 0);
    const boundedAdults = Math.min(effectiveMaxAdults, Math.max(1, askedAdults || 1));
    const party = Math.max(Math.floor(Number(params.get('guests')) || 0), boundedAdults + count);
    const maxTotalForSplit = Math.min(maxNonInfantGuests, effectiveMaxAdults + count);
    const total = Math.min(maxTotalForSplit, Math.max(count + 1, party));
    // Ages the guest already picked on this site are kept.
    syncChildAges(Array.from({ length: count }, (_, i) => activeChildAges[i] ?? 6));
    setGuests(total);
    updateBooking({ guests: total });
  }, [isDorm, normalizedMaxChildren, effectiveMaxGuests, maxNonInfantGuests, effectiveMaxAdults, effectiveMaxChildren, isAdultsOnlyRoom, activeChildAges, syncChildAges, updateBooking]);

  // NEW-GCP-114 / R11-P22 Row 8: Keep child ages and adult count clamped whenever maxAdults/maxChildren tighten after hydration (rooms & dorms).
  useEffect(() => {
    if (activeChildAges.length > effectiveMaxChildren) {
      const trimmed = activeChildAges.slice(0, effectiveMaxChildren);
      syncChildAges(trimmed);
      setGuests((current) => Math.max(1, Math.min(maxNonInfantGuests, current - (activeChildAges.length - trimmed.length))));
    }
  }, [activeChildAges, effectiveMaxChildren, maxNonInfantGuests, syncChildAges]);

  useEffect(() => {
    if (normalizedMaxAdults === null) return;
    const maxAllowedTotal = Math.min(maxNonInfantGuests, effectiveMaxAdults + activeChildAges.length);
    setGuests((current) => (current > maxAllowedTotal ? Math.max(1, maxAllowedTotal) : current));
  }, [normalizedMaxAdults, effectiveMaxAdults, activeChildAges.length, maxNonInfantGuests]);

  const quoteKey = gstRangeStartIso && gstRangeEndIso
    ? `${gstRangeStartIso}|${gstRangeEndIso}|${selectedRatePlanId ?? ''}|${guests}|${activeChildAgesKey}|${activeInfants}`
    : null;

  // TASK-4331: fetch the server's own GST slab/amount for the selected range instead of
  // re-deriving 5%/18% client-side from a pre-adjustment per-night rate. The calendar
  // pricing endpoint (`fetchCalendarPricing`, used for `perNightForDisplay` below) only
  // knows base/weekend/override rate minus the tenant global discount — it has no idea
  // about LOS, last-minute, or min-price-floor adjustments. The server's charged GST
  // (`PricingService.GetPublicBreakdownAsync`, same call `RazorpayPaymentService` uses to
  // build the order) decides the slab from the per-night rate AFTER those adjustments.
  // Near the ₹7,500 boundary the two bases can pick different slabs, so we fetch the
  // server's real value here and prefer it; the client-derived slab below remains only as
  // a fallback while this request is in flight or if it fails.

  // MRP-002: Fetch active public rate plans for this listing & date range.
  useEffect(() => {
    if (isDorm || !listingId || cotAvailable === false) {
      setCotAvailability(null);
      return;
    }
    if (cotAvailable !== true && (!gstRangeStartIso || !gstRangeEndIso)) {
      return;
    }
    const controller = new AbortController();
    void fetchListingCotAvailability(
      listingId,
      gstRangeStartIso,
      gstRangeEndIso,
      verifiedTenantSlug,
      controller.signal,
    ).then((result) => {
      if (!controller.signal.aborted && result) {
        setCotAvailability(result);
      }
    });
    return () => controller.abort();
  }, [isDorm, listingId, cotAvailable, gstRangeStartIso, gstRangeEndIso, verifiedTenantSlug]);

  useEffect(() => {
    if (!listingId || String(listingId).trim() === '') {
      setPublicRatePlans([]);
      return;
    }
    const controller = new AbortController();
    const ratePlansPromise = unlockedRateCode || activeInfants > 0
      ? fetchPublicListingRatePlans(
          listingId,
          gstRangeStartIso,
          gstRangeEndIso,
          guests,
          controller.signal,
          verifiedTenantSlug,
          activeChildAges.length > 0 ? activeChildAges : null,
          unlockedRateCode ?? null,
          activeInfants > 0 ? activeInfants : null,
        )
      : fetchPublicListingRatePlans(
          listingId,
          gstRangeStartIso,
          gstRangeEndIso,
          guests,
          controller.signal,
          verifiedTenantSlug,
          activeChildAges.length > 0 ? activeChildAges : null,
        );
    ratePlansPromise
      .then((plans) => {
        if (controller.signal.aborted) return;
        setPublicRatePlans(plans);
        setPublicRatePlansStayKey(`${gstRangeStartIso}|${gstRangeEndIso}|${guests}|${activeChildAgesKey}|${unlockedRateCode ?? ''}|${activeInfants}`);
        setSelectedRatePlanId((prev) => {
          if (prev != null && plans.some((p) => p.id === prev)) return prev;
          // PRICE-016: a guest who arrived through a travel agent's link starts on the agent's rate.
          const agentRate = plans.find((p) => p.isAgentRate);
          if (agentRate) return agentRate.id;
          // MRP-111: when a private promo code unlocked a plan, prefer it on refresh.
          const unlockedPrivate = unlockedRateCode
            ? plans.find((p) => p.isPrivatePromoUnlocked || p.visibilityMode?.toLowerCase() === 'privatepromo')
            : null;
          if (unlockedPrivate) return unlockedPrivate.id;
          const def = plans.find((p) => p.isDefault) ?? plans[0];
          const nextId = def ? def.id : null;
          // GUEST-151: when auto-selecting the Default plan on initial hydration, the server's
          // initial quote (ratePlanId=null) ALREADY priced the Default plan. Carry its settled key
          // forward onto the resolved default ratePlanId so Reserve activates immediately instead
          // of stalling behind a second sequential breakdown round-trip.
          if (prev == null && nextId != null && def?.isDefault && gstRangeStartIso && gstRangeEndIso) {
            const defaultNullKey = `${gstRangeStartIso}|${gstRangeEndIso}||${guests}|${activeChildAgesKey}|${activeInfants}`;
            const adoptedKey = `${gstRangeStartIso}|${gstRangeEndIso}|${nextId}|${guests}|${activeChildAgesKey}|${activeInfants}`;
            setServerPriceBreakdownKey((k) => (k === defaultNullKey ? adoptedKey : k));
            setQuoteSettledKey((k) => (k === defaultNullKey ? adoptedKey : k));
          }
          return nextId;
        });
      })
      .catch(() => {
        // Best-effort — keep existing plans or fall back to single-rate flow
      });
    return () => controller.abort();
  }, [listingId, gstRangeStartIso, gstRangeEndIso, guests, verifiedTenantSlug, activeChildAgesKey, unlockedRateCode, activeInfants]);

  useEffect(() => {
    if (!listingId || String(listingId).trim() === '') {
      setServerPriceBreakdown(null);
      setServerPriceBreakdownKey(null);
      return;
    }
    if (!gstRangeStartIso || !gstRangeEndIso) {
      setServerPriceBreakdown(null);
      setServerPriceBreakdownKey(null);
      return;
    }
    // GUEST-193: the rate-plans answer already carries this plan's quote for these exact dates and guests (same engine as
    // guest-breakdown): use it at once instead of asking again, so the box never waits on a second round trip.
    const embeddedQuote =
      quoteRetryNonce === 0 &&
      publicRatePlansStayKey === `${gstRangeStartIso}|${gstRangeEndIso}|${guests}|${activeChildAgesKey}|${unlockedRateCode ?? ''}|${activeInfants}` &&
      selectedRatePlanId != null
        ? publicRatePlans.find((p) => p.id === selectedRatePlanId)?.guestQuote ?? null
        : null;
    if (embeddedQuote && embeddedQuote.finalAmount != null && embeddedQuote.finalAmount > 0) {
      quoteAutoRetriedKeyRef.current = null;
      setServerPriceBreakdown(embeddedQuote);
      setServerPriceBreakdownKey(quoteKey);
      setQuoteRefused(null);
      setQuoteSettledKey(quoteKey);
      return undefined;
    }
    const controller = new AbortController();
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    fetchGuestPriceBreakdown(
      listingId,
      gstRangeStartIso,
      gstRangeEndIso,
      controller.signal,
      selectedRatePlanId,
      guests,
      verifiedTenantSlug,
      null,
      null,
      activeChildAges.length > 0 ? activeChildAges : null,
      // An explicit "Try again" must really ask again, never reuse a recent answer.
      {
        bypassCache: quoteRetryNonce > 0,
        ...(activeInfants > 0 ? { infants: activeInfants } : {}),
      },
    )
      .then((b) => {
        if (controller.signal.aborted) return;
        quoteAutoRetriedKeyRef.current = null;
        setServerPriceBreakdown(b);
        setServerPriceBreakdownKey(quoteKey);
        setQuoteRefused(null);
        setQuoteSettledKey(quoteKey);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return; // superseded by a newer stay: its own answer decides
        // "This room has no price yet" (409) is an answer. Anything else is a failed request: ask once more before telling the guest.
        if (!isPricingNotConfiguredError(err) && quoteAutoRetriedKeyRef.current !== quoteKey) {
          quoteAutoRetriedKeyRef.current = quoteKey;
          retryTimer = setTimeout(() => setQuoteRetryNonce((n) => n + 1), PRICING_AUTO_RETRY_DELAY_MS);
          return; // not settled: no total is shown and Reserve waits until the second answer
        }
        setServerPriceBreakdown(null);
        setServerPriceBreakdownKey(null);
        setQuoteRefused(isPricingNotConfiguredError(err) ? { key: quoteKey, message: err.message } : null);
        setQuoteSettledKey(quoteKey);
      });
    return () => {
      controller.abort();
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [listingId, gstRangeStartIso, gstRangeEndIso, selectedRatePlanId, guests, verifiedTenantSlug, quoteKey, activeChildAgesKey, quoteRetryNonce, publicRatePlans, publicRatePlansStayKey, unlockedRateCode, activeInfants]);

  // CLU-038: Multi-room direct website checkout options & selection state.
  const multiRoomTenantAllow = (tenantContext !== undefined ? tenantContext : getTenantContext())?.allowMultiRoomBooking === true;
  const [multiRoomOpen, setMultiRoomOpen] = useState(false);
  const [multiRoomOptions, setMultiRoomOptions] = useState<MultiRoomOptionsResponse | null>(null);
  const [multiRoomLoading, setMultiRoomLoading] = useState(false);
  const [selectedExtraRooms, setSelectedExtraRooms] = useState<MultiRoomOption[]>([]);
  const [selectedParentChildRooms, setSelectedParentChildRooms] = useState<ChildRoomPreview[]>([]);
  const [multiRoomSubmitting, setMultiRoomSubmitting] = useState(false);

  useEffect(() => {
    setSelectedExtraRooms([]);
    setSelectedParentChildRooms([]);
    // GCP-022: a dorm also needs the hostel's other dorms, to know how many beds the hostel has free for these dates.
    if ((!multiRoomTenantAllow && !isDorm) || !gstRangeStartIso || !gstRangeEndIso) {
      setMultiRoomOptions(null);
      return;
    }
    const idNum = Number(listingId);
    if (!Number.isFinite(idNum) || idNum <= 0) return;
    const ac = new AbortController();
    setMultiRoomLoading(true);
    fetchMultiRoomOptions(idNum, gstRangeStartIso, gstRangeEndIso, verifiedTenantSlug, ac.signal)
      .then((res) => {
        if (!ac.signal.aborted) setMultiRoomOptions(res);
      })
      .catch(() => {
        if (!ac.signal.aborted) setMultiRoomOptions(null);
      })
      .finally(() => {
        if (!ac.signal.aborted) setMultiRoomLoading(false);
      });
    return () => ac.abort();
  }, [multiRoomTenantAllow, isDorm, listingId, gstRangeStartIso, gstRangeEndIso, verifiedTenantSlug]);

  // GCP-022: "+" stops at the beds the hostel has free: this dorm's, plus the other dorms one order may hold. While those numbers are
  // loading or cannot be read, the cap stays as it was (never under 12, so a group can ask for a split: GCP-022, 5 Dec group split).
  const dormUsualStop = Math.max(dormMaxBeds, 12);
  const dormFreeInHostel =
    isDorm && dormBedsLeft != null && !multiRoomLoading && multiRoomOptions != null
      ? dormBedsLeft +
        (multiRoomOptions.enabled ? multiRoomOptions.rooms : [])
          .filter((room) => isHostelDormType(room.accommodationType, room.quantity, room.isDorm))
          .map(getRoomFreeCapacity)
          .sort((a, b) => b - a)
          .slice(0, Math.max(0, (multiRoomOptions.maxRoomsPerBooking ?? 4) - 1))
          .reduce((sum, beds) => sum + beds, 0)
      : null;
  const dormStopBase = dormFreeInHostel == null ? dormUsualStop : Math.max(1, Math.min(dormUsualStop, dormFreeInHostel));
  const dormStop = Math.max(
    1,
    Math.min(
      dormStopBase,
      infantsCountTowardGuestLimit && countedInfants > 0 ? maxNonInfantGuests : dormStopBase,
      normalizedMaxAdults !== null ? effectiveMaxAdults + activeChildAges.length : dormStopBase,
    ),
  );
  const dormStoppedByFreeBeds = dormFreeInHostel != null && dormFreeInHostel < dormUsualStop && guests >= dormStop;

  const isCheckInAllowed = (date: Date) => {
  // `date` is a CALENDAR-basis cell from AtlasBookingCalendar — key it through the same
  // helper the grid uses (utils/date.ts). Routing it through an instant→IST conversion
  // instead evaluated the PREVIOUS night for every guest east of UTC+05:30.
  const iso = toCalendarISO(date);
  
  // Check status from dateStatusMap (from GET API response)
  const status = dateStatusMap.get(iso);
  if (status === 'Blocked' || status === 'Hold') {
    return false; // blocked/hold dates never allow check-in
  }
  
  // Also check blockedSet for backward compatibility
  if (blockedSet.has(iso)) return false; // blocked dates never check-in

  // TASK-7491: a date with no usable inbound rate is never a valid check-in — fail closed on
  // price, same posture as a Blocked/Hold date.
  if (dateBookabilityMap.get(iso) === false) return false;

  // Allow check-in if previous date is blocked or it's today
  const prevDayISO = toCalendarISO(addDays(date, -1));
  const prevStatus = dateStatusMap.get(prevDayISO);
  if (prevStatus === 'Blocked' || prevStatus === 'Hold' || blockedSet.has(prevDayISO)) {
    return true;
  }
  return true; // otherwise normal
};

  const disabledDay = useCallback((date: Date) => {
  // `date` is a CALENDAR-basis cell from AtlasBookingCalendar (see utils/date.ts). It must be
  // normalised and keyed on that basis: converting it as if it were an instant made this gate
  // read the PREVIOUS night for every guest east of UTC+05:30, so the night the guest saw and
  // clicked was never the night whose availability was actually checked.
  const normalized = startOfCalendarDay(date);

  // Disable past dates
  if (normalized.getTime() < today.getTime()) return true;

  const iso = toCalendarISO(normalized);

  // TASK-7491: a date with no usable inbound rate (beyond the carry-forward cap, or no prior
  // rate at all) is never selectable — fail closed on price, unconditionally (no checkout
  // exemption like the Blocked/Hold branch below: this isn't a booking conflict, it's "Atlas
  // does not know what to charge for this night"). MonthGrid reads this same disabledDay to
  // suppress the day's price display too (state becomes 'unavailable' — see
  // AtlasBookingCalendar.tsx MonthGrid: price is only shown for non-past, non-unavailable cells).
  if (dateBookabilityMap.get(iso) === false) return true;

  // Get status from dateStatusMap (from GET API response)
  const status = dateStatusMap.get(iso);
  const isBlockedOrHold = status === 'Blocked' || status === 'Hold' || blockedSet.has(iso);

  if (!isBlockedOrHold) {
    return false; // all other dates are selectable
  }

  // TASK-4326: checkout is exclusive — a candidate date blocked by the NEXT booking (or a
  // hold) is still a valid CHECKOUT as long as every NIGHT strictly between startDate and
  // the candidate is free (doesRangeIntersectBlocked treats [checkIn, checkOut) correctly).
  // The old rule only exempted candidate === startDate+1, so any back-to-back stay longer
  // than 1 night (e.g. check-in D-2, blocked date D as checkout, nights D-2/D-1 free) was
  // unbookable even though the validator in handleRangeChange already accepts it. Still
  // disabled as a CHECK-IN date — this only exempts candidates that could be a checkout for
  // the currently-selected startDate.
  if (dateRange.startDate && normalized.getTime() > startOfCalendarDay(dateRange.startDate).getTime()) {
    const startISO = toCalendarISO(dateRange.startDate);
    if (!doesRangeIntersectBlocked(startISO, iso, blockedSet)) {
      return false; // valid checkout — nights in between are all free
    }
  }

  return true; // disable blocked/hold dates otherwise (including as a check-in candidate)
}, [blockedSet, dateStatusMap, dateBookabilityMap, today, dateRange.startDate]);

const handleRangeChange = (next: AtlasDateRangePickerValue) => {
  setDateError(null);
  const { startDate, endDate } = next;

  if (!startDate) {
    setDateRange(next);
    return;
  }

  // First click → start date
  if (!endDate) {
    // Prevent selecting blocked date as check-in
    if (!isCheckInAllowed(startDate)) {
      setDateError(t('r5.unit.cannotCheckIn'));
      return;
    }
    setDateRange({ startDate, endDate: null });
    return;
  }

  const startCal = startOfCalendarDay(startDate);
  const endCal = startOfCalendarDay(endDate);
  if (endCal.getTime() <= startCal.getTime()) {
    setDateError(t('r5.unit.checkOutAfterCheckIn'));
    return;
  }

  // differenceInCalendarDays, not an epoch-millis divide: on the calendar basis a guest whose
  // local zone crosses a DST boundary mid-stay has days that are 23h or 25h long.
  const selectedNights = differenceInCalendarDays(endCal, startCal);
  const effectiveRangeMinStay = getEffectiveMinStayForDate(startCal);
  if (effectiveRangeMinStay > 1 && selectedNights < effectiveRangeMinStay) {
    setDateError(t('r5.unit.minStayNights', { nights: effectiveRangeMinStay }));
    return;
  }

  if (minAdvanceDays > 0) {
    const minCheckin = addDays(today, minAdvanceDays);
    if (startCal < minCheckin) {
      setDateError(minAdvanceDays !== 1 ? t('r5.unit.advanceNoticeMany', { days: minAdvanceDays }) : t('r5.unit.advanceNoticeOne', { days: minAdvanceDays }));
      return;
    }
  }

  // Check if range overlaps with any blocked/hold dates from either blockedSet or dateStatusMap.
  // dateStatusMap is the source of truth from the availability API, while blockedSet is a
  // cached set for performance. We must check both to catch dates that the API marks as
  // Blocked/Hold but haven't been added to blockedSet (e.g., new blocks created mid-session).
  const hasOverlap = checkInteriorNightOverlap(startCal, endCal);

  if (hasOverlap) {
    // Exception: allow single-day checkout if blocked/hold (check-out on blocked/hold date is allowed)
    const prevDay = addDays(startDate, 1);
    const endISOForCheck = toCalendarISO(endDate);
    if (
      endDate.getTime() === prevDay.getTime() &&
      (blockedSet.has(endISOForCheck) || dateStatusMap.get(endISOForCheck) === 'Blocked' || dateStatusMap.get(endISOForCheck) === 'Hold')
    ) {
      setDateRange({ startDate, endDate });
      // Auto-close calendar when both dates are selected
      setOpenCalendar(false);
      return;
    }
      setDateConflictError(t('r5.unit.datesOverlap'));
      if (listingId != null) {
        track('dates_unavailable', Number(listingId), {
          checkIn: toCalendarISO(startDate),
          checkOut: toCalendarISO(endDate),
          tenantSlug: verifiedTenantSlug,
        });
      }
      return;
    }

    setDateRange(next);
    // Auto-close calendar when both dates are selected
    setOpenCalendar(false);
    // TASK-1480 / DYN-039: funnel event when both dates are selected (carries dates + owning host tenant on marketplace)
    if (next.startDate && next.endDate && listingId != null) {
      track('select_dates', Number(listingId), {
        checkIn: toCalendarISO(next.startDate),
        checkOut: toCalendarISO(next.endDate),
        tenantSlug: verifiedTenantSlug,
      });
    }
};


  // TASK-5206: only nights are consumed downstream — do not invent client money totals.
  const priceDetails = useMemo(() => {
    const nights =
      dateRange.startDate && dateRange.endDate
        ? (() => {
            const s = startOfCalendarDay(dateRange.startDate);
            const e = startOfCalendarDay(dateRange.endDate);
            if (e.getTime() <= s.getTime()) return 0;
            return calculateNights(s, e);
          })()
        : 0;
    return { nights };
  }, [dateRange.startDate, dateRange.endDate]);

  const invalidIstStayRange = useMemo(() => {
    if (!dateRange.startDate || !dateRange.endDate) return false;
    const s = startOfCalendarDay(dateRange.startDate).getTime();
    const e = startOfCalendarDay(dateRange.endDate).getTime();
    if (e <= s) return true;
    // TASK-4285: a past-dated check-in (e.g. via URL params) is never bookable — disable Reserve
    // and suppress the price breakdown just as for an inverted range.
    if (s < today.getTime()) return true;
    return false;
  }, [dateRange.startDate, dateRange.endDate, today]);

  // TASK-4293: the selected check-in day is itself Blocked/Hold (turnover/cleaning window or an
  // explicit block). handleReserve already refuses these (formError), but that only fires AFTER a
  // click — mirror the same check reactively so the Reserve button can be disabled up front and the
  // guest gets clear prevention instead of a confusing post-click failure. Only needs startDate
  // (the check-in day itself is unavailable regardless of checkout); blank dates stay clickable
  // (TASK-4277) because this is false without a startDate.
  const checkinUnavailable = useMemo(() => {
    if (!dateRange.startDate) return false;
    const checkinISO = toCalendarISO(dateRange.startDate);
    const checkinStatus = dateStatusMap.get(checkinISO);
    // TASK-7491: OR in the no-usable-rate check — the selected check-in day itself has no
    // usable inbound rate (fail closed on price, same posture as Blocked/Hold).
    return checkinStatus === 'Blocked' || checkinStatus === 'Hold' || blockedSet.has(checkinISO) || dateBookabilityMap.get(checkinISO) === false;
  }, [dateRange.startDate, dateStatusMap, blockedSet, dateBookabilityMap]);

  const selectedRatePlan = useMemo(
    () => publicRatePlans.find((p) => p.id === selectedRatePlanId) ?? publicRatePlans[0] ?? null,
    [publicRatePlans, selectedRatePlanId],
  );

  // MRP-111: Handle private promo code unlock from PrivatePromoAndBlendedStayCard.
  const handlePrivatePromoUnlocked = useCallback((code: string, offers: PublicRatePlanOffer[]) => {
    setUnlockedRateCode(code);
    setUnlockedPrivateOffers(offers);
    if (offers.length > 0) {
      setSelectedRatePlanId(offers[0].id);
    }
  }, []);

  // MRP-111: Resolve nightly blended-stay breakdown from API blendedNights or mixed-rate plan pricing.
  const blendedStayNights = useMemo((): BlendedNightLine[] | undefined => {
    if (selectedRatePlan?.blendedNights && selectedRatePlan.blendedNights.length > 0) {
      return selectedRatePlan.blendedNights;
    }
    const unlockedWithNights = unlockedPrivateOffers.find(
      (o) => Array.isArray(o.blendedNights) && o.blendedNights.length > 0,
    );
    if (unlockedWithNights?.blendedNights && unlockedWithNights.blendedNights.length > 0) {
      return unlockedWithNights.blendedNights;
    }
    if (
      selectedRatePlan?.allowMixedRateBlendedStay &&
      dateRange.startDate &&
      dateRange.endDate
    ) {
      const start = startOfCalendarDay(dateRange.startDate);
      const end = startOfCalendarDay(dateRange.endDate);
      const defaultPlan = publicRatePlans.find((p) => p.isDefault);
      const promoRate = selectedRatePlan.effectiveNightlyRate || selectedRatePlan.baseNightlyRate;
      const lines: BlendedNightLine[] = [];
      let d = start;
      while (d.getTime() < end.getTime()) {
        const iso = toCalendarISO(d);
        const calRate = calendarDailyPrices.get(iso);
        const rate = calRate != null && calRate > 0 ? calRate : promoRate;
        const isPromoNight = promoRate > 0 && Math.abs(rate - promoRate) < 1;
        lines.push({
          date: iso,
          rate,
          sourcePlanName: isPromoNight
            ? selectedRatePlan.name
            : (defaultPlan?.name ?? selectedRatePlan.name),
          isPromoNight,
        });
        d = addDays(d, 1);
      }
      if (lines.length > 0) return lines;
    }
    return undefined;
  }, [selectedRatePlan, unlockedPrivateOffers, dateRange.startDate, dateRange.endDate, publicRatePlans, calendarDailyPrices]);

  const existingPublicPlanIds = useMemo(
    () => publicRatePlans.map((p) => p.id),
    [publicRatePlans],
  );

  const effectiveRatePlanCancellationTier = useMemo((): CancellationTier | null => {
    const policy = selectedRatePlan?.cancellationPolicy;
    if (policy === 'Flexible') return 'Flexible';
    if (policy === 'Moderate') return 'Moderate';
    if (policy === 'Firm' || policy === 'Strict') return 'Strict';
    return resolvedCancellationTier;
  }, [selectedRatePlan?.cancellationPolicy, resolvedCancellationTier]);

  const isSelectedRatePlanNonRefundable = selectedRatePlan?.cancellationPolicy === 'NonRefundable';

  // TASK-4334/TASK-4405: recompute the free-cancellation deadline whenever the guest's selected
  // check-in date, the listing's resolved cancellation tier, or the resolved grace hours changes.
  // Uses "now" as the booking-time estimate (the actual booking doesn't exist yet at this stage) —
  // same estimate posture the tier-only deadline already used pre-booking.
  const freeCancellationCopy = useMemo(() => {
    if (isSelectedRatePlanNonRefundable) return null;
    if (!dateRange.startDate) return null;
    return resolveFreeCancellationTrustCopy({
      checkInDate: dateRange.startDate,
      tier: effectiveRatePlanCancellationTier,
      windowHoursOverride: selectedRatePlan?.cancellationPolicy ? null : resolvedCancellationWindowHours,
      bookingCreatedAt: new Date(),
      graceHours: resolvedGraceHours,
      planSummary: selectedRatePlan?.cancellationSummary ?? null,
      serverDeadlineUtc: selectedRatePlan?.refundFreeUntilUtc ?? null, // TASK-1040050
    });
  }, [
    isSelectedRatePlanNonRefundable,
    selectedRatePlan?.cancellationSummary,
    selectedRatePlan?.refundFreeUntilUtc,
    dateRange.startDate,
    effectiveRatePlanCancellationTier,
    selectedRatePlan?.cancellationPolicy,
    resolvedCancellationWindowHours,
    resolvedGraceHours,
  ]);

  // TASK-7012: trust-strip sentence, or null when there is nothing truthful to say (a still-active
  // grace window with a lapsed tier deadline — the grace strip below carries that claim instead).
  const cancellationTrustText = isSelectedRatePlanNonRefundable
    ? 'Non-refundable rate — lowest price'
    : freeCancellationCopy?.trustMessage
      ?? (!dateRange.startDate ? 'Select check-in dates to see your free cancellation deadline' : null);

  // TASK-7012: grace hours we may DISCLOSE. Once a check-in date is picked we know whether the server
  // would void the grace window for these dates, so gate on the resolved value — `resolvedGraceHours`
  // only says the feature is on for this listing, not that this guest's dates qualify. Before a date
  // is picked there is nothing to void against, so the listing-level value carries generic copy.
  const disclosableGraceHours = isSelectedRatePlanNonRefundable
    ? null
    : dateRange.startDate
      ? freeCancellationCopy?.applicableGraceHours ?? null
      : resolvedGraceHours;

  // TASK-10300157: wait for a valid positive listingId before fetching daily-summary so the
  // booking box never fires the catalog-wide (`*`) request while PropertyDetails is still
  // resolving its listingId (matching Homepage_PropertyDetails.tsx & PropertyDetails.tsx).
  const dailySummaryListingId =
    listingId != null && String(listingId).trim() !== '' ? Number(listingId) : NaN;
  const hasValidDailySummaryListingId =
    Number.isFinite(dailySummaryListingId) && dailySummaryListingId > 0;
  const { loading: dailyPricingLoading, error: _dailyPricingError, getListingPricing } = useDailyPricingSummary(
    hasValidDailySummaryListingId ? dailySummaryListingId : undefined,
    { skip: !hasValidDailySummaryListingId },
  );
  const dailyPricing = useMemo(
    () => (hasValidDailySummaryListingId ? getListingPricing(dailySummaryListingId) : null),
    [hasValidDailySummaryListingId, dailySummaryListingId, getListingPricing],
  );

  /** When API has loaded, use its price (including 0). When API has not loaded or failed, we show 0. */
  const effectiveDailyPricing = dailyPricing;

  /** Sum of calendar daily prices for the selected date range (same as shown in calendar). */
  const selectedRangeTotalFromCalendar = useMemo(() => {
    if (!dateRange.startDate || !dateRange.endDate) return null;
    let total = 0;
    let d = startOfCalendarDay(dateRange.startDate);
    const end = startOfCalendarDay(dateRange.endDate);
    while (d.getTime() < end.getTime()) {
      const iso = toCalendarISO(d);
      const price = calendarDailyPrices.get(iso) ?? effectiveDailyPricing?.actualPrice ?? 0;
      total += price;
      d = addDays(d, 1);
    }
    return Math.round(total);
  }, [dateRange.startDate, dateRange.endDate, calendarDailyPrices, effectiveDailyPricing?.actualPrice]);

  // ---------- Fee calculations ----------

  // TASK-1645 / TASK-2870: Indian accommodation GST slab (5% ≤₹7,500/night, 18% above).
  // Room fare in breakdown is GST-exclusive base; GST is additive for transparency.

  // When API has loaded: use API price (or calendar sum). When API has not loaded: use 0.
  const hasSelectedRange = Boolean(dateRange.startDate && dateRange.endDate);
  const nightsGenuinelyTaken = availabilityConflict || checkinUnavailable;
  const crossSellCheckIn = dateRange.startDate ? toCalendarISO(dateRange.startDate) : null;
  const crossSellCheckOut = dateRange.endDate ? toCalendarISO(dateRange.endDate) : null;

  // HTL-129: when a non-dorm base room tier is sold out, check whether an automatic upgrade waterfall
  // keeps the stay bookable via a higher room tier (Complimentary or PaidUpgrade).
  const [upgradeWaterfallOffer, setUpgradeWaterfallOffer] = useState<PublicUpgradeWaterfallOffer | null>(null);
  useEffect(() => {
    setUpgradeWaterfallOffer(null);
    if (!nightsGenuinelyTaken || isDorm || !listingId || !crossSellCheckIn || !crossSellCheckOut) return;
    const ac = new AbortController();
    void fetchUpgradeWaterfallOffer(
      Number(listingId), crossSellCheckIn, crossSellCheckOut, verifiedTenantSlug, ac.signal,
    ).then((result) => {
      if (!ac.signal.aborted) setUpgradeWaterfallOffer(result);
    });
    return () => ac.abort();
  }, [nightsGenuinelyTaken, isDorm, listingId, crossSellCheckIn, crossSellCheckOut, verifiedTenantSlug]);

  const hasWaterfallUpgrade = Boolean(
    nightsGenuinelyTaken &&
    upgradeWaterfallOffer?.availableViaUpgradeWaterfall &&
    upgradeWaterfallOffer.upgradeTargetListingName,
  );

  const dateAlertState = resolveUpgradeWaterfallDateAlert({
    hasWaterfallUpgrade,
    dateError,
    availabilityConflict,
    checkinUnavailable,
    availabilityFailed,
  });

  // DESIGN-030: one unavailable posture — do not stack a full purchase summary with conflict alerts.
  // TASK-4277: keyed to `availabilityConflict`, NOT `Boolean(dateError)`. An ordinary validation
  // message (blank date, inverted range, min-stay, advance notice) is not evidence the nights are
  // taken, and must leave Reserve clickable so handleReserve can keep surfacing it.
  // HTL-129: keep sold-out base room bookable when an active upgrade waterfall target is available.
  const datesUnavailable =
    (nightsGenuinelyTaken && !hasWaterfallUpgrade) || availabilityFailed || listingLookupFailed;

  // CLU-011: role comes from the public listing payload only (no name guessing).
  const isParentOfCluster =
    isParentListing({ isParentCluster, clusterRole, accommodationType }) ||
    Boolean(clusterId && isParentListing({ isParentCluster, clusterRole, accommodationType }));
  const [clusterAvailability, setClusterAvailability] = useState<ClusterChildrenAvailability | null>(null);
  useEffect(() => {
    setClusterAvailability(null);
    if (!isParentOfCluster || !datesUnavailable || !listingId || !crossSellCheckIn || !crossSellCheckOut) return;
    const ac = new AbortController();
    void fetchClusterChildrenAvailability(
      Number(listingId), crossSellCheckIn, crossSellCheckOut, verifiedTenantSlug, ac.signal,
    ).then((result) => {
      if (!ac.signal.aborted) setClusterAvailability(result);
    });
    return () => ac.abort();
  }, [isParentOfCluster, datesUnavailable, listingId, crossSellCheckIn, crossSellCheckOut, verifiedTenantSlug]);

  // CHN-012 / R11-P31B Row 8: the chosen nights are genuinely taken (a booking / hold / block - NOT a failed availability read or a failed listing
  // lookup) -> ask for a sister property of the same brand that is free for the same dates and full guest party (adults/children/infants/childAges). Read-only: the API
  // answers `sourceSoldOut` itself, and any failure simply shows no cards.
  const sisterPropertyId = Number(propertyId);
  const sisterChildCount = activeChildAges.length > 0 ? activeChildAges.length : Math.max(0, Number(booking.children ?? 0) || 0);
  const hasSisterPartyBreakdown =
    sisterChildCount > 0 || activeInfants > 0 || (booking.adults != null && Number(booking.adults) > 0);
  const sisterPartyParams = useMemo<SisterPartyParams | undefined>(
    () =>
      hasSisterPartyBreakdown
        ? {
            adults: Math.max(1, guests - sisterChildCount),
            children: sisterChildCount,
            infants: activeInfants > 0 ? activeInfants : undefined,
            childAges: activeChildAges.length > 0 ? activeChildAges : undefined,
          }
        : undefined,
    [hasSisterPartyBreakdown, guests, sisterChildCount, activeInfants, activeChildAges],
  );
  const [sisterSpillover, setSisterSpillover] = useState<SisterSpillover | null>(null);
  useEffect(() => {
    setSisterSpillover(null);
    if (!nightsGenuinelyTaken || hasWaterfallUpgrade || !Number.isInteger(sisterPropertyId) || sisterPropertyId <= 0 || !crossSellCheckIn || !crossSellCheckOut) return;
    const ac = new AbortController();
    const request = sisterPartyParams
      ? fetchSisterAvailability(
          sisterPropertyId, crossSellCheckIn, crossSellCheckOut, guests, verifiedTenantSlug, ac.signal, sisterPartyParams,
        )
      : fetchSisterAvailability(
          sisterPropertyId, crossSellCheckIn, crossSellCheckOut, guests, verifiedTenantSlug, ac.signal,
        );
    void request.then((result) => {
      if (!ac.signal.aborted) setSisterSpillover(result);
    });
    return () => ac.abort();
  }, [nightsGenuinelyTaken, hasWaterfallUpgrade, sisterPropertyId, crossSellCheckIn, crossSellCheckOut, guests, verifiedTenantSlug, sisterPartyParams]);
  // Marketplace pages read the host tenant from ?tenant=; keep it on the sister link so that page resolves the same brand.
  const sisterTenantParam =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tenant')?.trim() || null : null;

  // TASK-102023: gate range pricing pending, fallback estimate, and Reserve on the failure state
  // covering the selected range. If the selected range falls within the shown month, use that
  // fetch's failure state; otherwise use the selected-range fetch's failure state.
  const isSelectedRangeCoveredByShownMonth =
    !selectedStartMonthIso || selectedStartMonthIso === shownMonthIso;
  const calendarPricingFailed = isSelectedRangeCoveredByShownMonth
    ? shownMonthPricingFailed
    : selectedRangePricingFailed;

  // TASK-4303: per-date pricing + fee percent for the selected range are still resolving.
  // While pending, the headline total and price breakdown render a loading skeleton instead
  // of the provisional base-rate/₹0-fee number that would otherwise silently jump ~12% once
  // the pricing API responds. Only a terminal fetch failure degrades to the old fallback
  // estimate (graceful offline UX) — matching the widget's existing degradation pattern.
  // GUEST-048: a quote counts only for the stay it was fetched for (this used to compare the selection with itself, so it was always true).
  const serverGstMatchesSelection = hasSelectedRange && quoteKey != null && serverPriceBreakdownKey === quoteKey;
  // TASK-1040217: once the authoritative guest-breakdown for THIS stay has resolved, do not keep
  // Reserve stuck on "Fetching latest prices…" waiting for slow multi-month calendar prefetches.
  const hasAuthoritativeServerQuote = serverGstMatchesSelection && serverPriceBreakdown != null;
  // GUEST-048: the server quote for THIS stay has not answered yet (after a date / guest / plan change): hold the skeleton instead of showing the previous stay's total.
  const serverQuotePending =
    hasSelectedRange && !invalidIstStayRange && Boolean(listingId && String(listingId).trim() !== '') && quoteKey != null && quoteSettledKey !== quoteKey;
  const rangePricingPending =
    hasSelectedRange &&
    !invalidIstStayRange &&
    !hasAuthoritativeServerQuote &&
    ((!selectedRangeNightsPriced && !calendarPricingFailed) || serverQuotePending);

  const serverGstPercent =
    serverGstMatchesSelection && serverPriceBreakdown ? serverPriceBreakdown.gstPercent : null;
  const serverGstAmount =
    serverGstMatchesSelection && serverPriceBreakdown ? serverPriceBreakdown.gstAmount : null;
  const serverFinalAmount =
    serverGstMatchesSelection && serverPriceBreakdown ? serverPriceBreakdown.finalAmount : null;

  /** TASK-7016: prefer charge-engine room fare over calendar display-engine sum when loaded. */
  const serverChargeableBase =
    serverGstMatchesSelection && serverPriceBreakdown
      ? netChargeableRoomFare(serverPriceBreakdown)
      : null;

  const breakdownPrice =
    serverChargeableBase != null
      ? serverChargeableBase
      : hasSelectedRange && selectedRangeTotalFromCalendar != null
        ? selectedRangeTotalFromCalendar
        : effectiveDailyPricing != null
          ? Math.round(effectiveDailyPricing.actualPrice * (hasSelectedRange ? priceDetails.nights : 1))
          : 0;
  // TASK-7428 / TASK-10300106: `hasOnlinePaymentRail` covers any online checkout (Razorpay + UPI_QR),
  // whereas Razorpay card logos ("Secured by Razorpay", Visa/RuPay) and payment-processing fee rows
  // MUST strictly gate on `hasRazorpayRail` so UPI_QR-only hosts show zero card/Razorpay claims or fees.
  const paymentRailTenantCtx = messageHost ? null : tenantContext !== undefined ? tenantContext : undefined;
  const showOnlinePaymentProcessing = hasOnlinePaymentRail(paymentRailTenantCtx);
  const showRazorpayPaymentRail = hasRazorpayRail(paymentRailTenantCtx);
  const showDirectUpiQrRail = hasDirectUpiQrRail(paymentRailTenantCtx);
  const messageHostUnreachable = messageHost != null && !messageHost.whatsappDigits && !messageHost.phoneDigits;

  // PAY-1146: a quote for this selection that charges no payment fee is the answer, not a missing one. A switched-on atlastays.com host
  // has no such charge, and falling back to the calendar's percent showed a 1% line that the total then took off as a "Discount".
  const quoteChargesNoFee =
    serverGstMatchesSelection &&
    serverPriceBreakdown?.finalAmount != null &&
    serverPriceBreakdown.convenienceFeePercent === 0 &&
    serverPriceBreakdown.convenienceFeeAmount === 0;
  const showProcessingFeeLine = showRazorpayPaymentRail && !quoteChargesNoFee;

  // GUEST-065: with a Payment processing line on screen the box ties "included" to the lines below it; a host with no
  // online payment has no such line, so the plain words stay.
  const feesIncludedWords = showProcessingFeeLine ? 'includes all fees listed below' : 'all fees included';

  const convenienceFeePercent = !showProcessingFeeLine
    ? 0
    : serverGstMatchesSelection && serverPriceBreakdown && serverPriceBreakdown.convenienceFeePercent > 0
      ? serverPriceBreakdown.convenienceFeePercent / 100
      : calendarConvenienceFeePercent != null
        ? calendarConvenienceFeePercent / 100
        : 0;

  // Per-night: when API has loaded use API/calendar data; when API not loaded show 0.
  const perNightForDisplay =
    serverChargeableBase != null && priceDetails.nights > 0
      ? Math.round(serverChargeableBase / priceDetails.nights)
      : hasSelectedRange && selectedRangeTotalFromCalendar != null && priceDetails.nights > 0
        ? Math.round(selectedRangeTotalFromCalendar / priceDetails.nights)
        : effectiveDailyPricing != null
          ? effectiveDailyPricing.actualPrice
          : 0;

  /**
   * TASK-4331: GST slab basis divergence fix. The client-derived slab below (from
   * `perNightForDisplay`) uses the calendar endpoint's rate — base/weekend/override MINUS
   * global discount only, with NO knowledge of LOS/last-minute/min-price-floor adjustments.
   * The server (`PricingService.GetPublicBreakdownAsync`, PricingService.cs:137-145) decides
   * the slab from the per-night rate AFTER those adjustments — the SAME computation
   * `RazorpayPaymentService` uses to build the actual charged order. Near the ₹7,500/night
   * boundary the two bases can disagree (e.g. a 10% LOS discount can push a ₹8,000 listing's
   * effective per-night below ₹7,500, flipping 18%→5%). Prefer the server's own computed
   * gstPercent/gstAmount (fetched via fetchGuestGstBreakdown) whenever it has loaded for the
   * current selection — single source of truth, matches what gets charged. Fall back to the
   * client-derived slab only while that fetch is in flight or has failed (loading/offline UX),
   * consistent with the widget's existing graceful-degradation pattern.
   */
  const resolvedHostCtxForGst = paymentRailTenantCtx ?? (tenantContext === undefined ? getTenantContext() : null);
  const effectiveIsGstRegistered =
    typeof isGstRegistered === 'boolean'
      ? isGstRegistered
      : Boolean(
          resolvedHostCtxForGst &&
          resolvedHostCtxForGst.isMarketplaceRoot !== true &&
          (resolvedHostCtxForGst.canIssueGstInvoice === true ||
            (resolvedHostCtxForGst.canIssueGstInvoice !== false &&
              (resolvedHostCtxForGst.gstRegistrationStatus ?? '').trim().toLowerCase() !== 'unregistered' &&
              ((resolvedHostCtxForGst.gstin ?? resolvedHostCtxForGst.legalContactPack?.gstin ?? '').trim().length > 0))),
        );

  const taxableBase = Math.max(0, breakdownPrice);
  const hasServerGst =
    serverGstMatchesSelection &&
    serverGstAmount != null &&
    Number.isFinite(serverGstAmount);
  const serverGstPositive = hasServerGst && (serverGstAmount as number) > 0;

  const gstSlabPercent = hasServerGst
    ? serverGstPositive && serverGstPercent != null && serverGstPercent > 0
      ? serverGstPercent
      : serverGstPositive && taxableBase > 0
        ? Math.round(((serverGstAmount as number) / taxableBase) * 100)
        : null
    : effectiveIsGstRegistered && hasSelectedRange && perNightForDisplay > 0
      ? accommodationGstSlabPercentForChargedRate(perNightForDisplay)
      : null;

  const rawGstLineAmount = hasServerGst
    ? serverGstPositive
      ? (serverGstAmount as number)
      : 0
    : effectiveIsGstRegistered && gstSlabPercent != null && gstSlabPercent > 0 && taxableBase > 0
      ? accommodationGstLineAmount(taxableBase, perNightForDisplay)
      : 0;

  // TASK-4913 (founder-ruled 2026-07-17, option c): the 3% "Payment processing" fee is charged
  // on the BASE accommodation amount only — NOT on base+GST. Supersedes the prior base+GST rule
  // (memory: project_guest_booking_pricing_formula) which overcharged guests relative to the
  // "no guest service fee / save vs OTA" booking-card copy. Mirrors PricingService.BuildBreakdown.
  const rawConvenienceFeeAmount = !showProcessingFeeLine
    ? 0
    : serverGstMatchesSelection && serverPriceBreakdown && serverPriceBreakdown.convenienceFeeAmount > 0
      ? serverPriceBreakdown.convenienceFeeAmount
      : taxableBase * convenienceFeePercent;

  // TASK-8293: the server folds TouristTaxAmount into the FinalAmount that the Total below
  // prefers, but this widget rendered no tourist-tax row — so on a tourist-tax listing (Goa
  // style) the line items silently failed to sum to the Total shown directly beneath them,
  // the same "unexplained gap reads as a hidden fee" defect as the double-subtracted long-stay
  // discount. Surface it as its own line, mirroring GuestDetailsPage's "Tourist tax" row.
  const touristTaxLineAmount =
    serverGstMatchesSelection && serverPriceBreakdown && serverPriceBreakdown.touristTaxAmount > 0
      ? Math.round(serverPriceBreakdown.touristTaxAmount)
      : 0;

  // CFB-006 / CLU-016: Cleaning fee shown honestly as its own line item on the first screen before payment.
  const cleaningFeeLineAmount =
    serverGstMatchesSelection && serverPriceBreakdown?.cleaningFee && serverPriceBreakdown.cleaningFee > 0
      ? Math.round(serverPriceBreakdown.cleaningFee)
      : 0;

  const planFeeLineAmount =
    serverGstMatchesSelection && serverPriceBreakdown?.ratePlanMandatoryFee && serverPriceBreakdown.ratePlanMandatoryFee > 0
      ? Math.round(serverPriceBreakdown.ratePlanMandatoryFee)
      : 0;
  const planFeeLabel =
    (serverPriceBreakdown?.ratePlanMandatoryFeeLabel?.trim() || "Plan fee") as string;

  // CFB-009 / BNB-009 / BNB-010: Breakfast as a paid extra on Room-Only (EP) direct bookings.
  const selectedMealCode = (selectedRatePlan?.mealPlanCode ?? '').trim().toUpperCase();
  const isRoomOnlyRatePlan =
    !selectedMealCode || selectedMealCode === 'EP' || selectedMealCode === 'RO' || selectedMealCode === 'NONE';
  const breakfastPricePerPerson =
    isRoomOnlyRatePlan &&
    serverGstMatchesSelection &&
    serverPriceBreakdown?.breakfastPricePerPerson &&
    serverPriceBreakdown.breakfastPricePerPerson > 0
      ? Math.round(serverPriceBreakdown.breakfastPricePerPerson)
      : 0;
  const breakfastExtraLineAmount =
    includeBreakfast && breakfastPricePerPerson > 0 && priceDetails.nights > 0
      ? serverPriceBreakdown?.includeBreakfast &&
        serverPriceBreakdown?.breakfastExtraAmount &&
        serverPriceBreakdown.breakfastExtraAmount > 0
        ? Math.round(serverPriceBreakdown.breakfastExtraAmount)
        : Math.round(breakfastPricePerPerson * guests * priceDetails.nights)
      : 0;

  // HSL-119: Compute lower-bunk surcharge matching RazorpayPaymentService (surchargePerNight * nights * beds).
  const bunkNights =
    dateRange.startDate && dateRange.endDate
      ? Math.max(1, differenceInCalendarDays(startOfCalendarDay(dateRange.endDate), startOfCalendarDay(dateRange.startDate)))
      : 1;
  const computedLowerBunkFee =
    lowerBunkSurchargePerNight != null && lowerBunkSurchargePerNight > 0
      ? Math.round(lowerBunkSurchargePerNight * bunkNights * Math.max(1, guests))
      : Math.round(lowerBunkFeeInr || 0);
  const appliedLowerBunkFee =
    isDorm && allowGuestBunkSelection !== false && bunkPreference === 'lower' && computedLowerBunkFee > 0
      ? computedLowerBunkFee
      : 0;

  const childChargeLineAmount =
    serverGstMatchesSelection &&
    serverPriceBreakdown?.childChargeAmount != null &&
    serverPriceBreakdown.childChargeAmount > 0
      ? Math.round(serverPriceBreakdown.childChargeAmount)
      : 0;

  const effectiveServerFinalAmount =
    typeof serverFinalAmount === 'number' && serverFinalAmount > 0
      ? serverFinalAmount + (serverPriceBreakdown?.includeBreakfast ? 0 : breakfastExtraLineAmount) + appliedLowerBunkFee
      : null;

  // Reconcile ±₹1 display rounding when both fractional GST (e.g. ₹117.30) and fractional
  // processing fee (e.g. ₹70.38) round individually in the same direction while server finalAmount
  // (₹2,533.68 -> ₹2,534) rounds the opposite way, keeping rendered whole-rupee rows equal to Total.
  let gstLineAmount = rawGstLineAmount > 0 ? Math.round(rawGstLineAmount) : 0;
  let breakdownConvenienceFee = Number.isNaN(rawConvenienceFeeAmount)
    ? Number.NaN
    : rawConvenienceFeeAmount > 0
      ? Math.round(rawConvenienceFeeAmount)
      : 0;
  if (
    showRazorpayPaymentRail &&
    serverGstMatchesSelection &&
    typeof effectiveServerFinalAmount === 'number' &&
    effectiveServerFinalAmount > 0 &&
    (rawGstLineAmount > 0 || rawConvenienceFeeAmount > 0)
  ) {
    const displayedRoundedSum =
      Math.round(taxableBase) +
      gstLineAmount +
      breakdownConvenienceFee +
      touristTaxLineAmount +
      cleaningFeeLineAmount +
      planFeeLineAmount +
      childChargeLineAmount +
      breakfastExtraLineAmount +
      appliedLowerBunkFee;
    const roundingDelta = Math.round(effectiveServerFinalAmount) - displayedRoundedSum;
    if (roundingDelta === 1 || roundingDelta === -1) {
      const gstRem = rawGstLineAmount > 0 ? rawGstLineAmount - gstLineAmount : 0;
      const feeRem = rawConvenienceFeeAmount > 0 ? rawConvenienceFeeAmount - breakdownConvenienceFee : 0;
      if (roundingDelta === 1) {
        if (rawConvenienceFeeAmount > 0 && feeRem >= gstRem && feeRem > 0) {
          breakdownConvenienceFee += 1;
        } else if (rawGstLineAmount > 0 && gstRem > 0) {
          gstLineAmount += 1;
        }
      } else {
        if (rawConvenienceFeeAmount > 0 && feeRem <= gstRem && feeRem < 0) {
          breakdownConvenienceFee = Math.max(0, breakdownConvenienceFee - 1);
        } else if (rawGstLineAmount > 0 && gstRem < 0) {
          gstLineAmount = Math.max(0, gstLineAmount - 1);
        }
      }
    }
  }

  // Server-authoritative exclusive accommodation GST + Service Fee + tourist tax + itemized fees.
  // Offline fallback only — TASK-5184 prefers server FinalAmount (includes GST, tourist tax & cleaning fee).
  // TASK-7428: when online payment is off, never fold a server FinalAmount that still includes the gateway fee.
  const breakdownFinalTotal = Math.max(
    1,
    taxableBase + gstLineAmount + breakdownConvenienceFee + touristTaxLineAmount + cleaningFeeLineAmount + planFeeLineAmount + childChargeLineAmount + breakfastExtraLineAmount + appliedLowerBunkFee,
  );

  const finalTotal =
    showRazorpayPaymentRail &&
    serverGstMatchesSelection &&
    typeof effectiveServerFinalAmount === 'number' &&
    effectiveServerFinalAmount > 0
      ? effectiveServerFinalAmount
      : hasSelectedRange && selectedRangeTotalFromCalendar != null
        ? breakdownFinalTotal
        : effectiveDailyPricing != null
          ? breakdownFinalTotal
          : 0;

  // TASK-4629: keep last settled headline; while calendar-open pricing refetch is pending,
  // never expose a lower recomputed total (fee/GST flash under F1).
  useEffect(() => {
    if (!calendarOpenPricingPending && hasSelectedRange && finalTotal > 1) {
      lastSettledHeadlineRef.current = finalTotal;
    }
  }, [calendarOpenPricingPending, hasSelectedRange, finalTotal]);

  const displayFinalTotal =
    calendarOpenPricingPending && lastSettledHeadlineRef.current > 1
      ? lastSettledHeadlineRef.current
      : finalTotal;

  // Founder ruling 2026-10-21: the struck standard nightly rate, the real one and the direct-booking saving,
  // from the same server quote the Total comes from — so the saving the guest sees is the one they get.
  const headlineDirectPrice = useMemo(
    () =>
      serverGstMatchesSelection && serverPriceBreakdown && priceDetails.nights > 0
        ? directPriceDisplay({
            baseAmount: serverPriceBreakdown.baseAmount,
            discountAmount: serverPriceBreakdown.discountAmount,
            finalAmount: serverPriceBreakdown.finalAmount,
            nights: priceDetails.nights,
            // TASK-10298998 / TASK-10300106: same rule as the Total below — no card gateway, no payment fee.
            paymentFeeCharged: showRazorpayPaymentRail,
            paymentFeeAmount: serverPriceBreakdown.convenienceFeeAmount,
            originalNightlyRate: serverPriceBreakdown.originalNightlyRate,
            discountedNightlyRate: serverPriceBreakdown.discountedNightlyRate,
            appliedPromotionLabel: serverPriceBreakdown.appliedPromotionLabel,
          })
        : null,
    [serverGstMatchesSelection, serverPriceBreakdown, priceDetails.nights, showRazorpayPaymentRail],
  );
  // The direct-booking discount the server quote applies for the selected stay (0 when none / NetDirectBase / not loaded).
  const isNetDirectBaseQuote = serverPriceBreakdown?.pricingAnchorMode === 'NetDirectBase';
  const directFigure = directDiscountFigure(
    !isNetDirectBaseQuote && serverChargeableBase != null ? serverPriceBreakdown : null,
  );
  const directDiscountAmount = directFigure.amount;
  const directDiscountPercent = directFigure.percent;
  // Before dates are picked: tonight's row from daily-summary, which the API builds from the same quote.
  const tonightDirectPrice = useMemo(
    () =>
      effectiveDailyPricing
        ? directPriceDisplay({
            baseAmount: effectiveDailyPricing.baseAmount,
            discountAmount: effectiveDailyPricing.baseAmount - effectiveDailyPricing.actualPrice,
            finalAmount: effectiveDailyPricing.finalAmount,
            nights: 1,
            paymentFeeCharged: showRazorpayPaymentRail,
            paymentFeeAmount:
              (effectiveDailyPricing.actualPrice * (effectiveDailyPricing.convenienceFeePercent ?? 0)) / 100,
            originalNightlyRate: effectiveDailyPricing.originalNightlyRate,
            discountedNightlyRate: effectiveDailyPricing.discountedNightlyRate,
            appliedPromotionLabel: effectiveDailyPricing.appliedPromotionLabel,
          })
        : null,
    [effectiveDailyPricing, showRazorpayPaymentRail],
  );

  // TASK-1040051: the API refused to price THIS stay (409 PRICING_NOT_CONFIGURED). The calendar's own numbers must not
  // stand in for a quote (they read "Accommodation INR 0 / Total INR 1"): show the API's sentence, no amount, no Reserve.
  const pricingRefusedByApi: string | null =
    hasSelectedRange && quoteKey != null && quoteRefused != null && quoteRefused.key === quoteKey ? quoteRefused.message : null;
  // G3 journey 16 / price shown = price charged: when the server quote for THIS stay could not be fetched (network drop), the page falls
  // back to the calendar's per-night sum, which has no extra-guest charge in it. For a home that charges more above its included guests,
  // that sum is lower than the checkout total, so show no number and no Reserve (the same sentence the page already uses for an
  // unreadable price) rather than a total the guest would then be charged more than. Homes with no guest-count pricing keep the fallback.
  const quoteFailedForSelection =
    hasSelectedRange && quoteKey != null && quoteSettledKey === quoteKey && serverPriceBreakdownKey !== quoteKey && quoteRefused == null;
  const guestCountChangesPrice =
    includedGuests != null && guests > includedGuests && ((extraGuestRate ?? 0) > 0 || priceChangesWithGuests === true);
  const pricingRefusedMessage: string | null =
    pricingRefusedByApi ??
    (quoteFailedForSelection && guestCountChangesPrice
      ? "We couldn’t work out the price for these dates. Please pick them again or try again in a moment."
      : null);

  // Keep the navigation shortcut tied to the authoritative form eligibility.
  const reserveDisabled =
    isSubmitting ||
    // GCP-079 (F4): infants alone (plus the required guest) exceed room maxGuests when switch is ON.
    infantsExceedLimit ||
    // GUEST-199: nobody to message and no online payment.
    messageHostUnreachable ||
    // TASK-1040051: no quote exists for this stay, so there is nothing to reserve at.
    pricingRefusedMessage != null ||
    isBookingDisabled ||
    (Boolean(dateRange.startDate) && Boolean(dateRange.endDate) && invalidIstStayRange) ||
    // DESIGN-030 / TASK-4293 / TASK-4830: overlap, blocked check-in, or availability failure.
    datesUnavailable ||
    // TASK-4303: pricing still resolving for the selected range (1–3 s worst case) —
    // reserving now would seed holdPriceBreakdown's client fallback with the provisional
    // base-rate/₹0-fee numbers (see the TASK-4286 fallback in handleReserve). Blank dates
    // stay clickable (TASK-4277): rangePricingPending is false without both dates.
    // Do NOT gate on availability-fetch loading — that violated TASK-4277 on F1 (2026-07-12).
    rangePricingPending ||
    // TASK-4554 / TASK-1040217: pricing fetch failed — disable Reserve unless authoritative server quote loaded.
    (hasSelectedRange && calendarPricingFailed && !hasAuthoritativeServerQuote) ||
    // TASK-4729: guard against NaN pricing (non-numeric server response)
    (hasSelectedRange && !rangePricingPending && isNaN(finalTotal)) ||
    // HSL-117: dates span conflicting Mixed and Female-Only night locks
    flexibleDormBothClosed;
  const canReviewBooking = hasSelectedRange && !reserveDisabled && !calendarOpenPricingPending && displayFinalTotal > 0;
  // TASK-1040051: the total a guest may be shown — never a calendar fallback for a stay the server refused to price.
  const shownFinalTotal = pricingRefusedMessage != null ? 0 : displayFinalTotal;

  // A disabled Reserve must always say why. Every other blocker already speaks for itself (availability failed -> alert + Retry;
  // dates unavailable -> headline + alert; pricing pending -> status; pricing failed -> alert + Try again; service down -> banner;
  // a past-dated or too-short range from a link -> the dateError alert set while hydrating). The one that used to leave a grey
  // button and nothing else: a quote that came back as not-a-number (TASK-4729 disables Reserve for it).
  const reserveBlockedNotice: string | null =
    hasSelectedRange && !isSubmitting && !isBookingDisabled && !invalidIstStayRange && !datesUnavailable
      && !rangePricingPending && !calendarPricingFailed && isNaN(finalTotal)
      ? "We couldn't work out the price for these dates. Please pick them again or try again in a moment."
      : null;

  const stickyStayLabel =
    hasSelectedRange && dateRange.startDate && dateRange.endDate
      ? `${format(dateRange.startDate, format(dateRange.startDate, 'MMM') === format(dateRange.endDate, 'MMM') ? 'd' : 'd MMM')}–${format(dateRange.endDate, 'd MMM')} · ${guests} guest${guests === 1 ? '' : 's'}`
      : null;

  useEffect(() => {
    const stickyPricingPending = !datesUnavailable && (rangePricingPending || calendarOpenPricingPending);
    onStickySummaryChange?.({
      hasCompleteDates: hasSelectedRange,
      canReviewBooking,
      // DESIGN-030 / GUEST-168: never feed the sticky or mobile price summary a provisional total
      // while dates are unavailable or while the real server quote is still loading (`pricingPending=true`).
      totalAmount:
        hasSelectedRange && !datesUnavailable && !stickyPricingPending && shownFinalTotal > 0 ? shownFinalTotal : null,
      pricingPending: stickyPricingPending,
      freeCancelUntil: datesUnavailable
        ? null
        : freeCancellationCopy?.deadlineFormatted ?? null,
      datesUnavailable,
      // Founder ruling 2026-10-21 / TASK-10299208: never show an internal/OTA plan name ("Atlas501_PH . Double")
      // or raw meal code ("EP") to a guest. A label appears only when the guest actually chose between real options, in plain words.
      ratePlanLabel:
        publicRatePlans.length > 1
          ? plainMealLabel(selectedRatePlan?.mealPlanLabel || selectedRatePlan?.mealPlanCode)
          : null,
      mealPlanCode: null,
      mealPlanLabel: null,
      hasMultipleRatePlans: publicRatePlans.length > 1,
      stayLabel: stickyStayLabel,
      ratePlanCancellation: describeRatePlanCancellation(
        selectedRatePlan?.cancellationPolicy,
        selectedRatePlan?.cancellationSummary,
      ),
    });
  }, [
    selectedRatePlan?.cancellationPolicy,
    selectedRatePlan?.cancellationSummary,
    stickyStayLabel,
    onStickySummaryChange,
    canReviewBooking,
    hasSelectedRange,
    datesUnavailable,
    shownFinalTotal,
    rangePricingPending,
    calendarOpenPricingPending,
    freeCancellationCopy?.deadlineFormatted,
    publicRatePlans.length,
    selectedRatePlan?.name,
    selectedRatePlan?.mealPlanCode,
    selectedRatePlan?.mealPlanLabel,
  ]);

  /** Format price; show ₹0 when 0 (e.g. when API not loaded or API returned 0). */
  const displayPrice = (n: number) =>
    formatCurrency(n, { maximumFractionDigits: 0 });

  // GUEST-060: "Includes N guests" from the listing's own numbers; empty when the API sends none.
  const includedGuestsLine = describeIncludedGuests(includedGuests, extraGuestRate, effectiveMaxGuests, displayPrice, priceChangesWithGuests);

  const convenienceFeePctLabel = Number((convenienceFeePercent * 100).toFixed(2));
  const referralDiscountApplied = 0;
  const promoDiscountApplied = 0;
  const addOnsTotal = 0;

  // v2 date display uses split check-in/check-out cells (see lv-date-cell blocks below).

  // GCP-053: the party that several rooms share. A link or a search asking for more than this home takes is held at the home's limit on
  // the stepper (GUEST-060), but with a second room it is the number that gets shared out.
  const partySize = isDorm ? guests : Math.max(guests, guestsOverLimit ?? 0);
  /** Guests (dorm: beds) for each room of a several-rooms booking; null when the picked rooms cannot hold the party. */
  const shareRooms = useCallback(
    (extraRooms: MultiRoomOption[], party: number = partySize): { anchor: number | null; extras: number[] } | null => {
      const extraCaps = extraRooms.map(getRoomFreeCapacity);
      const anchorBeds = dormOverBeds && dormBedsLeft != null ? dormBedsLeft : guests;
      if (isDorm) {
        // GCP-088: Dorms keep the bed split; when booking child rooms directly (no anchor room),
        // anchor holds 0 beds so the full party is distributed across the picked child dorms.
        const anchor = isParentOfCluster ? null : anchorBeds;
        if (anchor === null && extraCaps.reduce((sum, cap) => sum + Math.floor(cap), 0) < party) {
          return null;
        }
        const heldByAnchor = anchor === null ? 0 : (dormOverBeds ? anchor : party);
        return { anchor, extras: splitDormBeds(party, heldByAnchor, extraCaps) };
      }
      const caps = isParentOfCluster ? extraCaps : [effectiveMaxGuests, ...extraCaps];
      const shares = splitPartyAcrossRooms(party, caps);
      if (!shares) return null;
      return isParentOfCluster ? { anchor: null, extras: shares } : { anchor: shares[0], extras: shares.slice(1) };
    },
    [isDorm, dormOverBeds, dormBedsLeft, guests, partySize, effectiveMaxGuests, isParentOfCluster],
  );

  // GCP-080: multi-room checkout does not yet apply child prices accurately, so do not offer it when children are present.
  const hasChildrenInParty = activeChildAges.length > 0 || (booking.children ?? 0) > 0;
  useEffect(() => {
    if (hasChildrenInParty && multiRoomOpen) {
      setMultiRoomOpen(false);
    }
  }, [hasChildrenInParty, multiRoomOpen]);

  // GCP-027 / GCP-079: at the room's limit (or asked for more) the guest is told what to do next. Dorms sell beds (GCP-022).
  const atGuestLimit = !isDorm && effectiveMaxGuests >= 1 && guests + countedInfants >= effectiveMaxGuests;
  const [otherRoomId, setOtherRoomId] = useState<number | null>(null);
  useEffect(() => {
    if (!atGuestLimit) return undefined;
    const ctrl = new AbortController();
    fetchPublicListings(ctrl.signal)
      .then((listings) => {
        const other = listings.find((l) => Number(l.propertyId) === Number(propertyId) && String(l.id) !== String(listingId));
        setOtherRoomId(other ? other.id : null);
      })
      .catch(() => setOtherRoomId(null));
    return () => ctrl.abort();
  }, [atGuestLimit, propertyId, listingId]);

  // GCP-052: the several-rooms panel prices every room for the guests who would sleep in it.
  const [dormBunkRates, setDormBunkRates] = useState<Record<number, number>>({});
  const wantsBunkRates = multiRoomOpen && isDorm && bunkPreference === 'lower';
  useEffect(() => {
    if (!wantsBunkRates) return undefined;
    const ctrl = new AbortController();
    fetchPublicListings(ctrl.signal)
      .then((listings) => {
        setDormBunkRates(
          Object.fromEntries(
            listings
              .filter((l) => l.allowGuestBunkSelection && (l.lowerBunkSurchargePerNight ?? 0) > 0)
              .map((l) => [l.id, l.lowerBunkSurchargePerNight as number]),
          ),
        );
      })
      .catch(() => setDormBunkRates({}));
    return () => ctrl.abort();
  }, [wantsBunkRates]);

  /** Shares for a set of rooms; a set too small for the party is shown filled to its limit. */
  const previewShares = (extraRooms: MultiRoomOption[]) => {
    const limit = (isParentOfCluster ? 0 : effectiveMaxGuests) + extraRooms.reduce((sum, r) => sum + getRoomFreeCapacity(r), 0);
    return shareRooms(extraRooms) ?? shareRooms(extraRooms, Math.min(partySize, limit));
  };
  const anchorListingIdNum = Number(listingId);
  const multiRoomQuoteRequests: RoomQuoteRequest[] = [];
  let anchorShare = dormOverBeds && dormBedsLeft != null ? dormBedsLeft : guests;
  if (multiRoomOpen && multiRoomOptions?.enabled && !isParentOfCluster && anchorListingIdNum > 0) {
    const picked = previewShares(selectedExtraRooms);
    anchorShare = picked?.anchor ?? anchorShare;
    const bunkFee = (ratePerNight: number | null | undefined, beds: number) =>
      wantsBunkRates && ratePerNight != null && ratePerNight > 0 ? Math.round(ratePerNight * beds * priceDetails.nights * 100) / 100 : 0;
    multiRoomQuoteRequests.push({
      listingId: anchorListingIdNum,
      guests: anchorShare,
      listingRatePlanId: selectedRatePlanId,
      includeBreakfast: Boolean(includeBreakfast),
      surcharge: bunkFee(allowGuestBunkSelection === false ? 0 : lowerBunkSurchargePerNight, anchorShare),
    });
    for (const room of multiRoomOptions.rooms) {
      if (getRoomFreeCapacity(room) <= 0) continue;
      const index = selectedExtraRooms.findIndex((r) => r.listingId === room.listingId);
      const share = index >= 0 ? picked?.extras[index] : previewShares([...selectedExtraRooms, room])?.extras[selectedExtraRooms.length];
      if (!share) continue;
      const isDormOption = isHostelDormType(room.accommodationType, room.quantity, room.isDorm);
      multiRoomQuoteRequests.push({
        listingId: room.listingId,
        guests: share,
        surcharge: isDormOption ? bunkFee(dormBunkRates[room.listingId], share) : 0,
      });
    }
  }
  const multiRoomLines = useMultiRoomQuotes(multiRoomQuoteRequests, gstRangeStartIso, gstRangeEndIso, verifiedTenantSlug);

  const handleBookMultiRoomTogether = useCallback(async (extraRooms: MultiRoomOption[]) => {
    if (!dateRange.startDate || !dateRange.endDate || extraRooms.length === 0 || multiRoomSubmitting) return;
    const idNum = Number(listingId);
    if (!Number.isFinite(idNum) || idNum <= 0) return;
    const shares = shareRooms(extraRooms);
    if (!shares) {
      setFormError(t('guestCounts.addOneMoreRoom'));
      return;
    }
    setMultiRoomSubmitting(true);
    setFormError(null);
    try {
      const checkinIst = toCalendarISO(startOfCalendarDay(dateRange.startDate));
      const checkoutIst = toCalendarISO(startOfCalendarDay(dateRange.endDate));
      const currentSearch = typeof window !== 'undefined' ? window.location.search : '';
      const tenantFromUrl = typeof window !== 'undefined' ? new URLSearchParams(currentSearch).get('tenant') : null;
      const holdTenantSlug = verifiedTenantSlug || tenantFromUrl || getApiHeaders(verifiedTenantSlug)['X-Tenant-Slug'] || null;

      const normalizedBunkPref: 'Lower' | 'Upper' | undefined =
        isDorm && bunkPreference === 'lower'
          ? 'Lower'
          : isDorm && bunkPreference === 'upper'
            ? 'Upper'
            : undefined;
      const baseRooms = [
        ...(isParentOfCluster
          ? []
          : [{
              listingId: idNum,
              guests: shares.anchor ?? guests,
              includeBreakfast: Boolean(includeBreakfast),
              hasPets: false,
              listingRatePlanId: selectedRatePlanId,
              ...(normalizedBunkPref ? { bunkPreference: normalizedBunkPref } : {}),
              ...(isFlexibleDorm ? { dormGenderKind } : {}),
            }]),
        ...extraRooms.map((r, i) => ({
          listingId: r.listingId,
          guests: shares.extras[i],
          ...(normalizedBunkPref ? { bunkPreference: normalizedBunkPref } : {}),
        })),
      ];
      const childAllocations = allocateChildrenAcrossMultiRooms(
        baseRooms.map((r) => r.guests),
        activeChildAges,
        booking.children,
      );
      const roomsPayload = baseRooms.map((room, idx) => ({
        ...room,
        ...(childAllocations[idx]?.childAges?.length ? { childAges: childAllocations[idx].childAges } : {}),
        ...(childAllocations[idx]?.children ? { children: childAllocations[idx].children } : {}),
      }));
      const originHost = getCurrentOriginHost();
      const orderResp = await createMultiRoomOrder(
        {
          rooms: roomsPayload,
          checkinDate: checkinIst,
          checkoutDate: checkoutIst,
          currency: 'INR',
          ...(activeInfants > 0 ? { infants: activeInfants } : {}),
          ...(originHost ? { originHost } : {}),
          guestConsentAccepted: false,
        },
        holdTenantSlug,
      );

      const nightsCount = Math.max(1, Math.round((dateRange.endDate.getTime() - dateRange.startDate.getTime()) / 86400000));
      const payloadByListingId = new Map(roomsPayload.map((rp) => [rp.listingId, rp]));
      updateBooking({
        bunkPreference: isDorm ? bunkPreference : 'any',
        dormGenderKind: isFlexibleDorm ? dormGenderKind : null,
        assignedUnitLabel: null,
        holdId: orderResp.leadBookingId,
        holdToken: orderResp.holdToken ?? orderResp.bookingToken ?? null,
        holdExpiresAt: orderResp.holdExpiresAtUtc,
        holdPropertySlug: propertySlug || 'atlas-homes',
        holdUnitSlug: unitSlug || String(idNum),
        holdTenantSlug,
        holdListingId: orderResp.rooms[0]?.listingId ?? idNum,
        holdListingName: orderResp.rooms.map((r) => r.listingName).join(' + '),
        holdGroupReference: orderResp.groupReference,
        holdMultiRoomSelections: orderResp.rooms.map((r) => {
          const sent = payloadByListingId.get(r.listingId);
          return {
            listingId: r.listingId,
            listingName: r.listingName,
            guests: r.guests,
            finalAmount: r.finalAmount,
            ...(sent && 'includeBreakfast' in sent && sent.includeBreakfast !== undefined ? { includeBreakfast: sent.includeBreakfast } : {}),
            ...(sent && 'hasPets' in sent && sent.hasPets !== undefined ? { hasPets: sent.hasPets } : {}),
            ...(sent && 'listingRatePlanId' in sent && sent.listingRatePlanId !== undefined ? { listingRatePlanId: sent.listingRatePlanId } : {}),
            ...(sent?.childAges?.length ? { childAges: sent.childAges } : {}),
            ...(sent?.children ? { children: sent.children } : {}),
            ...(normalizedBunkPref ? { bunkPreference: normalizedBunkPref } : {}),
            ...(isFlexibleDorm && r.listingId === idNum ? { dormGenderKind } : {}),
          };
        }),
        ...(activeInfants > 0 ? { infants: activeInfants } : {}),
        holdPriceBreakdown: {
          baseAmount: orderResp.rooms.reduce((s, r) => s + r.baseAmount, 0),
          discountAmount: 0,
          convenienceFeeAmount: orderResp.rooms.reduce((s, r) => s + r.convenienceFeeAmount, 0),
          finalAmount: orderResp.amount,
          nights: nightsCount,
          currency: 'INR',
        },
        checkIn: istInstantFromCalendarDate(startOfCalendarDay(dateRange.startDate)).toISOString(),
        checkOut: istInstantFromCalendarDate(startOfCalendarDay(dateRange.endDate)).toISOString(),
        guests: orderResp.rooms.reduce((s, r) => s + r.guests, 0),
      });
      setMultiRoomOpen(false);
      navigate(`/book/${propertySlug || 'atlas-homes'}/${unitSlug || String(idNum)}/details${currentSearch}`);
    } catch (err: unknown) {
      setFormError(guestErrorText(err, t('r5.unit.couldNotReserveRooms')));
    } finally {
      setMultiRoomSubmitting(false);
    }
  }, [dateRange, multiRoomSubmitting, listingId, verifiedTenantSlug, isParentOfCluster, guests, includeBreakfast, selectedRatePlanId, activeChildAges, booking.children, activeInfants, updateBooking, propertySlug, unitSlug, navigate, shareRooms, isDorm, bunkPreference, isFlexibleDorm, dormGenderKind]);

  // TASK-2612: handleReserve replaces the old handleSubmit.
  // FOUNDER RULED 2026-10-19: Reserve no longer calls the API or starts a hold. It stores the stay draft in context and
  // navigates to the details page; the 10-minute hold starts when the guest taps Pay there.
  const handleReserve = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    // A new attempt supersedes any hand-off from the previous 422 (the host may have reconnected a provider).
    setProviderHandoff(false);
    if (isBookingDisabled) {
      setFormError(t('r5.unit.serviceUnavailable'));
      return;
    }
    // TASK-4830: defense-in-depth — the Reserve button is disabled while availability failed,
    // but a form submit (e.g. Enter key) could still invoke this. Refuse to create a hold when
    // we could not confirm availability, since dateStatusMap/blockedSet are empty (fail-closed).
    if (availabilityFailed) {
      setFormError(t('r5.unit.couldntConfirmAvailability'));
      return;
    }
    // TASK-102485: same defense-in-depth for a failed parent listing lookup — without a
    // listingId there was never any availability data, so never create a hold for it.
    if (listingLookupFailed) {
      setFormError(t('r5.unit.couldntConfirmAvailability'));
      return;
    }
    setDateError(null);
    setFormError(null);

    // Date validation
    // TASK-4911: distinguish which field is actually missing (instead of a generic "select
    // both dates" message) and move focus there, so the guest isn't left guessing why Reserve
    // didn't proceed.
    if (!dateRange.startDate || !dateRange.endDate) {
      const message = !dateRange.startDate
        ? 'Add a check-in date to continue.'
        : 'Add a check-out date to continue.';
      setDateError(message);
      setOpenCalendar(true);
      if (!dateRange.startDate) {
        calendarButtonRef.current?.focus();
      } else {
        checkoutCellRef.current?.focus();
      }
      return;
    }
    // CALENDAR basis — these become the reserved nights in the order payload below. Deriving
    // them as instants sent D-1 for every guest east of UTC+05:30: the hold was created for a
    // different night from the one shown, silently and without any error.
    const checkinIst = startOfCalendarDay(dateRange.startDate);
    const checkoutIst = startOfCalendarDay(dateRange.endDate);
    if (checkoutIst.getTime() <= checkinIst.getTime()) {
      setDateError(t('r5.unit.checkOutAfterCheckIn'));
      return;
    }
    // TASK-4285: defense-in-depth — never create a hold for a past-dated check-in, even if the
    // dates arrived via URL params and bypassed the calendar's disabled-day guard.
    if (checkinIst.getTime() < today.getTime()) {
      setDateError(t('r5.unit.checkInPast'));
      return;
    }
    const stayNights = calculateNights(checkinIst, checkoutIst);
    if (stayNights < 1) {
      setDateError(t('r5.unit.checkOutAfterCheckIn'));
      return;
    }
    // TASK-4556 / TASK-1039690: enforce min-stay (including per-date minStayArrival) on handleReserve
    const effectiveReserveMinStay = getEffectiveMinStayForDate(checkinIst);
    if (effectiveReserveMinStay > 1 && stayNights < effectiveReserveMinStay) {
      setDateError(t('r5.unit.minStayNights', { nights: effectiveReserveMinStay }));
      return;
    }

    const checkinISO = toCalendarISO(checkinIst);
    const checkinStatus = dateStatusMap.get(checkinISO);
    if (
      !hasWaterfallUpgrade &&
      (checkinStatus === 'Blocked' ||
        checkinStatus === 'Hold' ||
        blockedSet.has(checkinISO) ||
        // TASK-7491: defense-in-depth, mirrors checkinUnavailable — never create a hold whose
        // check-in night has no usable inbound rate.
        dateBookabilityMap.get(checkinISO) === false)
    ) {
      setFormError(t('r5.unit.checkInNotAvailable'));
      return;
    }

    // TASK-4726: check interior-night overlaps in handleReserve (like handleRangeChange does)
    if (!hasWaterfallUpgrade && checkInteriorNightOverlap(checkinIst, checkoutIst)) {
      setDateConflictError(t('r5.unit.datesOverlap'));
      return;
    }

    // HSL-011: never hand a dorm stay to checkout for more beds than the dates have free.
    if (isDorm && dormBedsLeft != null && guests > dormBedsLeft) {
      setFormError(dormBedsLeft === 1 ? t('r5.unit.bedsLeftOne', { count: dormBedsLeft }) : t('r5.unit.bedsLeftMany', { count: dormBedsLeft }));
      return;
    }

    // HSL-117: never hand a flexible dorm stay to checkout when dates span conflicting gender locks.
    if (flexibleDormBothClosed) {
      setFormError(t('r5.unit.dormLocksSpan'));
      return;
    }

    const numericListingId = listingId != null ? Number(listingId) : NaN;
    if (!Number.isFinite(numericListingId)) {
      setFormError(t('r5.unit.propertyLoadFailed'));
      return;
    }

    // TASK-2879: never create a hold without route slugs — /reserve cannot carry holdId forward.
    const targetSlug = (propertySlug ?? '').trim();
    const targetUnit = (unitSlug ?? '').trim();
    if (!targetSlug || !targetUnit) {
      setFormError(
        t('r5.unit.checkoutUnavailable'),
      );
      return;
    }

    // FOUNDER RULED 2026-10-19 (website booking overhaul): Reserve no longer starts the 10-minute hold, which also closes the
    // night on every OTA. The hold starts when the guest taps PAY on the details page, after the details and the required
    // house-rules tick. Reserve only hands the stay to that page through BookingContext: listing, dates, guests, rate plan,
    // the quote the guest is looking at, and the cancellation terms. There is no network call here, so nothing is held and no
    // OTA night closes while the guest types details or reads the house rules.
    //
    // A host that cannot take an online payment is handed off HERE, before anything else (TASK-8048 fail-closed, extended to
    // Reserve): the same WhatsApp hand-off the order API's 422 used to trigger only after the guest had already reached it.
    const hostCtx = tenantContext !== undefined ? tenantContext : getTenantContext();
    const checkoutISO = toCalendarISO(checkoutIst);
    if (messageHost || hostCtx?.bookingMode === 'WHATSAPP') {
      track('start_checkout', numericListingId, {
        checkIn: checkinISO,
        checkOut: checkoutISO,
        tenantSlug: verifiedTenantSlug,
      });
      setProviderHandoff(true);
      return;
    }

    setIsSubmitting(true);
    // Funnel: a guest started checkout. Fired once per Reserve; the Pay taps on the details page do not re-fire it.
    track('start_checkout', numericListingId, {
      checkIn: checkinISO,
      checkOut: checkoutISO,
      tenantSlug: verifiedTenantSlug,
    });

    try {
      const currentSearch = typeof window !== 'undefined' ? window.location.search : '';
      const tenantFromUrl = typeof window !== 'undefined'
        ? new URLSearchParams(currentSearch).get('tenant')
        : null;
      // TASK-102017 / TASK-10298823: the tenant slug owning this stay, so the details route and the Pay-time calls send the identical
      // X-Tenant-Slug header instead of 422ing against the apex tenant. On the marketplace that is the LISTING OWNER's slug
      // (`verifiedTenantSlug`: the `tenantContext` prop, else ?tenant=), not the platform's.
      const holdTenantSlug = verifiedTenantSlug || tenantFromUrl || getApiHeaders(verifiedTenantSlug)['X-Tenant-Slug'] || null;

      const brandParam = typeof window !== 'undefined'
        ? new URLSearchParams(currentSearch).get('brand')?.trim().toLowerCase() ?? ''
        : '';
      const isMarketplaceOrigin =
        isMarketplaceMode() ||
        isMarketplaceHostname() ||
        brandParam === 'atlastays' ||
        brandParam === 'marketplace';

      // AGT-1122: ALWAYS capture and resolve explicit AI/Instagram lead attribution FIRST — BEFORE checking isMarketplaceOrigin
      // (Founder Ruling 2026-12-01/12-08: AI links point to tenant-scoped atlastays.com URLs with ?src=ai_receptionist).
      captureDirectLeadAttribution(currentSearch, Date.now(), holdTenantSlug);
      const directSrc = resolveDirectLeadSrc(currentSearch, Date.now(), holdTenantSlug);
      const resolvedHoldBookingChannel =
        directSrc === 'ai_receptionist' || directSrc === 'instagram_link'
          ? directSrc
          : isMarketplaceOrigin
            ? 'marketplace'
            : null;

      // Store the stay draft in context and navigate to the details page. holdId / holdToken / holdExpiresAt stay null.
      // HSL-090: Persist explicit guest bunk preference from selector state (never from raw URL query params).
      updateBooking({
        bunkPreference: isDorm ? bunkPreference : 'any',
        dormGenderKind: isFlexibleDorm ? dormGenderKind : null,
        assignedUnitLabel: isDorm ? null : pickedRoom,
        guests,
        adults: Math.max(1, guests - activeChildAges.length),
        children: activeChildAges.length,
        childAges: activeChildAges.length > 0 ? activeChildAges : [],
        holdId: null,
        holdToken: null,
        holdExpiresAt: null,
        holdPropertySlug: propertySlug ?? null,
        holdUnitSlug: unitSlug ?? null,
        holdTenantSlug,
        holdListingId: numericListingId,
        holdListingName: listingName ?? null,
        holdMaxAdults: normalizedMaxAdults,
        holdMaxChildren: normalizedMaxChildren,
        holdInfantsCountTowardGuestLimit: infantsCountTowardGuestLimit,
        holdCotAvailable: cotAvailability ? cotAvailability.cotAvailable : Boolean(cotAvailable),
        holdCotOptionalFeeInr: cotAvailability ? cotAvailability.optionalFeeInr : cotOptionalFeeInr,
        holdListingCoverPhotoUrl: displayCoverUrl ?? null,
        // AGT-005, REV-059, AGT-1116 & AGT-1122: preserve exact attribution src values (ai_receptionist, instagram_link) over marketplace origin.
        holdBookingChannel: resolvedHoldBookingChannel,
        holdPriceBreakdown: {
          paymentFeeDisplay: {
            percent: feePercent(Number((convenienceFeePercent * 100).toFixed(2))),
            amount: feeAmount(breakdownConvenienceFee),
          },
          baseAmount: breakdownPrice,
          discountAmount: 0,
          // TASK-4286 / TASK-10300106: the fee line follows the quote when a card gateway charges it, and is zero for UPI_QR / offline hosts.
          convenienceFeeAmount: !showRazorpayPaymentRail ? 0 : breakdownConvenienceFee,
          ...(convenienceFeePercent > 0 ? { convenienceFeePercent: Number((convenienceFeePercent * 100).toFixed(2)) } : {}),
          gstAmount: rawGstLineAmount > 0 ? rawGstLineAmount : 0,
          gstPercent: rawGstLineAmount > 0 && gstSlabPercent != null && gstSlabPercent > 0 ? gstSlabPercent : 0,
          finalAmount: !showRazorpayPaymentRail
            ? (finalTotal > 0 ? finalTotal : breakdownFinalTotal)
            : (finalTotal > 0 ? finalTotal : breakdownFinalTotal),
          nights: stayNights,
          currency: 'INR',
          touristTaxAmount: touristTaxLineAmount,
          ...(cleaningFeeLineAmount > 0 ? { cleaningFee: cleaningFeeLineAmount } : {}),
          ...(planFeeLineAmount > 0
            ? { ratePlanMandatoryFee: planFeeLineAmount, ratePlanMandatoryFeeLabel: planFeeLabel }
            : {}),
          ...(breakfastPricePerPerson > 0 ? { breakfastPricePerPerson } : {}),
          ...(includeBreakfast && breakfastExtraLineAmount > 0
            ? { includeBreakfast: true, breakfastExtraAmount: breakfastExtraLineAmount }
            : {}),
          ...(appliedLowerBunkFee > 0 ? { lowerBunkSurchargeInr: appliedLowerBunkFee } : {}),
          ...(serverGstMatchesSelection && serverPriceBreakdown?.petFee && serverPriceBreakdown.petFee > 0
            ? { petFee: Math.round(serverPriceBreakdown.petFee) }
            : {}),
          ...(serverGstMatchesSelection && serverPriceBreakdown?.extraGuestPortion && serverPriceBreakdown.extraGuestPortion > 0
            ? { extraGuestPortion: Math.round(serverPriceBreakdown.extraGuestPortion) }
            : {}),
          ...((serverGstMatchesSelection ? serverPriceBreakdown?.includedGuests : null) ?? includedGuests
            ? { includedGuests: (serverGstMatchesSelection ? serverPriceBreakdown?.includedGuests : null) ?? includedGuests ?? undefined }
            : {}),
          ...(serverGstMatchesSelection && serverPriceBreakdown?.childChargeAmount && serverPriceBreakdown.childChargeAmount > 0
            ? { childChargeAmount: Math.round(serverPriceBreakdown.childChargeAmount) }
            : {}),
          ...(serverGstMatchesSelection && serverPriceBreakdown?.childPricingSummary
            ? { childPricingSummary: serverPriceBreakdown.childPricingSummary }
            : {}),
          ...(serverGstMatchesSelection && serverPriceBreakdown?.childPricingConfigured !== undefined
            ? { childPricingConfigured: serverPriceBreakdown.childPricingConfigured }
            : {}),
          ...(serverGstMatchesSelection && serverPriceBreakdown?.weekendRateAdjustmentAmount && serverPriceBreakdown.weekendRateAdjustmentAmount > 0
            ? { weekendRateAdjustmentAmount: Math.round(serverPriceBreakdown.weekendRateAdjustmentAmount) }
            : {}),
          ...(serverGstMatchesSelection && serverPriceBreakdown?.originalNightlyRate && serverPriceBreakdown.originalNightlyRate > 0
            ? { originalNightlyRate: Math.round(serverPriceBreakdown.originalNightlyRate) }
            : {}),
          ...(serverGstMatchesSelection && serverPriceBreakdown?.discountedNightlyRate && serverPriceBreakdown.discountedNightlyRate > 0
            ? { discountedNightlyRate: Math.round(serverPriceBreakdown.discountedNightlyRate) }
            : {}),
          ...(serverGstMatchesSelection && serverPriceBreakdown?.appliedPromotionLabel
            ? { appliedPromotionLabel: serverPriceBreakdown.appliedPromotionLabel }
            : {}),
          ...(serverGstMatchesSelection && serverPriceBreakdown?.paymentPlans !== undefined
            ? { paymentPlans: serverPriceBreakdown.paymentPlans }
            : {}),
          ...(serverGstMatchesSelection && serverPriceBreakdown?.pricingAnchorMode
            ? { pricingAnchorMode: serverPriceBreakdown.pricingAnchorMode }
            : {}),
          ...(serverGstMatchesSelection && serverPriceBreakdown?.storefrontChannel
            ? { storefrontChannel: serverPriceBreakdown.storefrontChannel }
            : {}),
          ...((selectedRatePlan?.allowPromoCodeStacking === false ||
            (serverGstMatchesSelection && serverPriceBreakdown?.allowPromoCodeStacking === false))
            ? {
                allowPromoCodeStacking: false,
                promoCodeIneligibleReason:
                  (serverGstMatchesSelection ? serverPriceBreakdown?.promoCodeIneligibleReason : null) ?? null,
              }
            : {}),
        },
        holdCancellationTier: effectiveRatePlanCancellationTier,
        holdCancellationWindowHours: selectedRatePlan?.cancellationPolicy ? null : resolvedCancellationWindowHours,
        holdRefundFreeUntilUtc: selectedRatePlan?.refundFreeUntilUtc ?? null, // TASK-1040050: the server-quoted deadline, shown identically at checkout
        holdCancellationTiers:
          Array.isArray(selectedRatePlan?.cancellationTiers) && selectedRatePlan.cancellationTiers.length > 0
            ? selectedRatePlan.cancellationTiers
            : null,
        holdGraceHours: isSelectedRatePlanNonRefundable ? null : resolvedGraceHours,
        // TASK-1039977 / PAY-006: refundable security deposit forwarded to checkout
        holdSecurityDepositAmount:
          securityDepositAmount != null && Number(securityDepositAmount) > 0
            ? Number(securityDepositAmount)
            : null,
        // HSL-011 / HSL-117: the checkout page asks the gender-rule tick from this (API value; null for every non-dorm listing).
        holdDormGenderPolicy: isDorm ? (isFlexibleDorm ? dormGenderKind : dormGenderPolicy) : null,
        // HSL-034: the checkout page asks the age-rule tick from this (API value; null when unstated).
        holdDormMinAge: isDorm ? dormMinAge : null,
        // HSL-109: forward bunk preference config to Reserve/checkout.
        holdAllowGuestBunkSelection: isDorm ? (allowGuestBunkSelection ?? null) : null,
        holdLowerBunkSurchargePerNight: isDorm ? (lowerBunkSurchargePerNight ?? null) : null,
        // Forward dates/guests into context for the details page. BookingContext's wire format
        // is an ISO instant, and the hydration effect above reads it back as an IST civil date —
        // so emit the IST-midnight instant (unchanged format, correct day) rather than
        // `.toISOString()` on a local-midnight Date, which would not round-trip east of +05:30.
        checkIn: istInstantFromCalendarDate(startOfCalendarDay(dateRange.startDate)).toISOString(),
        checkOut: istInstantFromCalendarDate(startOfCalendarDay(dateRange.endDate)).toISOString(),
        listingRatePlanId: selectedRatePlanId,
        // TASK-10299208 / MRP-120: never forward internal/OTA rate plan names; forward guest-facing publicTitle when explicitly authored.
        ratePlanName: selectedRatePlan ? resolveRatePlanPublicTitle(selectedRatePlan) : null,
        ratePlanMealPlan:
          publicRatePlans.length > 1
            ? plainMealLabel(selectedRatePlan?.mealPlanLabel || selectedRatePlan?.mealPlanCode)
            : null,
        ratePlanCancellationPolicy:
          publicRatePlans.length > 1
            ? (cancellationTrustText || selectedRatePlan?.cancellationSummary || selectedRatePlan?.cancellationPolicy || null)
            : null,
        holdPackage: selectedRatePlan?.package
          ? {
              title: selectedRatePlan.package.title,
              description: selectedRatePlan.package.description ?? null,
              items: selectedRatePlan.package.items ?? [],
            }
          : null,
      });

      // TASK-102017: carry ?tenant=<slug> (and any search params) to the details route so
      // getApiHeaders() resolves the same tenant at Pay and on page refreshes.
      // Sync guests in the carried query string so GuestDetailsPage's URL hydration never
      // overwrites the guest's updated selection with a stale ?guests= param from the room URL.
      const navParams = new URLSearchParams(currentSearch);
      if (navParams.has('guests')) {
        navParams.set('guests', String(guests));
      }
      if (!tenantFromUrl && holdTenantSlug && isMarketplaceMode() && holdTenantSlug !== 'atlas') {
        navParams.set('tenant', holdTenantSlug);
      }
      const navQs = navParams.toString();
      const navSearch = navQs ? `?${navQs}` : '';
      navigate(`/book/${targetSlug}/${targetUnit}/details${navSearch}`);
    } catch (error: unknown) {
      console.error('[UnitBookingWidget] Reserve error:', error);
      setFormError(getBookingErrorMessage(error, 'order'));
    } finally {
      setIsSubmitting(false);
    }
  }, [
    pickedRoom, bunkPreference, isSubmitting, isBookingDisabled, availabilityFailed, dateRange, dateStatusMap, blockedSet,
    dateBookabilityMap, today, tenantContext, verifiedTenantSlug,
    listingId, guests, activeChildAges, propertySlug, unitSlug, listingName, displayCoverUrl, breakdownPrice, breakdownConvenienceFee,
    breakdownFinalTotal, finalTotal, updateBooking, navigate, showRazorpayPaymentRail,
    convenienceFeePercent, touristTaxLineAmount, serverGstMatchesSelection, serverPriceBreakdown,
    rawGstLineAmount, gstSlabPercent,
    resolvedCancellationWindowHours, resolvedGraceHours,
    selectedRatePlanId, selectedRatePlan, effectiveRatePlanCancellationTier, isSelectedRatePlanNonRefundable,
    isDorm, isFlexibleDorm, dormGenderKind, flexibleDormBothClosed, dormBedsLeft, dormGenderPolicy, dormMinAge, allowGuestBunkSelection, lowerBunkSurchargePerNight, appliedLowerBunkFee,
    securityDepositAmount, publicRatePlans, cancellationTrustText,
    breakfastExtraLineAmount, breakfastPricePerPerson, checkInteriorNightOverlap,
    cleaningFeeLineAmount, getEffectiveMinStayForDate, includeBreakfast,
    listingLookupFailed, setDateConflictError, setDateError, hasWaterfallUpgrade, messageHost,
  ]);

  // Hand-off link for the Reserve 422 above. Derived at render, not captured in handleReserve, so it
  // always carries the dates and guest count currently on screen. The host number comes ONLY from the
  // resolved tenant context - the LISTING host's on a marketplace page (the `tenantContext` prop), the
  // site's own otherwise (same `!== undefined` convention as hasOnlinePaymentRail above) - never a
  // platform default; with no number the hand-off renders the message and no link.
  const handoffHref = useMemo(() => {
    if (!providerHandoff) return '';
    const handoffTenant = tenantContext !== undefined ? tenantContext : getTenantContext();
    return buildReserveWhatsAppUrl({
      // GUEST-199: only the listing owner's own number, never the site tenant's.
      phone: messageHost ? messageHost.whatsappDigits : handoffTenant?.whatsappBookingPhone,
      listingName,
      checkIn: dateRange.startDate,
      checkOut: dateRange.endDate,
      guests,
    });
  }, [providerHandoff, messageHost, tenantContext, listingName, dateRange.startDate, dateRange.endDate, guests]);

  const scrollHandoffIntoView = useCallback((node: HTMLDivElement | null) => {
    node?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  }, []);

  const handleHandoffCtaClick = useCallback(() => {
    trackEvent('whatsapp_cta_click', {
      surface: 'reserve_handoff',
      listingId: listingId != null ? Number(listingId) : undefined,
    });
  }, [listingId]);

  return (
    // TASK-2612: fragment wrapper intentional — avoids extra DOM nesting
    <>
      <form id="booking-form" tabIndex={-1} data-booking-widget="true" data-can-review-booking={canReviewBooking ? "true" : "false"} onSubmit={handleReserve} className="lv-booking" role="region" aria-label={t('r5.unit.bookingAndAvailability')} data-testid="guest-booking-form">

      {/* v2 block (1): Price headline */}
      <div className="lv-booking-headline" data-testid="bw-header">
        {/* DESIGN-030: unavailable range → one clear headline, not a confident purchase total. */}
        {hasSelectedRange && !invalidIstStayRange && datesUnavailable ? (
          <>
            <div className="lv-booking-total" data-testid="bw-dates-unavailable-headline">
              <b style={{ fontWeight: 600 }}>{t('bookingWidget.datesUnavailable')}</b>
            </div>
            {/* GUEST-065: "all fees included" sat next to a separate "Payment processing (3%)" line and read as a
                contradiction. The total does include that line; say so, tied to the lines the guest can see. */}
            <p className="lv-booking-sub">
              {dateRange.startDate && dateRange.endDate
                ? `${format(dateRange.startDate, 'dd MMM')} — ${format(dateRange.endDate, 'dd MMM')} · pick different nights`
                : t('bookingWidget.pickDifferentNights')}
            </p>
          </>
        ) : hasSelectedRange && !invalidIstStayRange && rangePricingPending ? (
          <>
            <div className="lv-booking-total" data-testid="bw-price-pending" aria-busy="true">
              <span
                className="inline-block h-6 w-24 animate-pulse rounded bg-[#f0e6dc] align-middle"
                aria-hidden="true"
              />
              <span>{t('bookingWidget.total').toLowerCase()} · {priceDetails.nights} {priceDetails.nights === 1 ? t('bookingWidget.night') : t('bookingWidget.nights')}</span>
            </div>
            <p className="lv-booking-sub" role="status">{t('bookingWidget.fetchingPrices')}</p>
          </>
        ) : hasSelectedRange && !invalidIstStayRange && pricingRefusedMessage != null ? (
          // TASK-1040051: the server refused to price this stay. No amount at all (it used to read "Total INR 1").
          <div className="lv-booking-total" data-testid="bw-pricing-not-configured-headline">
            <b style={{ fontWeight: 600 }}>{t('bookingWidget.notBookableOnline')}</b>
          </div>
        ) : hasSelectedRange && !invalidIstStayRange && calendarPricingFailed ? (
          <div role="alert" data-testid="bw-pricing-error-alert">
            <div className="lv-booking-total">
              <span className="text-sm text-text-warning" data-testid="bw-pricing-error">
                {t('bookingWidget.couldNotLoadPrices')}
              </span>
            </div>
            <p className="lv-booking-sub">
              {t('bookingWidget.reservePausedUntilPriceLoads')}{' '}
              <button
                type="button"
                onClick={retryPricing}
                data-testid="bw-pricing-retry"
                style={PRICE_TRY_AGAIN_STYLE}
              >
                {t('yourBooking.tryAgain')}
              </button>
            </p>
          </div>
        ) : hasSelectedRange && !invalidIstStayRange && displayFinalTotal > 0 ? (
          <>
            {!privatePromoOffer?.hidePublicRatesWhenApplied &&
              ((headlineDirectPrice && headlineDirectPrice.standardNightly != null) ||
                (serverGstMatchesSelection &&
                  Array.isArray(serverPriceBreakdown?.connectedOtaComparisons) &&
                  serverPriceBreakdown.connectedOtaComparisons.length > 0)) && (
                <DirectSavingRow
                  display={headlineDirectPrice}
                  formatAmount={displayPrice}
                  connectedOtaComparisons={
                    serverGstMatchesSelection ? serverPriceBreakdown?.connectedOtaComparisons : undefined
                  }
                  directTotalInr={displayFinalTotal}
                />
              )}
            {privatePromoOffer?.hidePublicRatesWhenApplied && (
              <span
                className="inline-block rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 mb-1"
                data-testid="bw-private-offer-badge"
              >
                {t('bookingWidget.privateOfferApplied')}
              </span>
            )}
            <div className="lv-booking-total">
              <b data-testid="bw-per-night-price">
                {displayPrice(
                  privatePromoOffer?.hidePublicRatesWhenApplied && privatePromoOffer.discountedTotalInr != null
                    ? privatePromoOffer.discountedTotalInr
                    : privatePromoOffer?.hidePublicRatesWhenApplied && privatePromoOffer.percent != null && privatePromoOffer.percent > 0
                      ? Math.round(displayFinalTotal * (1 - privatePromoOffer.percent / 100))
                      : displayFinalTotal,
                )}
              </b>
              <span>{t('bookingWidget.total').toLowerCase()} · {priceDetails.nights} {priceDetails.nights === 1 ? t('bookingWidget.night') : t('bookingWidget.nights')}</span>
            </div>
            <p className="lv-booking-sub">
              {dateRange.startDate && dateRange.endDate
                ? `${format(dateRange.startDate, 'dd MMM')} — ${format(dateRange.endDate, 'dd MMM')} · ${feesIncludedWords}`
                : feesIncludedWords}
            </p>
          </>
        ) : (
          <>
            {!hasSelectedRange && tonightDirectPrice && tonightDirectPrice.standardNightly != null && (
              <DirectSavingRow display={tonightDirectPrice} formatAmount={(n) => formatCurrency(n, { locale: intlLocale, maximumFractionDigits: 0 })} />
            )}
            <div className="lv-booking-total">
              <span className="lv-booking-from-prefix">{t('bookingWidget.fromPrefix')} </span>
              <b data-testid="bw-per-night-price">
                {hasSelectedRange && perNightForDisplay > 0
                  ? formatCurrency(perNightForDisplay, { locale: intlLocale, maximumFractionDigits: 0 })
                  : effectiveDailyPricing != null
                    ? formatCurrency(effectiveDailyPricing.actualPrice, { locale: intlLocale, maximumFractionDigits: 0 })
                    : perNightForDisplay > 0
                      ? formatCurrency(perNightForDisplay, { locale: intlLocale, maximumFractionDigits: 0 })
                      : dailyPricingLoading
                        ? (
                          <span
                            className="atlas-shimmer motion-reduce:animate-none inline-block h-7 w-24 rounded-md align-middle tabular-nums"
                            data-testid="bw-from-price-skeleton"
                            aria-busy="true"
                            aria-label={t('r5.unit.loadingPrice')}
                          />
                        )
                        : '—'}
              </b>
              <span> {t('marketplace.perNightSlash')}</span>
            </div>
            <p className="lv-booking-sub">{t('bookingWidget.selectDatesForTotal')}</p>
          </>
        )}
        {linkOfferLine && (
          <p className="lv-booking-sub" data-testid="bw-link-offer-line" role="status">{linkOfferLine}</p>
        )}
        {reviewCount != null && reviewCount > 0 && reviewRating != null && (
          <div className="bw-rating" data-testid="bw-rating-block" style={{ marginTop: 6 }}>
            <svg viewBox="0 0 24 24" width="13" height="13" fill="#b8472f" aria-hidden="true">
              <path d="M12 2l2.9 6.9 7.1.6-5.4 4.7 1.6 7.3-6.2-3.8-6.2 3.8 1.6-7.3L2 9.5l7.1-.6L12 2z"/>
            </svg>
            <span className="bw-rating-num">{reviewRating.toFixed(1)}</span>
            <span className="bw-rating-sep" aria-hidden="true">·</span>
            <span className="bw-rating-link">{reviewCount} {reviewCount === 1 ? 'review' : 'reviews'}</span>
          </div>
        )}
      </div>

      {displayCoverUrl && (
        <BookingCoverPreview
          src={displayCoverUrl}
          alt={listingName ? `${listingName} — preview` : t('r5.unit.listingPreview')}
        />
      )}

      {isBookingDisabled && (
        <ErrorBanner className="mt-2" message="Service temporarily unavailable. Booking will return soon." />
      )}

      {/* Price loading state — directional GPU shimmer row when loading (hidden once authoritative stay quote settled, GUEST-151) */}
      {dailyPricingLoading && !(hasSelectedRange && hasAuthoritativeServerQuote) && (
        <div
          className="mt-1.5 flex items-center gap-2 tabular-nums"
          role="status"
          aria-live="polite"
          aria-busy="true"
          data-testid="bw-price-loading-skeleton"
        >
          <span className="sr-only">{t('marketplace.loadingPrice')}</span>
          <span className="atlas-shimmer motion-reduce:animate-none inline-block h-3.5 w-32 rounded" aria-hidden="true" />
        </div>
      )}

      {/* v2 block (2) + (3): Date range card + Guests card */}
      <div className="lv-booking-form">
        {/* HSL-011 / HSL-034: a dorm says so before the guest picks anything, with the host's gender & age rules when the API states them. */}
        {isDorm && (
          <HostelDormBadge
            accommodationType={accommodationType}
            genderPolicy={dormGenderPolicy}
            dormMinAge={dormMinAge}
            className="mb-2"
          />
        )}
        {/* HSL-050: night-by-night flexible dorm gender availability */}
        {isDorm && resolvedFlexibleGenderSlots.length > 0 && (
          <div className="mb-2">
            <DormNightlyGenderSchedule slots={resolvedFlexibleGenderSlots} />
          </div>
        )}
        {effectiveMinStayNights > 1 && (
          <p
            className="inline-flex items-center rounded-full bg-[#ffe4d6] px-3 py-1.5 text-sm font-medium text-[#4a3535] border border-[#e5cfc0]"
            style={{ marginBottom: 8 }}
            data-testid="min-stay-badge"
          >
            {effectiveMinStayNights === 1
              ? t('bookingWidget.minimumNight', { count: effectiveMinStayNights })
              : t('bookingWidget.minimumNights', { count: effectiveMinStayNights })}
          </p>
        )}
        {/* v2 date card */}
        <div
          className="lv-date-pair"
          role="group"
          aria-label={t('r5.unit.checkInCheckOutDates')}
        >
          <button
            id="unit-booking-dates"
            ref={calendarButtonRef}
            type="button"
            className="lv-date-cell"
            aria-describedby={dateError ? dateErrorId : undefined}
            aria-invalid={dateError ? true : undefined}
            disabled={isBookingDisabled}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (isBookingDisabled) return;
              setOpenCalendar(true);
            }}
          >
            <small>{t('searchPage.checkIn')}</small>
            {dateRange.startDate
              ? <div className="lv-date-val">{timezoneId ? formatDateInTimezone(dateRange.startDate, timezoneId) : format(dateRange.startDate, 'EEE dd MMM')}</div>
              : <div className="lv-date-placeholder">{t('bookingWidget.addDate')}</div>
            }
          </button>
          <button
            ref={checkoutCellRef}
            type="button"
            className="lv-date-cell"
            aria-describedby={dateError ? dateErrorId : undefined}
            aria-invalid={dateError ? true : undefined}
            disabled={isBookingDisabled}
            data-testid="unit-booking-checkout-cell"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (isBookingDisabled) return;
              setOpenCalendar(true);
            }}
          >
            <small>{t('searchPage.checkOut')}</small>
            {dateRange.endDate
              ? <div className="lv-date-val">{timezoneId ? formatDateInTimezone(dateRange.endDate, timezoneId) : format(dateRange.endDate, 'EEE dd MMM')}</div>
              : <div className="lv-date-placeholder">{t('bookingWidget.addDate')}</div>
            }
          </button>
        </div>
        <AtlasBookingCalendar
            anchorRef={calendarButtonRef}
            open={openCalendar}
            onClose={() => setOpenCalendar(false)}
            value={dateRange}
            onChange={handleRangeChange}
            today={today}
            minDate={addDays(today, Math.max(-1, minAdvanceDays - 1))}
            maxDate={maxBookingDate}
            disabledDay={disabledDay}
            dateStatusMap={dateStatusMap}
            dayHints={dayHintMap}
            calendarDailyPrices={calendarDailyPrices}
            fallbackPrice={effectiveDailyPricing?.actualPrice ?? null}
            pricingLoading={calendarPricingLoading}
            shownDate={shownDate}
            notice={isMinStayMessage(dateError) ? dateError : null}
            onShownDateChange={(date) => {
              const nextShownDate = startOfMonth(date);
              if (
                shownDate.getFullYear() === nextShownDate.getFullYear() &&
                shownDate.getMonth() === nextShownDate.getMonth()
              ) {
                return;
              }
              setShownDate(nextShownDate);
            }}
          />
        {/* v2 guests card */}
        <div className="lv-guest-cell bw-guests" style={{ marginTop: 0 }}>
          <button
            type="button"
            id="unit-booking-guests"
            className="bw-guests-trigger"
            // minHeight 44: the inline `padding: 0` here intentionally cancels
            // .bw-guests-trigger's CSS padding (the visual inset comes from the .lv-guest-cell
            // wrapper), which left the BUTTON box ~38px tall while the card looked ~58px
            // tappable — the wrapper has cursor:pointer but no onClick, so the outer 10px was
            // dead. minHeight restores a 44px hit area (WCAG 2.2 SC 2.5.5 / Apple HIG) without
            // re-introducing double padding. Applies on desktop too — it was ~38px there as well.
            style={{ padding: 0, minHeight: 44, background: 'transparent', border: 0, width: '100%', textAlign: 'left', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
            title={t('r5.unit.clickToChange')}
            onClick={(e) => { e.stopPropagation(); setGuestsOpen((o) => !o); }}
          >
            <div>
              <small style={{ display: 'block', fontSize: '9.5px', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-muted, #6b5a55)', marginBottom: 4 }}>{isDorm ? t('marketplace.beds') : t('searchPage.guests')}</small>{' '}
              <span className="lv-guest-val">
                {isDorm
                  ? `${guests} ${guests === 1 ? 'bed' : 'beds'}`
                  : activeChildAges.length > 0
                    ? `${Math.max(1, guests - activeChildAges.length)} ${Math.max(1, guests - activeChildAges.length) === 1 ? 'adult' : 'adults'}, ${activeChildAges.length} ${activeChildAges.length === 1 ? 'child' : 'children'}`
                    : `${guests} ${guests === 1 ? t('bookingWidget.guest') : t('searchPage.guests').toLowerCase()}`}
              </span>
              {dormStoppedByFreeBeds && (
                <small
                  role="status"
                  data-testid="dorm-bed-cap-reason"
                  style={{ display: 'block', fontSize: '10px', color: 'var(--text-muted, #6b5a55)', marginTop: 2 }}
                >
                  {t(dormStop === 1 ? 'guestCounts.onlyOneBedFree' : 'guestCounts.onlyBedsFree', { count: dormStop })}
                </small>
              )}
              {isDorm && guests >= effectiveMaxGuests && !dormStoppedByFreeBeds && (
                <small style={{ display: 'block', fontSize: '10px', color: 'var(--text-muted, #6b5a55)', marginTop: 2 }}>
                  {`Maximum ${effectiveMaxGuests} bed${effectiveMaxGuests === 1 ? '' : 's'} per booking`}
                </small>
              )}
              {/* GCP-077: the limit is written beside the count from the start, not only once the guest reaches it. */}
              {!isDorm && (
                <small data-testid="bw-guest-limit" style={{ display: 'block', fontSize: '10px', color: 'var(--text-muted, #6b5a55)', marginTop: 2 }}>
                  {t(effectiveMaxGuests === 1 ? 'guestCounts.upToOneGuest' : 'guestCounts.upToGuests', { count: effectiveMaxGuests })}
                </small>
              )}
              {adultsChildrenLimitLabel && (
                <small
                  data-testid="bw-adults-children-limit"
                  style={{ display: 'block', fontSize: '10px', color: 'var(--text-muted, #6b5a55)', marginTop: 2 }}
                >
                  {adultsChildrenLimitLabel}
                </small>
              )}
              {infantsCountTowardGuestLimit && (
                <small
                  data-testid="bw-infants-limit-note"
                  style={{ display: 'block', fontSize: '10px', color: 'var(--text-muted, #6b5a55)', marginTop: 2 }}
                >
                  {activeInfants > 0
                    ? `Infants count toward this room's guest limit (${activeInfants} ${activeInfants === 1 ? 'infant' : 'infants'} counted; infants stay free).`
                    : "Infants count toward this room's guest limit (infants stay free)."}
                </small>
              )}
              {infantsExceedLimit && (
                <small
                  role="alert"
                  data-testid="bw-infants-over-limit"
                  style={{ display: 'block', fontSize: '10px', color: 'var(--support-error, #b91c1c)', marginTop: 2 }}
                >
                  {`This room allows up to ${effectiveMaxGuests} ${effectiveMaxGuests === 1 ? 'guest' : 'guests'} including infants (${guests} + ${countedInfants} ${countedInfants === 1 ? 'infant' : 'infants'} exceeds the limit).`}
                </small>
              )}
              {guestsOverLimit != null && guestsOverLimit > effectiveMaxGuests && (
                <small
                  role="status"
                  data-testid="bw-guests-over-limit"
                  style={{ display: 'block', fontSize: '10px', color: 'var(--text-muted, #6b5a55)', marginTop: 2 }}
                >
                  {`You asked for ${guestsOverLimit} ${isDorm ? 'beds' : 'guests'}, but this home allows up to ${effectiveMaxGuests}. We've set ${effectiveMaxGuests}.`}
                </small>
              )}
              {/* GUEST-065: a party SMALLER than what the price includes ("1 adult" under "Price includes up to 2 guests") read as two
                  different guest counts. The line stays at the included count and above, where the extra-guest rule matters. */}
              {!isDorm && includedGuestsLine && !(includedGuests != null && guests < includedGuests) && (
                <small
                  data-testid="bw-included-guests"
                  style={{ display: 'block', fontSize: '10px', color: 'var(--text-muted, #6b5a55)', marginTop: 2 }}
                >
                  {includedGuestsLine}
                </small>
              )}
              {/* GCP-077: once the dates are priced, how much of the price is for guests beyond those included (the server's figure). */}
              {!isDorm && serverGstMatchesSelection && serverPriceBreakdown?.includedGuests != null && (serverPriceBreakdown.extraGuestPortion ?? 0) > 0 && (
                <small
                  data-testid="bw-extra-guests-for-dates"
                  style={{ display: 'block', fontSize: '10px', color: 'var(--text-muted, #6b5a55)', marginTop: 2 }}
                >
                  {t('guestCounts.forDatesExtraGuests', {
                    amount: displayPrice(Math.round(serverPriceBreakdown.extraGuestPortion!)),
                    count: Math.max(1, guests - serverPriceBreakdown.includedGuests),
                  })}
                </small>
              )}
            </div>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ color: 'var(--text-muted, #6b5a55)', flexShrink: 0 }}><polyline points="6 9 12 15 18 9" /></svg>
          </button>
          {atGuestLimit && (
            <PartyTooBigNote
              maxGuests={effectiveMaxGuests}
              onAddRoom={
                !messageHost && multiRoomOptions?.enabled && multiRoomOptions.rooms.length > 0 && !datesUnavailable && !isParentOfCluster
                  ? () => setMultiRoomOpen(true)
                  : undefined
              }
              otherRoomHref={otherRoomId != null && propertySlug ? `/homes/${propertySlug}/${otherRoomId}${typeof window !== 'undefined' ? window.location.search : ''}` : null}
              // On atlastays.com the number on the site is not this host's.
              messageHref={
                messageHost?.whatsappDigits
                  ? `https://wa.me/${messageHost.whatsappDigits}`
                  : !isMarketplaceMode() && !isMarketplaceHostname() && hasHostContact()
                    ? getWhatsAppLink()
                    : null
              }
            />
          )}
          {guestsOpen && (
            <div className="bw-guests-pop" role="group" aria-label={isDorm ? t('r5.unit.bedCount') : t('r5.unit.guestCount')}>
              <div className="bw-guest-row">
                <div>
                  <div className="bw-guest-label">{isDorm ? 'Beds' : 'Guests'}</div>
                  <div className="bw-guest-sub">
                    {isDorm
                      ? dormMinAge != null && dormMinAge >= 18
                        ? `Ages ${dormMinAge}+ only · One bed per guest · Maximum ${effectiveMaxGuests} bed${effectiveMaxGuests === 1 ? '' : 's'}`
                        : `One bed per guest · Maximum ${effectiveMaxGuests} bed${effectiveMaxGuests === 1 ? '' : 's'}`
                      : `Ages 2+ · Maximum ${effectiveMaxGuests} guest${effectiveMaxGuests === 1 ? '' : 's'}`}
                  </div>
                </div>
                <div className="bw-counter">
                  <button
                    type="button"
                    className="bw-counter-btn"
                    aria-label={isDorm ? t('r5.unit.decreaseBeds') : t('r5.unit.decreaseGuests')}
                    disabled={guests <= Math.max(1, (!isDorm || showDormChildren ? activeChildAges.length + 1 : 1))}
                    onClick={() => {
                      setGuestsOverLimit(null);
                      const minAllowed = Math.max(1, !isDorm || showDormChildren ? activeChildAges.length + 1 : 1);
                      setGuests((current) => Math.max(minAllowed, current - 1));
                    }}
                  >−</button>
                  <span className="bw-counter-val">{isDorm && !showDormChildren ? guests : Math.max(1, guests - activeChildAges.length)}</span>
                  <button
                    type="button"
                    className="bw-counter-btn"
                    aria-label={isDorm ? t('r5.unit.increaseBeds') : t('r5.unit.increaseGuests')}
                    disabled={
                      isDorm
                        ? guests >= dormStop || (normalizedMaxAdults !== null && Math.max(1, guests - activeChildAges.length) >= effectiveMaxAdults)
                        : guests >= maxNonInfantGuests || Math.max(1, guests - activeChildAges.length) >= effectiveMaxAdults
                    }
                    onClick={() => {
                      setGuestsOverLimit(null);
                      const maxTotal = isDorm
                        ? dormStop
                        : Math.min(maxNonInfantGuests, effectiveMaxAdults + activeChildAges.length);
                      setGuests((current) => Math.min(maxTotal, current + 1));
                    }}
                  >+</button>
                </div>
              </div>
              {/* NEW-GCP-114 / R11-P22 Row 8: Adults-only notice when host configured maxChildren === 0 (rooms & dorms) */}
              {isAdultsOnlyRoom && (
                <div
                  data-testid="bw-adults-only-note"
                  role="note"
                  style={{
                    marginTop: 10,
                    paddingTop: 10,
                    borderTop: '1px solid var(--border-subtle, #e7dfd8)',
                    fontSize: 12,
                    color: 'var(--text-muted, #6b5a55)',
                  }}
                >
                  {t('guestCounts.adultsOnlyNoChildren')}
                </div>
              )}
              {/* MRP-106 / NEW-GCP-114 / R11-P22 Row 8: Visible Children stepper (0..effectiveMaxChildren) & per-child age dropdowns (0-17) respecting maxGuests & maxChildren */}
              {(!isDorm || showDormChildren) && !isAdultsOnlyRoom && maxNonInfantGuests > 1 && effectiveMaxChildren > 0 && (() => {
                const maxChildrenAllowed = effectiveMaxChildren;
                const childCapTotal = isDorm ? Math.min(maxNonInfantGuests, dormStopBase) : maxNonInfantGuests;
                const canAddChild = activeChildAges.length < maxChildrenAllowed && guests < childCapTotal;
                const freeMax = selectedRatePlan?.childFreeMaxAge;
                const paidMax = selectedRatePlan?.childPaidMaxAge;
                const childRate = selectedRatePlan?.childNightlyRate;
                const policyHint =
                  freeMax != null || (paidMax != null && childRate != null && childRate > 0)
                    ? [
                        freeMax != null ? `Ages 0–${freeMax} free` : null,
                        paidMax != null && childRate != null && childRate > 0
                          ? `Ages ${(freeMax ?? -1) + 1}–${paidMax} ${displayPrice(childRate)}/night`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    : serverPriceBreakdown?.childPricingSummary || null;

                return (
                  <div
                    data-testid="bw-children-selector"
                    style={{
                      marginTop: 10,
                      paddingTop: 10,
                      borderTop: '1px solid var(--border-subtle, #e7dfd8)',
                    }}
                  >
                    <div className="bw-guest-row">
                      <div>
                        <div className="bw-guest-label">{t('bookingWidget.children')}</div>
                        <div className="bw-guest-sub">
                          {t('bookingWidget.agesZeroToSeventeen')} · {policyHint ?? t('bookingWidget.upToChildrenWithinGuests', { maxChildren: maxChildrenAllowed, maxGuests: effectiveMaxGuests })}
                        </div>
                      </div>
                      <div className="bw-counter">
                        <button
                          type="button"
                          className="bw-counter-btn"
                          aria-label={t('r5.unit.decreaseChildren')}
                          data-testid="bw-children-decrease"
                          disabled={activeChildAges.length <= 0}
                          onClick={() => {
                            if (activeChildAges.length <= 0) return;
                            const nextAges = activeChildAges.slice(0, -1);
                            syncChildAges(nextAges);
                            setGuests((current) => Math.max(nextAges.length + 1, current - 1));
                          }}
                        >−</button>
                        <span className="bw-counter-val" data-testid="bw-children-count">
                          {activeChildAges.length}
                        </span>
                        <button
                          type="button"
                          className="bw-counter-btn"
                          aria-label={t('r5.unit.increaseChildren')}
                          data-testid="bw-children-increase"
                          disabled={!canAddChild}
                          onClick={() => {
                            if (!canAddChild) return;
                            const nextAges = [...activeChildAges, 6];
                            syncChildAges(nextAges);
                            setGuests((current) => Math.min(childCapTotal, current + 1));
                          }}
                        >+</button>
                      </div>
                    </div>
                    {activeChildAges.length > 0 && (
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fill, minmax(118px, 1fr))',
                          gap: 8,
                          marginTop: 8,
                        }}
                      >
                        {activeChildAges.map((age, idx) => (
                          <label
                            key={idx}
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 4,
                              fontSize: 12,
                              color: 'var(--text-muted, #6b5a55)',
                            }}
                          >
                            <span>{t('bookingWidget.childAgeLabel', { index: idx + 1 })}</span>
                            <select
                              aria-label={t('r5.unit.childAge', { index: idx + 1 })}
                              data-testid={`bw-child-age-${idx}`}
                              value={age}
                              onChange={(e) => {
                                const parsed = Number.parseInt(e.target.value, 10);
                                if (Number.isNaN(parsed) || parsed < 0 || parsed > 17) return;
                                const nextAges = activeChildAges.map((v, i) => (i === idx ? parsed : v));
                                syncChildAges(nextAges);
                              }}
                              style={{
                                minHeight: 44,
                                padding: '4px 8px',
                                borderRadius: 8,
                                border: '1px solid var(--border-subtle, #d6ccc2)',
                                background: '#fff',
                                color: 'var(--text-primary, #3b1f1e)',
                                fontSize: 16,
                              }}
                            >
                              {Array.from({ length: 18 }, (_, a) => (
                                <option key={a} value={a}>
                                  {a === 0 ? 'Under 1 yr' : `${a} ${a === 1 ? 'yr' : 'yrs'}`}
                                </option>
                              ))}
                            </select>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
              {isDorm && dormMinAge != null && dormMinAge >= 18 && (
                <div
                  className="mt-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900"
                  role="note"
                  data-testid="bw-dorm-age-notice"
                >
                  <span>
                    {t('bookingWidget.noChildrenDormNotice', { minAge: dormMinAge })}{' '}
                  </span>
                  <a
                    href={privateRoomsHref ?? (propertySlug ? `/homes/${propertySlug}` : '/search')}
                    className="font-semibold underline text-rose-900 hover:text-rose-700"
                    data-testid="bw-dorm-private-rooms-link"
                  >
                    {t('bookingWidget.viewPrivateRooms')}
                  </a>
                </div>
              )}
            </div>
          )}
        </div>
        {!isDorm && (cotAvailability?.cotAvailable === true || (cotAvailable === true && cotAvailability === null)) && (() => {
          const cotFree = cotAvailability ? cotAvailability.freeForDates : cotTotalOwned;
          const cotFee = cotAvailability ? cotAvailability.optionalFeeInr : cotOptionalFeeInr;
          const isSoldOut = cotAvailability !== null && cotAvailability.freeForDates <= 0;
          const cotLabel = isSoldOut
            ? t('guestCounts.cotNoneFreeForDates')
            : cotFee != null && cotFee > 0
              ? t('guestCounts.cotAvailableWithFee', { fee: displayPrice(cotFee) })
              : t('guestCounts.cotAvailableFree');
          return (
            <p
              role="status"
              data-testid="bw-cot-availability"
              style={{
                marginTop: 8,
                fontSize: 12,
                lineHeight: 1.45,
                color: isSoldOut ? 'var(--support-error, #b91c1c)' : 'var(--text-muted, #6b5a55)',
              }}
            >
              {cotLabel}
              {!isSoldOut && cotAvailability !== null && cotFree > 0 && (
                <>
                  {' · '}
                  {t(cotFree === 1 ? 'guestCounts.cotFreeCountOne' : 'guestCounts.cotFreeCountMany', { count: cotFree })}
                </>
              )}
            </p>
          );
        })()}
        {!isDorm && capacityMismatch != null && (
          <p
            role="status"
            data-testid="bw-capacity-mismatch-hint"
            style={{ marginTop: 8, fontSize: 12, lineHeight: 1.45, color: 'var(--text-muted, #6b5a55)' }}
          >
            {guestCapacityMismatchMessage(capacityMismatch)}
          </p>
        )}
        {/* TASK-10299183: small-party discount hint when small-party pricing is configured and guest count qualifies (1-2 guests) */}
        {showSmallPartyHint && (
          <div
            className="bw-small-party-hint"
            data-testid="booking-small-party-hint"
            role="status"
            style={{
              marginTop: 8,
              padding: '6px 10px',
              borderRadius: 8,
              backgroundColor: '#ecfdf5',
              border: '1px solid #a7f3d0',
              color: '#065f46',
              fontSize: '12px',
              fontWeight: 500,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span aria-hidden="true" style={{ fontSize: '13px' }}>✨</span>
            <span>{smallPartyHint || SMALL_PARTY_HINT_DEFAULT}</span>
          </div>
        )}
        {/* HSL-011: live beds-left for the chosen nights (smallest free count across them). Only printed when the
            availability data gave a count for every night; never a guess. */}
        {isDorm && dormBedsLeft != null && (
          <p
            className="text-xs"
            data-testid="dorm-beds-left"
            style={{ margin: '6px 0 0', fontWeight: 600, color: dormBedsLeft <= 2 ? '#b45309' : 'var(--text-muted, #6b5a55)' }}
          >
            {dormBedCount != null
              ? `${dormBedsLeft} of ${dormBedCount} ${dormBedCount === 1 ? 'bed' : 'beds'} left`
              : `${dormBedsLeft} ${dormBedsLeft === 1 ? 'bed' : 'beds'} left`}
          </p>
        )}
        {dormOverBeds && (
          <div className="text-xs text-support-error space-y-1.5" role="alert" data-testid="dorm-over-beds" style={{ margin: '4px 0 0' }}>
            <p style={{ margin: 0 }}>
              {dormBedsLeft === 1
                ? t('bookingWidget.onlyOneBedLeft', { count: dormBedsLeft })
                : t('bookingWidget.onlyBedsLeft', { count: dormBedsLeft })}
            </p>
            <button
              type="button"
              data-testid="dorm-group-split-btn"
              onClick={() => setMultiRoomOpen(true)}
              className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50"
            >
              {t('bookingWidget.bookAcrossMultipleDorms')}
            </button>
          </div>
        )}
        {/* HSL-117: Night-by-night flexible Mixed vs Female-Only dorm selector */}
        {isFlexibleDorm && (
          <fieldset
            data-testid="flexible-dorm-gender-selector"
            style={{ border: 'none', padding: 0, margin: '12px 0', display: 'grid', gap: 8 }}
          >
            <legend style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
              {t('bookingWidget.dormRoomType')}
            </legend>
            <div role="radiogroup" aria-label={t('r5.unit.dormRoomType')} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button
                type="button"
                role="radio"
                data-testid="flexible-dorm-kind-mixed"
                aria-checked={dormGenderKind === 'Mixed'}
                disabled={!flexGenderSelection.mixedOpen}
                onClick={() => {
                  if (flexGenderSelection.mixedOpen) setDormGenderKind('Mixed');
                }}
                style={{
                  textAlign: 'left',
                  minHeight: 44,
                  padding: '8px 10px',
                  borderRadius: 10,
                  border: dormGenderKind === 'Mixed' && flexGenderSelection.mixedOpen ? '2px solid #0f172a' : '1px solid #cbd5e1',
                  background: !flexGenderSelection.mixedOpen ? '#f1f5f9' : dormGenderKind === 'Mixed' ? '#f8fafc' : '#fff',
                  opacity: flexGenderSelection.mixedOpen ? 1 : 0.65,
                  cursor: flexGenderSelection.mixedOpen ? 'pointer' : 'not-allowed',
                }}
              >
                <div style={{ fontWeight: 600, fontSize: 13, color: '#0f172a' }}>{t('bookingWidget.mixed')}</div>
                <div style={{ fontSize: 11, color: flexGenderSelection.mixedOpen ? '#475569' : '#b45309' }}>
                  {flexGenderSelection.mixedClosedReason ?? t('bookingWidget.openForMixedGuests')}
                </div>
              </button>
              <button
                type="button"
                role="radio"
                data-testid="flexible-dorm-kind-femaleonly"
                aria-checked={dormGenderKind === 'FemaleOnly'}
                disabled={!flexGenderSelection.femaleOnlyOpen}
                onClick={() => {
                  if (flexGenderSelection.femaleOnlyOpen) setDormGenderKind('FemaleOnly');
                }}
                style={{
                  textAlign: 'left',
                  minHeight: 44,
                  padding: '8px 10px',
                  borderRadius: 10,
                  border: dormGenderKind === 'FemaleOnly' && flexGenderSelection.femaleOnlyOpen ? '2px solid #0f172a' : '1px solid #cbd5e1',
                  background: !flexGenderSelection.femaleOnlyOpen ? '#f1f5f9' : dormGenderKind === 'FemaleOnly' ? '#f8fafc' : '#fff',
                  opacity: flexGenderSelection.femaleOnlyOpen ? 1 : 0.65,
                  cursor: flexGenderSelection.femaleOnlyOpen ? 'pointer' : 'not-allowed',
                }}
              >
                <div style={{ fontWeight: 600, fontSize: 13, color: '#0f172a' }}>{t('bookingWidget.femaleOnly')}</div>
                <div style={{ fontSize: 11, color: flexGenderSelection.femaleOnlyOpen ? '#475569' : '#b45309' }}>
                  {flexGenderSelection.femaleOnlyClosedReason ?? t('bookingWidget.openForFemaleGuests')}
                </div>
              </button>
            </div>
            {flexibleDormBothClosed && (
              <p role="alert" style={{ margin: 0, fontSize: 12, color: '#b91c1c' }}>
                {t('bookingWidget.dormMixedFemaleSpanError')}
              </p>
            )}
          </fieldset>
        )}
        {/* HSL-053 / HSL-109 / HSL-119: lower/upper bunk preference selector */}
        {isDorm && allowGuestBunkSelection !== false && (
          <BunkPreferenceSelector
            value={bunkPreference}
            lowerBunkFeeInr={computedLowerBunkFee}
            onChange={setBunkPreference}
          />
        )}
        {/* BNB-105: optional room choice */}
        {!isDorm && listingId != null && (
          <RoomChoiceSelector
            listingId={Number(listingId)}
            checkIn={dateRange.startDate ? toCalendarISO(startOfCalendarDay(dateRange.startDate)) : null}
            checkOut={dateRange.endDate ? toCalendarISO(startOfCalendarDay(dateRange.endDate)) : null}
            tenantSlug={verifiedTenantSlug}
            value={pickedRoom}
            onChange={setPickedRoom}
          />
        )}
        {/* CLU-154: Live daytime-event surcharge selector & server quote for whole villas/clusters */}
        {!isDorm && listingId != null && (
          <DaytimeEventSurchargeCard
            listingId={listingId}
            explicitTenant={verifiedTenantSlug}
            baseStayTotalInr={serverPriceBreakdown?.finalAmount ?? null}
            onQuoteChange={handleDayEventChange}
          />
        )}
        {publicRatePlans.length > 1 && (
          <div
            className="bw-rate-plan-selector"
            data-testid="bw-rate-plan-selector"
            role="radiogroup"
            aria-label={t('r5.unit.ratePlanOptions')}
            style={{
              marginTop: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            {/* Founder ruling 2026-10-21: the API now offers only genuinely different deals (meals or a
                cancellation rule), so each choice is named in plain words — never the internal/OTA plan name —
                and priced with its own checkout quote, all fees included. */}
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary, #475569)' }}>
              {t('bookingWidget.chooseOne')}
            </div>
            {publicRatePlans.map((plan) => {
              const isSelected = (selectedRatePlan?.id ?? publicRatePlans[0]?.id) === plan.id;
              const planQuoteTotal = plan.guestQuote?.finalAmount != null && plan.guestQuote.finalAmount > 0
                ? plan.guestQuote.finalAmount
                : null;
              return (
                <button
                  key={plan.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  data-testid={`bw-rate-plan-option-${plan.id}`}
                  onClick={() => setSelectedRatePlanId(plan.id)}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: isSelected
                      ? '2px solid var(--accent-primary, #0f172a)'
                      : '1px solid var(--border-subtle, #e2e8f0)',
                    background: isSelected ? 'var(--bg-subtle, #f8fafc)' : '#ffffff',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                    {(() => {
                      const guestPublicTitle = resolveRatePlanPublicTitle(plan);
                      return guestPublicTitle ? (
                        <div
                          data-testid={`rate-plan-public-title-${plan.id}`}
                          style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary, #0f172a)', lineHeight: 1.3 }}
                        >
                          {guestPublicTitle}
                        </div>
                      ) : null;
                    })()}
                    <div
                      data-testid={`rate-plan-meal-badge-${plan.id}`}
                      style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-primary, #0f172a)' }}
                    >
                      {plainMealLabel(plan.mealPlanLabel || plan.mealPlanCode)}
                    </div>
                    {plan.publicDescription && (
                      <p
                        data-testid={`rate-plan-public-description-${plan.id}`}
                        style={{ fontSize: 11.5, color: 'var(--text-secondary, #475569)', margin: '1px 0 0', lineHeight: 1.4 }}
                      >
                        {plan.publicDescription}
                      </p>
                    )}
                    {Array.isArray(plan.benefitHighlights) && plan.benefitHighlights.length > 0 && (
                      <ul
                        data-testid={`rate-plan-benefit-highlights-${plan.id}`}
                        aria-label={t('ratePlans.highlightsAriaLabel')}
                        style={{
                          listStyle: 'none',
                          margin: '3px 0 0',
                          padding: 0,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 2,
                        }}
                      >
                        {plan.benefitHighlights.slice(0, 3).map((highlight, hIdx) => (
                          <li
                            key={`${plan.id}-hl-${hIdx}`}
                            style={{
                              display: 'flex',
                              alignItems: 'flex-start',
                              gap: 5,
                              fontSize: 11.5,
                              color: '#157046',
                              lineHeight: 1.35,
                            }}
                          >
                            <span aria-hidden="true" style={{ fontWeight: 700, flexShrink: 0 }}>✓</span>
                            <span>{highlight}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <RatePlanBadgesWave9
                      isRecommended={Boolean(plan.isRecommended)}
                      isTaxInclusive={Boolean(
                        plan.isTaxInclusive ?? (planQuoteTotal != null && (plan.guestQuote?.gstAmount ?? 0) > 0),
                      )}
                      gstAmount={plan.guestQuote?.gstAmount}
                    />
                    {plan.isAgentRate && (
                      <div
                        data-testid={`rate-plan-agent-badge-${plan.id}`}
                        style={{ fontSize: 11, fontWeight: 600, color: 'var(--accent-primary, #0f172a)' }}
                      >
                        {plan.agentName ? `Special rate from ${plan.agentName}` : 'Travel agent rate'}
                      </div>
                    )}
                    {plan.package && (
                      <div
                        data-testid={`rate-plan-package-${plan.id}`}
                        style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginTop: 4 }}
                      >
                        {plan.package.photoUrl && (
                          <img
                            src={plan.package.photoUrl}
                            alt={plan.package.title}
                            style={{ width: 56, height: 56, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                          />
                        )}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary, #0f172a)' }}>
                            {plan.package.title}
                          </div>
                          {plan.package.items.length > 0 && (
                            <div style={{ fontSize: 11, color: 'var(--text-secondary, #475569)' }}>
                              {plan.package.items.slice(0, 3).map((item) =>
                                `${item.quantity > 1 ? `${item.quantity}× ` : ''}${item.label}`
                              ).join(' · ')}
                              {plan.package.items.length > 3 ? ` +${plan.package.items.length - 3} more` : ''}
                            </div>
                          )}
                          <span
                            role="button"
                            tabIndex={0}
                            data-testid={`rate-plan-package-details-${plan.id}`}
                            onClick={(ev) => {
                              ev.stopPropagation();
                              setOpenPackageModal(plan.package ?? null);
                            }}
                            onKeyDown={(ev) => {
                              if (ev.key === 'Enter' || ev.key === ' ') {
                                ev.preventDefault();
                                ev.stopPropagation();
                                setOpenPackageModal(plan.package ?? null);
                              }
                            }}
                            style={{ fontSize: 11, fontWeight: 600, color: 'var(--accent-primary, #0f172a)', textDecoration: 'underline', cursor: 'pointer', alignSelf: 'flex-start' }}
                          >
                            {t('bookingWidget.seeWhatsIncluded')}
                          </span>
                        </div>
                      </div>
                    )}
                    {Array.isArray(plan.cancellationTiers) && plan.cancellationTiers.length > 0 ? (
                      <RatePlanCancellationTimeline
                        tiers={plan.cancellationTiers}
                        checkInDate={dateRange.startDate}
                        compact
                        testId={`rate-plan-cancel-tiers-${plan.id}`}
                      />
                    ) : (
                      <div style={{ fontSize: 11, color: 'var(--text-secondary, #64748b)' }}>
                        {plan.cancellationSummary}
                      </div>
                    )}
                    {(plan.allowPromoCodeStacking === false ||
                      plan.allowLosStacking === false ||
                      plan.allowRepeatGuestStacking === false) && (
                      <div
                        data-testid={`rate-plan-stacking-rules-${plan.id}`}
                        style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 3 }}
                      >
                        {plan.allowPromoCodeStacking === false && (
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 500,
                              color: '#92400e',
                              background: '#fef3c7',
                              border: '1px solid #fde68a',
                              borderRadius: 999,
                              padding: '1px 7px',
                            }}
                          >
                            {t('ratePlans.promoNotStackableBadge')}
                          </span>
                        )}
                        {plan.allowLosStacking === false && (
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 500,
                              color: '#475569',
                              background: '#f1f5f9',
                              border: '1px solid #e2e8f0',
                              borderRadius: 999,
                              padding: '1px 7px',
                            }}
                          >
                            {t('ratePlans.losNotStackableBadge')}
                          </span>
                        )}
                        {plan.allowRepeatGuestStacking === false && (
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 500,
                              color: '#475569',
                              background: '#f1f5f9',
                              border: '1px solid #e2e8f0',
                              borderRadius: 999,
                              padding: '1px 7px',
                            }}
                          >
                            {t('ratePlans.repeatGuestNotStackableBadge')}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  {/* TASK-1040051 / GUEST-083: no INR figure on a card while the server refuses to price this stay,
                      or when no dates are picked and the plan has no positive base nightly rate (prevents ₹0 / night or bare meal supplement). */}
                  {pricingRefusedMessage == null && (planQuoteTotal != null || (plan.effectiveNightlyRate > 0 && (plan.baseNightlyRate == null || plan.baseNightlyRate > 0))) && (
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary, #0f172a)' }}>
                      {displayPrice(planQuoteTotal ?? plan.effectiveNightlyRate)}
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text-secondary, #64748b)' }}>
                      {planQuoteTotal != null ? 'total, all fees included' : '/ night'}
                    </div>
                  </div>
                  )}
                </button>
              );
            })}
            {openPackageModal && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label={openPackageModal.title}
                data-testid="rate-plan-package-modal"
                style={{
                  border: '1px solid var(--border-subtle, #e2e8f0)',
                  borderRadius: 10,
                  padding: 12,
                  background: '#ffffff',
                  marginTop: 6,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary, #0f172a)' }}>
                    {openPackageModal.title}
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpenPackageModal(null)}
                    style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-secondary, #64748b)', background: 'transparent', border: 'none', cursor: 'pointer' }}
                  >
                    {t('common.close')}
                  </button>
                </div>
                {openPackageModal.description && (
                  <p style={{ fontSize: 12, color: 'var(--text-secondary, #475569)', marginTop: 4 }}>
                    {openPackageModal.description}
                  </p>
                )}
                <ul style={{ margin: '6px 0 0 16px', padding: 0, fontSize: 12, color: 'var(--text-primary, #0f172a)' }}>
                  {openPackageModal.items.map((item, idx) => (
                    <li key={idx}>
                      {item.quantity > 1 ? `${item.quantity}× ` : ''}{item.label}
                      {formatPackageItemBasis(item.basis)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
        {/* MRP-120: When only one public rate plan exists, still surface its guest-facing public title, description, and benefit highlights */}
        {publicRatePlans.length === 1 && selectedRatePlan && (() => {
          const singleTitle = resolveRatePlanPublicTitle(selectedRatePlan);
          const singleDesc = selectedRatePlan.publicDescription;
          const singleHighlights = Array.isArray(selectedRatePlan.benefitHighlights)
            ? selectedRatePlan.benefitHighlights.slice(0, 3)
            : [];
          const singleTiers = Array.isArray(selectedRatePlan.cancellationTiers)
            ? selectedRatePlan.cancellationTiers
            : [];
          if (!singleTitle && !singleDesc && singleHighlights.length === 0 && singleTiers.length === 0) return null;
          return (
            <div
              data-testid="bw-single-rate-plan-highlights"
              style={{
                marginTop: 10,
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid var(--border-subtle, #e2e8f0)',
                background: 'var(--bg-subtle, #f8fafc)',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              {singleTitle && (
                <div
                  data-testid={`rate-plan-public-title-${selectedRatePlan.id}`}
                  style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary, #0f172a)' }}
                >
                  {singleTitle}
                </div>
              )}
              {singleDesc && (
                <p
                  data-testid={`rate-plan-public-description-${selectedRatePlan.id}`}
                  style={{ fontSize: 11.5, color: 'var(--text-secondary, #475569)', margin: 0, lineHeight: 1.4 }}
                >
                  {singleDesc}
                </p>
              )}
              {singleHighlights.length > 0 && (
                <ul
                  data-testid={`rate-plan-benefit-highlights-${selectedRatePlan.id}`}
                  aria-label={t('ratePlans.highlightsAriaLabel')}
                  style={{ listStyle: 'none', margin: '2px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 2 }}
                >
                  {singleHighlights.map((highlight, hIdx) => (
                    <li
                      key={`${selectedRatePlan.id}-single-hl-${hIdx}`}
                      style={{ display: 'flex', alignItems: 'flex-start', gap: 5, fontSize: 11.5, color: '#157046', lineHeight: 1.35 }}
                    >
                      <span aria-hidden="true" style={{ fontWeight: 700, flexShrink: 0 }}>✓</span>
                      <span>{highlight}</span>
                    </li>
                  ))}
                </ul>
              )}
              {singleTiers.length > 0 && (
                <RatePlanCancellationTimeline
                  tiers={singleTiers}
                  checkInDate={dateRange.startDate}
                  compact
                  testId={`rate-plan-cancel-tiers-${selectedRatePlan.id}`}
                />
              )}
            </div>
          );
        })()}
        {/* MRP-111: Private promo voucher unlock & mixed-rate blended stay breakdown */}
        {Number(listingId) > 0 && (
          <div style={{ marginTop: 12 }}>
            <PrivatePromoAndBlendedStayCard
              listingId={Number(listingId)}
              checkinDate={gstRangeStartIso ?? undefined}
              blendedNights={blendedStayNights}
              tenantSlug={verifiedTenantSlug}
              existingPublicPlanIds={existingPublicPlanIds}
              initialCode={unlockedRateCode ?? undefined}
              onUnlockedCode={handlePrivatePromoUnlocked}
            />
          </div>
        )}
        {/* The hint and legend sit BELOW the joined dates + guests card: the guests cell has no
            top border, so anything rendered between the two halves splits the card. */}
        {/* Incomplete date hint */}
        {dateRange.startDate && !dateRange.endDate && (
          <p
            role="status"
            data-testid="guest-booking-incomplete-dates"
            className="text-xs text-text-secondary"
            style={{ marginTop: 8 }}
          >
            {effectiveMinStayNights > 1
              ? t('bookingWidget.selectCheckoutMinNights', { count: effectiveMinStayNights })
              : t('bookingWidget.selectCheckoutMinOneNight')}
          </p>
        )}
        {/* v2 block (4): Price breakdown — hidden until both dates are selected (TASK-4276)
            AND the range is valid (checkout > checkin) (TASK-4284).
            Showing a breakdown for a reversed or same-day range would display either a
            missing-GST or ₹1 total, misleading the guest.
            TASK-4303: also held behind a skeleton until per-date pricing + fee percent have
            resolved — the provisional breakdown (base rate × nights, ₹0 processing fee) read
            ~12% below the settled total and silently jumped once the API responded. */}
        {/* DESIGN-030: while unavailable, skip the purchase-ready skeleton/breakdown. */}
        {hasSelectedRange && !invalidIstStayRange && !datesUnavailable && rangePricingPending && (
          <div className="lv-price-rows" data-testid="bw-breakdown-pending" aria-busy="true" role="status">
            <div className="lv-price-row">
              <span className="inline-block h-4 w-32 animate-pulse rounded bg-[#f0e6dc]" aria-hidden="true" />
              <span className="lv-num inline-block h-4 w-16 animate-pulse rounded bg-[#f0e6dc]" aria-hidden="true" />
            </div>
            <div className="lv-price-row">
              <span className="inline-block h-4 w-24 animate-pulse rounded bg-[#f0e6dc]" aria-hidden="true" />
              <span className="lv-num inline-block h-4 w-12 animate-pulse rounded bg-[#f0e6dc]" aria-hidden="true" />
            </div>
            <p className="text-xs text-text-muted" style={{ marginTop: 4 }}>{t('bookingWidget.fetchingPrices')}</p>
          </div>
        )}
        {hasSelectedRange && !invalidIstStayRange && datesUnavailable && displayFinalTotal > 0 && !rangePricingPending && (
          <p
            className="text-sm text-text-muted"
            data-testid="bw-unavailable-price-hint"
            style={{ marginTop: 8, lineHeight: 1.45 }}
          >
            {t('bookingWidget.datesWouldBeHint', { price: displayPrice(displayFinalTotal) })}
          </p>
        )}
        {hasSelectedRange && !invalidIstStayRange && !datesUnavailable && !rangePricingPending && pricingRefusedMessage != null && (
          <p
            role="alert"
            data-testid="bw-pricing-not-configured"
            className="text-sm text-support-error"
            style={{ marginTop: 8, lineHeight: 1.45 }}
          >
            {pricingRefusedMessage}
            {pricingRefusedByApi == null && (
              <>
                {' '}
                <button type="button" onClick={retryQuote} data-testid="bw-quote-retry" style={PRICE_TRY_AGAIN_STYLE}>
                  {t('yourBooking.tryAgain')}
                </button>
              </>
            )}
          </p>
        )}
        {hasSelectedRange && !invalidIstStayRange && !datesUnavailable && !rangePricingPending && pricingRefusedMessage == null && (
        <div className="lv-price-rows">
          {/* TASK-1039948 / TASK-10299208: Direct booking pricing tier public display — only when the guest chose between options, in plain words (never internal ratePlanName) */}
          {publicRatePlans.length > 1 && selectedRatePlan && (
            <div className="lv-price-row" style={{ display: 'block', paddingBottom: 6 }}>
              <PricingTierDisplay
                ratePlanName={resolveRatePlanPublicTitle(selectedRatePlan)}
                cancellationPolicy={cancellationTrustText || selectedRatePlan?.cancellationSummary || selectedRatePlan?.cancellationPolicy}
                mealPlanLabel={selectedRatePlan?.mealPlanLabel}
                mealPlanCode={selectedRatePlan?.mealPlanCode}
              />
            </div>
          )}
          {/* TASK-4282: Show per-night breakdown when rates vary, or averaged format when uniform */}
          {(() => {
            // Collect daily prices for the selected range
            const dailyPrices: { date: string; price: number }[] = [];
            if (dateRange.startDate && dateRange.endDate) {
              let d = startOfCalendarDay(dateRange.startDate);
              const end = startOfCalendarDay(dateRange.endDate);
              while (d.getTime() < end.getTime()) {
                const iso = toCalendarISO(d);
                const price = calendarDailyPrices.get(iso) ?? effectiveDailyPricing?.actualPrice ?? 0;
                dailyPrices.push({ date: iso, price });
                d = addDays(d, 1);
              }
            }

            // Check if rates vary
            const uniquePrices = new Set(dailyPrices.map(dp => dp.price));
            const ratesVary = uniquePrices.size > 1;

            // HSL-010: a dorm's per-night rows are PER BED (calendar rate) while the subtotal is beds x that — rows
            // that cannot sum to the subtotal read as a hidden fee, so a dorm always uses the single priced line.
            const isBedPricedStay = serverGstMatchesSelection && !!serverPriceBreakdown?.priceLine;

            // GUEST-048: the nightly rows come from the CALENDAR endpoint, which knows nothing about the minimum-price
            // floor, long-stay or last-minute rules the checkout quote applies. When the quote is in and those rows
            // do not add up to the quote's subtotal, the rows would show pre-adjustment prices above a lower
            // subtotal (the date sheet and this list said 3,150 while the box charged 2,882) - so fall back to the
            // quote's own single line, which is the price actually charged.
            const rowsSum = dailyPrices.reduce((sum, dp) => sum + dp.price, 0);
            const rowsMatchQuote = serverChargeableBase == null || Math.abs(rowsSum - breakdownPrice) <= Math.max(1, dailyPrices.length);

            if (ratesVary && dailyPrices.length > 0 && !isBedPricedStay && rowsMatchQuote) {
              // Show per-night breakdown
              return (
                <>
                  {dailyPrices.map((dp, idx) => {
                    const formatted = formatIsoDateInTimezone(dp.date, 'EEE d MMM', timezoneId);
                    const parts = formatted.split(' ');
                    const dayName = parts[0];
                    const dateNum = parts.slice(1).join(' ');
                    return (
                      <div key={idx} className="lv-price-row" data-testid={`bw-bd-night-row-${idx}`}>
                        <span className="text-sm">
                          {dayName} {dateNum}
                        </span>
                        <span className="lv-num">{displayPrice(dp.price)}</span>
                      </div>
                    );
                  })}
                  <div className="lv-price-row" data-testid="bw-bd-accommodation-subtotal">
                    <span className="font-semibold">{t('bookingWidget.subtotal')}</span>
                    <span className="lv-num font-semibold">{displayPrice(breakdownPrice)}</span>
                  </div>
                  {/* Founder ruling 2026-10-21: the nightly rows above already include the direct-booking
                      discount, so say so — the saving is never netted in silently. */}
                  {mayShowStruckPrice() && directDiscountAmount > 0 && (
                    <p
                      className="text-xs"
                      data-testid="bw-bd-direct-saving-note"
                      style={{ color: '#157046', margin: '2px 0 0' }}
                    >
                      {t('bookingWidget.includesDirectDiscountSave', { percent: directDiscountPercent, savings: displayPrice(directDiscountAmount) })}
                    </p>
                  )}
                </>
              );
            } else {
              // Founder ruling 2026-10-21: show the standard rate × nights, then the direct-booking discount as
              // its own line — instead of a nightly rate that already had the discount netted in silently.
              const standardStay = mayShowStruckPrice() && directDiscountAmount > 0 && serverPriceBreakdown ? serverPriceBreakdown.baseAmount : null;
              // GCP-032: the server's extra-guest part is inside the room figure; it gets its own line and comes out of this one.
              const extraPart = serverGstMatchesSelection ? Math.round(serverPriceBreakdown?.extraGuestPortion ?? 0) : 0;
              const roomShown = Math.round(standardStay ?? breakdownPrice) - extraPart;
              const nightlyShown = priceDetails.nights > 0 && (standardStay != null || extraPart > 0)
                ? Math.round(roomShown / priceDetails.nights)
                : perNightForDisplay;
              return (
                <>
                  <div className="lv-price-row" data-testid="price-line-base">
                    <span>
                      {serverGstMatchesSelection && serverPriceBreakdown?.priceLine
                        ? /* HSL-010: a dorm stay is priced per bed — the server's own line ("3 beds x Rs 799 x 2 nights")
                             explains the total instead of a misleading per-night average. */
                          serverPriceBreakdown.priceLine
                        : priceDetails.nights > 0 && nightlyShown > 0
                          ? // GUEST-192: never print "rate × nights" that does not multiply out to the amount beside it.
                            Math.round(nightlyShown * priceDetails.nights) !== roomShown
                            ? `${priceDetails.nights} ${priceDetails.nights === 1 ? 'night' : 'nights'}`
                            : `${displayPrice(nightlyShown)} × ${priceDetails.nights} ${priceDetails.nights === 1 ? 'night' : 'nights'}`
                          : 'Accommodation'}
                    </span>
                    <span className="lv-num">{displayPrice(extraPart > 0 ? roomShown : standardStay ?? breakdownPrice)}</span>
                  </div>
                  {extraPart > 0 && (() => {
                    const effectiveIncluded = serverPriceBreakdown?.includedGuests ?? includedGuests;
                    const extraGuestCount =
                      effectiveIncluded != null && effectiveIncluded > 0 && guests > effectiveIncluded
                        ? guests - effectiveIncluded
                        : null;
                    const extraGuestLabel =
                      extraGuestCount == null
                        ? t('guestCounts.extraGuestFeePlain')
                        : extraGuestCount === 1
                          ? t('guestCounts.extraGuestFeeLineOne', { count: 1 })
                          : t('guestCounts.extraGuestFeeLine', { count: extraGuestCount });
                    return (
                      <div className="lv-price-row" data-testid="bw-bd-extra-guest-row">
                        <span>{extraGuestLabel}</span>
                        <span className="lv-num">{displayPrice(extraPart)}</span>
                      </div>
                    );
                  })()}
                  {standardStay != null && (
                    <div className="lv-price-row" data-testid="bw-bd-direct-discount" data-sign="negative">
                      <span style={{ color: '#157046' }}>{t('bookingWidget.directBookingDiscount', { percent: directDiscountPercent })}</span>
                      <span className="lv-num" style={{ color: '#157046' }}>−{displayPrice(directDiscountAmount)}</span>
                    </div>
                  )}
                </>
              );
            }
          })()}



          {/* CFB-009 / BNB-009 / BNB-010: Optional "Add breakfast" toggle for Room-Only (EP) direct bookings */}
          {breakfastPricePerPerson > 0 && priceDetails.nights > 0 && (
            <label
              className="lv-price-row"
              data-testid="bw-add-breakfast-toggle"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '8px 10px',
                margin: '4px 0',
                borderRadius: 8,
                border: '1px solid var(--border-subtle, #e2e8f0)',
                background: includeBreakfast ? 'var(--bg-muted, #f8fafc)' : 'transparent',
                cursor: 'pointer',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={includeBreakfast}
                  onChange={(e) => setIncludeBreakfast(e.target.checked)}
                  data-testid="bw-add-breakfast-checkbox"
                />
                <span>
                  {t('bookingWidget.addBreakfastOption', { price: displayPrice(breakfastPricePerPerson) })}
                </span>
              </span>
              <span className="lv-num" style={{ fontSize: 13, fontWeight: 600 }}>
                +{displayPrice(Math.round(breakfastPricePerPerson * guests * priceDetails.nights))}
              </span>
            </label>
          )}

          {/* CFB-006 / CLU-016: Cleaning fee shown honestly as its own line item on the first screen before payment. */}
          {planFeeLineAmount > 0 && (
            <div className="lv-price-row" data-testid="mrp-098-plan-fee-row">
              <span>{planFeeLabel}</span>
              <span className="lv-num">{displayPrice(planFeeLineAmount)}</span>
            </div>
          )}

          {cleaningFeeLineAmount > 0 && (
            <div className="lv-price-row" data-testid="bw-bd-cleaning-fee-row">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                {t('bookingWidget.cleaningFee')}
                <FeeInfoTip fee="cleaning" label={t('bookingWidget.cleaningFee')} testId="fee-info-cleaning" />
              </span>
              <span className="lv-num">{displayPrice(cleaningFeeLineAmount)}</span>
            </div>
          )}

          {/* CFB-009 / BNB-009 / BNB-010: Breakfast extra line item when guest ticks "Add breakfast". */}
          {breakfastExtraLineAmount > 0 && (
            <div className="lv-price-row" data-testid="bw-bd-breakfast-extra-row">
              <span>
                {t('bookingWidget.breakfastLineItem', {
                  price: displayPrice(breakfastPricePerPerson),
                  guests,
                  guestUnit: guests === 1 ? t('bookingWidget.guest') : t('bookingWidget.guestsLower'),
                  nights: priceDetails.nights,
                  nightUnit: priceDetails.nights === 1 ? t('bookingWidget.night') : t('bookingWidget.nights'),
                })}
              </span>
              <span className="lv-num">{displayPrice(breakfastExtraLineAmount)}</span>
            </div>
          )}

          {/* HSL-119: Lower-bunk surcharge line item matching RazorpayPaymentService.TotalBunkSurcharge. */}
          {appliedLowerBunkFee > 0 && (
            <div className="lv-price-row" data-testid="bw-bd-lower-bunk-row">
              <span>{t('bookingWidget.lowerBunkPreference')}</span>
              <span className="lv-num">{displayPrice(appliedLowerBunkFee)}</span>
            </div>
          )}

          {/* MRP-106: Itemized child age-band fee when server quotes a positive child charge */}
          {serverGstMatchesSelection &&
            serverPriceBreakdown?.childChargeAmount != null &&
            serverPriceBreakdown.childChargeAmount > 0 && (
              <div className="lv-price-row" data-testid="bw-children-fee-row">
                <span>
                  {serverPriceBreakdown.childPricingSummary ||
                    `Children (${activeChildAges.map((a) => `age ${a}`).join(', ')})`}
                </span>
                <span className="lv-num">{displayPrice(Math.round(serverPriceBreakdown.childChargeAmount))}</span>
              </div>
            )}

          {gstSlabPercent != null && breakdownPrice > 0 && gstLineAmount > 0 && (
            <div
              className="lv-price-row"
              data-testid="bw-bd-gst-row"
              data-gst-source={hasServerGst ? 'server-exclusive-gst' : 'client-gst-estimate'}
            >
              <span>GST ({gstSlabPercent}%)</span>
              <span className="lv-num">{displayPrice(gstLineAmount)}</span>
            </div>
          )}

          {/* TASK-8293: tourist tax is inside the server FinalAmount the Total prefers, so it
              must appear as its own line or the breakdown does not sum to its own Total. */}
          {touristTaxLineAmount > 0 && (
            <div className="lv-price-row" data-testid="bw-bd-tourist-tax-row">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                {t('bookingWidget.touristTax')}
                {/* TASK-102113: (?) tooltip explaining the levy — hover on desktop, tap popover on mobile. */}
                <FeeInfoTip fee="touristTax" label={t('bookingWidget.touristTax')} testId="fee-info-tourist-tax" />
              </span>
              <span className="lv-num">{displayPrice(touristTaxLineAmount)}</span>
            </div>
          )}

          {/* TASK-4725: the extra-guest-fee breakdown row was removed — the server-authoritative
              Razorpay charge never included that component, so the row never matched what the
              guest was actually billed. priceDetails.extraGuestsFee is still computed above for
              potential guest-count validation use elsewhere. */}

          {/* TASK-2631 final fix: phantom discount line — appliedDiscountPercent from globalDiscountPercent is not applied to finalTotal, so we hide it to prevent "vapor" discount display */}

          {/* TASK-4322: "Long-stay discount" row removed — it was rendering the tenant
              GLOBAL discount (already netted into breakdownPrice above) mislabeled as a
              TASK-571 LOS discount, and double-subtracting it from the total. The calendar
              pricing DTO has no genuine per-day LOS field today; re-add this row only when
              TASK-571 wires real LOS data through (see the fetchCalendarPricing / disabled
              LOS-fetch-effect comments above). */}

          {showProcessingFeeLine && (
          <div className="lv-price-row" data-testid="bw-bd-service-fee-row">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {t('bookingWidget.paymentProcessing')}{convenienceFeePctLabel > 0 ? ` (${convenienceFeePctLabel}%)` : ''}
              {/* TASK-102113: (?) tooltip — hover on desktop, tap popover on mobile.
                  Replaces the bare HelpCircle icon (aria-label only, undiscoverable on touch). */}
              <FeeInfoTip fee="paymentProcessing" label={t('bookingWidget.paymentProcessing')} testId="fee-info-payment-processing" />
            </span>
            <span className="lv-num">{displayPrice(breakdownConvenienceFee)}</span>
          </div>
          )}

          {referralDiscountApplied > 0 && (
            <div className="lv-price-row">
              <span style={{ color: '#157046' }}>{t('bookingWidget.referralReward')}</span>
              <span className="lv-num" style={{ color: '#157046' }}>−{displayPrice(referralDiscountApplied)}</span>
            </div>
          )}

          {promoDiscountApplied > 0 && (
            <div className="lv-price-row">
              <span style={{ color: '#157046' }}>{t('bookingWidget.promoDiscount')}</span>
              <span className="lv-num" style={{ color: '#157046' }}>−{displayPrice(promoDiscountApplied)}</span>
            </div>
          )}

          {/* MRP-123: Transparent included savings note (already netted into server baseAmount — never double-subtracted) */}
          {serverGstMatchesSelection && serverPriceBreakdown && (() => {
            const totalLosIncluded = includedLongStaySavingsAmount(serverPriceBreakdown);
            const repeatIncluded = Math.max(0, Math.round(serverPriceBreakdown.repeatGuestDiscountAmount || 0));
            if (totalLosIncluded <= 0 && repeatIncluded <= 0) return null;
            return (
              <div
                data-testid="bw-included-discounts-summary"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                  fontSize: 11.5,
                  color: '#157046',
                  marginTop: 2,
                }}
              >
                {totalLosIncluded > 0 && (
                  <span>{t('ratePlans.longStaySavingsNote', { amount: displayPrice(totalLosIncluded) })}</span>
                )}
                {repeatIncluded > 0 && (
                  <span>{t('ratePlans.repeatGuestSavingsNote', { amount: displayPrice(repeatIncluded) })}</span>
                )}
              </div>
            );
          })()}

          {/* MRP-123: Clear checkout notice when the selected discounted rate plan blocks promo code stacking */}
          {(selectedRatePlan?.allowPromoCodeStacking === false ||
            (serverGstMatchesSelection && serverPriceBreakdown?.allowPromoCodeStacking === false)) && (
            <div
              role="status"
              data-testid="bw-promo-stacking-ineligible"
              style={{
                marginTop: 6,
                padding: '6px 10px',
                borderRadius: 8,
                border: '1px solid #fde68a',
                background: '#fffbeb',
                color: '#92400e',
                fontSize: 11.5,
                lineHeight: 1.4,
              }}
            >
              {(serverGstMatchesSelection && serverPriceBreakdown?.promoCodeIneligibleReason) ||
                t('ratePlans.promoNotStackableReason')}
            </div>
          )}

          {addOnsTotal > 0 && (
            <div className="lv-price-row">
              <span>{t('bookingWidget.addOns')}</span>
              <span className="lv-num">{displayPrice(addOnsTotal)}</span>
            </div>
          )}

          <div className="lv-price-row lv-total">
            <span>{t('bookingWidget.total')}</span>
            <span className="lv-num">{displayPrice(isNaN(finalTotal) ? 0 : Math.max(1, finalTotal))}</span>
          </div>
          {(!isMarketplaceMode() || isNetDirectBaseQuote) && priceDetails.nights > 0 && !Number.isNaN(finalTotal) && finalTotal > 0 && (
            <div style={{ marginTop: 8 }}>
              {Number(listingId) > 0 && gstRangeStartIso && gstRangeEndIso ? (
                <DirectVsOtaComparisonCard
                  listingId={Number(listingId)}
                  checkIn={gstRangeStartIso}
                  checkOut={gstRangeEndIso}
                  guests={guests}
                  ratePlanId={selectedRatePlanId}
                  tenantSlug={verifiedTenantSlug}
                  allInTotalLabel={displayPrice(Math.max(1, finalTotal))}
                  pricingAnchorMode={serverPriceBreakdown?.pricingAnchorMode ?? null}
                  storefrontChannel={
                    serverPriceBreakdown?.storefrontChannel
                    ?? (isMarketplaceMode() ? 'AtlastaysMarketplace' : 'DirectSite')
                  }
                  directDiscountLabel={
                    !isNetDirectBaseQuote && directDiscountAmount > 0
                      ? `Host direct discount saves ${displayPrice(directDiscountAmount)} on this stay`
                      : null
                  }
                  paidOnAtlastays={paidOnAtlastays}
                  formatAmount={displayPrice}
                />
              ) : (
                <DirectBookingTrustCallout
                  allInTotalLabel={displayPrice(Math.max(1, finalTotal))}
                  pricingAnchorMode={serverPriceBreakdown?.pricingAnchorMode ?? null}
                  storefrontChannel={
                    serverPriceBreakdown?.storefrontChannel
                    ?? (isMarketplaceMode() ? 'AtlastaysMarketplace' : 'DirectSite')
                  }
                  directDiscountLabel={
                    !isNetDirectBaseQuote && directDiscountAmount > 0
                      ? `Host direct discount saves ${displayPrice(directDiscountAmount)} on this stay`
                      : null
                  }
                  paidOnAtlastays={paidOnAtlastays}
                />
              )}
            </div>
          )}
          {/* HSL-011: the all-in Total above divided by the beds, so a group sees what ONE bed costs them. */}
          {isDorm && guests >= 1 && !isNaN(finalTotal) && finalTotal > 0 && (
            <p className="text-xs" data-testid="dorm-per-bed-total" style={{ margin: '4px 0 0', color: 'var(--text-muted, #6b5a55)' }}>
              {guests > 1 ? `About ${displayPrice(Math.round(finalTotal / guests))} per bed, all in` : `${displayPrice(Math.round(finalTotal))} per bed, all in`}
            </p>
          )}
        </div>
        )}
        </div>
      {/* end lv-booking-form */}

      {/* TASK-2612: Add-ons moved to GuestDetailsPage */}

      {/* DESIGN-030: one conflict message — overlap wins over check-in-unavailable (no restating).
          TASK-4293: because the overlap copy wins, `data-testid` flips to guest-booking-date-error
          and the "your check-in day itself is unavailable" fact became undiscoverable without a
          click. `data-checkin-unavailable` is independent of which copy won, so that reason stays
          detectable from the DOM in BOTH arms of the ternary. */}
      {hasWaterfallUpgrade && <UpgradeWaterfallBanner offer={upgradeWaterfallOffer} />}
      {dateAlertState.show && (
        <p
          id={dateErrorId}
          role="alert"
          data-testid={dateAlertState.isCheckinUnavailableAlert ? "guest-booking-checkin-unavailable" : "guest-booking-date-error"}
          data-checkin-unavailable={dateAlertState.isCheckinUnavailableAlert ? 'true' : undefined}
          className="text-sm text-support-error"
          style={{ marginTop: 4 }}
        >
          {dateAlertState.message}
        </p>
      )}
      {statusMessage && <p className="text-xs text-text-secondary" style={{ marginTop: 4 }}>{statusMessage}</p>}

      {/* TASK-2612: Guest form fields moved to GuestDetailsPage */}

      {/* Reserve 422 PAYMENT_PROVIDER_NOT_CONFIGURED_*: this tenant cannot take an online payment - hand the
          guest to the host on WhatsApp. The form (dates, guests) stays mounted and selected above. */}
      {providerHandoff && (
        <div ref={messageHost ? scrollHandoffIntoView : undefined}>
          <ReserveWhatsAppHandoff
            href={handoffHref}
            onCtaClick={handleHandoffCtaClick}
            {...(messageHost
              ? {
                  ctaLabel: t('checkout.messageTheHost'),
                  callHref: messageHost.phoneDigits ? `tel:+${messageHost.phoneDigits.replace(/\D/g, '')}` : undefined,
                  callLabel: t('checkout.contactHostCallRequest'),
                }
              : {})}
          />
        </div>
      )}

      {formError && (
        <p className="text-sm text-support-error" role="alert" style={{ marginTop: 4 }}>
          {formError}
        </p>
      )}

      {reserveBlockedNotice && (
        <p className="text-sm text-support-error" role="alert" data-testid="bw-reserve-blocked-notice" style={{ marginTop: 4 }}>
          {reserveBlockedNotice}
        </p>
      )}

      {/* TASK-4830: availability fetch failed — keep retry; DESIGN-030: this is the sole alert when fetch fails.
          TASK-102485: also covers a failed parent listing lookup (no listingId) — same error +
          retry UI instead of an interactive all-available calendar. Retry reloads the page in
          that case because there is no availability GET to re-issue without a listing id. */}
      {(availabilityFailed || listingLookupFailed) && (
        <div
          className="text-sm text-support-error"
          role="alert"
          data-testid="guest-booking-availability-error"
          style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}
        >
          <span>{t('bookingWidget.couldNotCheckAvailability')}</span>
          <button
            type="button"
            onClick={listingLookupFailed ? () => window.location.reload() : handleAvailabilityRetry}
            data-testid="guest-booking-availability-retry"
            style={{ background: 'transparent', color: '#c2410c', border: '1px solid #c2410c', borderRadius: 8, padding: '4px 12px', fontSize: 13, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer' }}
          >
            {t('confirmation.retry')}
          </button>
        </div>
      )}

      {/* TASK-2612/2623 / PERF-164: Reserve button — init-hold mode, preloads GuestDetailsPage chunk on hover/touch */}
      <Button
        type="submit"
        fullWidth
        onMouseEnter={() => scheduleGuestRoutePreload('/book/p/u/details')}
        onPointerDown={() => preloadGuestRouteNow('/book/p/u/details')}
        onFocus={() => preloadGuestRouteNow('/book/p/u/details')}
        // TASK-4277 / TASK-4911: do NOT disable on blank dates — keep Reserve clickable so
        // handleReserve can surface the inline "Add a check-in/check-out date to continue."
        // validation (and focus the missing field) instead of the button silently swallowing
        // the click. Genuine blockers (service down, invalid range) still disable it.
        disabled={reserveDisabled}
        title={datesUnavailable ? t('r5.unit.datesNotAvailableSelect') : undefined}
        className={`bw-reserve lv-booking-cta${isSubmitting ? ' opacity-75' : ''}`}
        data-testid="guest-booking-submit"
        style={{ marginTop: 20, width: '100%', background: 'var(--cta-primary, #c04528)', color: 'var(--text-on-cta, #fff)', border: 0, borderRadius: 12, padding: '14px 24px', fontSize: 15, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer', transition: 'filter .2s, box-shadow .2s', boxShadow: '0 4px 12px rgba(196, 90, 63, 0.25)' }}
      >
        {isBookingDisabled || datesUnavailable
          ? t('bookingWidget.unavailable')
          : messageHost
            ? t(messageHostUnreachable ? 'checkout.notTakingOnlineBookings' : 'checkout.messageTheHost')
            : isSubmitting
              ? t('bookingWidget.reserving')
              : t('bookingWidget.reserve')}
      </Button>

      {!messageHost && multiRoomOptions?.enabled && multiRoomOptions.rooms.length > 0 && !datesUnavailable && !isParentOfCluster && (
        <div className="mt-2.5">
          {hasChildrenInParty ? (
            <p
              data-testid="multi-room-children-note"
              className="rounded-xl border border-border-default bg-bg-muted/60 px-3 py-2 text-xs text-text-secondary"
            >
              {t('bookingWidget.multiRoomChildrenNote')}
            </p>
          ) : (
            <button
              type="button"
              onClick={() => setMultiRoomOpen(true)}
              data-testid="multi-room-open-btn"
              className="w-full min-h-[44px] rounded-xl border border-border-default bg-bg-surface px-3 py-2 text-xs font-semibold text-text-primary hover:bg-bg-muted transition"
            >
              {selectedExtraRooms.length > 0
                ? `Need more space? ${1 + selectedExtraRooms.length} rooms selected`
                : 'Need more space? Add another room'}
            </button>
          )}
        </div>
      )}

      {!hasChildrenInParty &&
        ((multiRoomOptions?.enabled && multiRoomOptions.rooms.length > 0 && !datesUnavailable && !isParentOfCluster) ||
          (dormOverBeds && multiRoomOpen)) && (
        <MultiRoomDrawer
          open={multiRoomOpen}
          onClose={() => setMultiRoomOpen(false)}
          anchorListingName={listingName || 'Primary room'}
          anchorGuests={anchorShare}
          totalGroupGuests={dormOverBeds ? guests : undefined}
          anchorTotal={finalTotal}
          anchorLine={multiRoomLines[anchorListingIdNum]}
          roomLines={multiRoomLines}
          options={multiRoomOptions}
          loading={multiRoomLoading}
          selectedExtraRooms={selectedExtraRooms}
          onToggleRoom={(room) => {
            setSelectedExtraRooms((prev) =>
              prev.some((r) => r.listingId === room.listingId)
                ? prev.filter((r) => r.listingId !== room.listingId)
                : [...prev, room],
            );
          }}
          onBookTogether={() => void handleBookMultiRoomTogether(selectedExtraRooms)}
          submitting={multiRoomSubmitting}
          partyTooBig={!dormOverBeds && shareRooms(selectedExtraRooms) == null}
        />
      )}

      {/* CLU-004: Parent whole-villa blocked -> available child private rooms cross-sell alert */}
      {datesUnavailable && (
        <div className="mt-3">
          <ParentChildCrossSellBanner
            isParentCluster={isParentOfCluster}
            isUnavailable={Boolean(datesUnavailable)}
            isHostelWholeRoom={isHostelWholeRoomParent}
            parentName={listingName}
            availability={clusterAvailability}
            checkIn={crossSellCheckIn}
            checkOut={crossSellCheckOut}
            guests={guests}
            propertySlug={propertySlug}
            onSelectChildRoom={(room: ChildRoomPreview) => room.href && navigate(room.href)}
            multiRoomEnabled={multiRoomTenantAllow && !hasChildrenInParty}
            partyTooBig={
              shareRooms(selectedParentChildRooms.map((r) => ({ listingId: Number(r.id), name: r.name, maxGuests: r.maxGuests ?? 2, nightlyRate: 0, totalStayAmount: 0 }))) == null
            }
            selectedRoomIds={selectedParentChildRooms.map((r) => Number(r.id))}
            onToggleRoom={(room) => {
              setSelectedParentChildRooms((prev) =>
                prev.some((r) => Number(r.id) === Number(room.id))
                  ? prev.filter((r) => Number(r.id) !== Number(room.id))
                  : [...prev, room],
              );
            }}
            onBookSelectedTogether={() => {
              const mapped: MultiRoomOption[] = selectedParentChildRooms.map((r) => ({
                listingId: Number(r.id),
                name: r.name,
                maxGuests: r.maxGuests ?? 2,
                nightlyRate: r.price ?? 0,
                totalStayAmount: r.price ?? 0,
              }));
              void handleBookMultiRoomTogether(mapped);
            }}
          />
        </div>
      )}

      {/* CHN-012: the property is full for these dates -> sister-property cards (nothing renders unless the API returned some) */}
      {nightsGenuinelyTaken && sisterSpillover && (
        <div className="mt-3">
          <SisterPropertySpillover
            data={sisterSpillover}
            checkIn={crossSellCheckIn}
            checkOut={crossSellCheckOut}
            guests={guests}
            party={sisterPartyParams}
            tenantSlug={sisterTenantParam}
          />
        </div>
      )}

      {/* HSL-029: Mixed dorm sold both bed-by-bed and as one private room for a group */}
      {isDorm && wholeRoomListingId != null && wholeRoomListingId > 0 && (() => {
        const bedsTaken = dormBedsLeft != null && dormBedCount != null && dormBedsLeft < dormBedCount;
        const cap = dormBedCount ?? maxGuests;
        const wholeHref = `/homes/${propertySlug || 'atlas-homes'}/${wholeRoomListingId}${
          dateRange.startDate && dateRange.endDate
            ? `?checkIn=${encodeURIComponent(toCalendarISO(dateRange.startDate))}&checkOut=${encodeURIComponent(toCalendarISO(dateRange.endDate))}&guests=${encodeURIComponent(String(cap))}`
            : ''
        }`;
        const showStayCompare = guests >= 4 && priceDetails.nights > 0 && wholeRoomNightlyRate != null;
        return (
          <div
            className="mt-3 rounded-xl border border-border-subtle bg-bg-subtle p-3.5 text-left"
            data-testid="hsl029-whole-room-card"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
                  {wholeRoomName || `Private room for ${cap}`}
                </div>
                <div className="text-sm font-bold text-text-primary mt-0.5">
                  {t('bookingWidget.wholeDormJustYourGroup')}
                </div>
              </div>
              {wholeRoomNightlyRate != null && (
                <div className="text-right shrink-0">
                  <div className="text-sm font-bold text-text-primary">
                    {showStayCompare
                      ? displayPrice(wholeRoomNightlyRate * priceDetails.nights)
                      : displayPrice(wholeRoomNightlyRate)}
                  </div>
                  <div className="text-[11px] text-text-secondary">
                    {showStayCompare ? `for ${priceDetails.nights} nights` : 'per night'}
                  </div>
                </div>
              )}
            </div>
            {bedsTaken ? (
              <p className="mt-2 text-xs text-text-secondary" data-testid="hsl029-whole-room-unavailable">
                {t('bookingWidget.wholeRoomUnavailable')}
              </p>
            ) : (
              <button
                type="button"
                className="mt-2.5 w-full rounded-lg border border-border-subtle bg-white px-3 py-2 text-xs font-semibold text-text-primary hover:bg-bg-subtle transition-colors"
                style={{ minHeight: 44 }}
                data-testid="hsl029-whole-room-cta"
                onClick={() => navigate(wholeHref)}
              >
                {t('bookingWidget.bookWholeRoom')}
              </button>
            )}
          </div>
        );
      })()}

      {/* DESIGN-030: hide purchase-confidence chrome when the selected dates cannot be booked. */}
      {!datesUnavailable && (
      <p className="bw-charge-note" data-testid="bw-charge-note" style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-muted, #6b5a55)', marginTop: 8 }}>
        {/* GUEST-065: a host with no online payment charges nothing here at all; "not charged yet" implies a later online charge. */}
        {showOnlinePaymentProcessing ? t('bookingWidget.wontBeChargedYet') : t('bookingWidget.nothingChargedOnline')}
      </p>
      )}

      {/* TOP10-2026-10-27-01-E: social proof and the calendar legend follow the money and the
          action: total, photo, dates/guests, lines, Reserve, then reassurance. */}
      {listingId != null && Number(listingId) > 0 && (
        <FomoBar listingId={Number(listingId)} />
      )}
      <div className="lv-booking-legend">
        {/* Legend for calendar cell colours — same swatches as the calendar popover's legend. */}
        <ul className="bw-legend" aria-label={t('r5.unit.calendarLegend')} data-testid="bw-availability-legend">
          <li className="bw-legend-item">
            <span className="bw-legend-label">
              <span className="bc-sw bc-sw-available" aria-hidden="true" />
              {t('bookingWidget.available')}
            </span>
            <span className="bw-legend-desc">{t('bookingWidget.openForBooking')}</span>
          </li>
          {/* Founder ruling 2026-10-21: no "Turnover" in front of guests — a turnover night is simply a night
              they can book, so it is drawn and described as available. */}
          <li className="bw-legend-item">
            <span className="bw-legend-label">
              <span className="bc-sw bc-sw-unavail" aria-hidden="true" />
              {t('bookingWidget.notAvailable')}
            </span>
            <span className="bw-legend-desc">{t('bookingWidget.alreadyBookedOrClosed')}</span>
          </li>
        </ul>
      </div>

      {/* TASK-2623/TASK-4334: Trust strip — free cancellation, actual computed deadline
          when a check-in date is selected; generic fallback copy otherwise. TASK-7012: rendered only
          when there is a truthful claim to make — never as a bare check icon with blank text.
          DESIGN-030: never advertise a refund promise for unavailable dates. */}
      {!datesUnavailable && cancellationTrustText ? (
        <div className="lv-booking-cancel bw-trust" data-testid="bw-trust-strip">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 6L9 17l-5-5"/>
          </svg>
          <span data-testid="bw-trust-strip-text">{cancellationTrustText}</span>
        </div>
      ) : null}

      {/* TASK-4405: universal "book with confidence" post-booking grace-window disclosure — only
          shown when the server has resolved a non-null graceHours for this listing (flag-off parity).
          TASK-7012: and only when the selected dates do not VOID that window — the server will not
          honour a voided grace window, so advertising it would over-promise the refund. */}
      {!datesUnavailable && disclosableGraceHours ? (
        <div className="lv-booking-cancel bw-trust" data-testid="bw-grace-window-strip">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 6L9 17l-5-5"/>
          </svg>
          <span data-testid="bw-grace-window-strip-text">
            {`Free cancellation for ${disclosableGraceHours} hours after you book`}
          </span>
        </div>
      ) : null}

      {/* GUEST-023: Branded Book Direct Perks (hidden when guest pays on atlastays.com, GUEST-211) */}
      {!paidOnAtlastays && <BookDirectPerks className="mt-3.5" />}

      {/* TASK-7428 / TASK-10300106: Visa/RuPay/Razorpay pay rail ONLY when Razorpay is active;
          UPI_QR-only hosts show an honest UPI-only trust line with zero Razorpay/card claims. */}
      {showRazorpayPaymentRail && (
      <div className="lv-pay-rail" data-testid="bw-payment-trust-logos">
        <span className="lv-pay-label">{t('bookingWidget.payWith')}</span>
        <img src="/icons/upi.svg" alt="UPI" className="lv-pay-icon lv-pay-icon-upi" loading="lazy" decoding="async" width={32} height={20} />
        <img src="/icons/visa.svg" alt="Visa" className="lv-pay-icon" loading="lazy" decoding="async" width={32} height={20} />
        <img src="/icons/rupay.svg" alt="RuPay" className="lv-pay-icon" loading="lazy" decoding="async" width={32} height={20} />
        <span className="lv-pay-secure">{t('bookingWidget.securedByRazorpay')}</span>
      </div>
      )}
      {showDirectUpiQrRail && (
      <div className="lv-pay-rail" data-testid="bw-payment-trust-upi-only">
        <img src="/icons/upi.svg" alt="UPI" className="lv-pay-icon lv-pay-icon-upi" loading="lazy" decoding="async" width={32} height={20} />
        <span className="lv-pay-secure">{t('bookingWidget.directUpiZeroFee')}</span>
      </div>
      )}
    </form>
    </>
  );
};

export default UnitBookingWidget;
