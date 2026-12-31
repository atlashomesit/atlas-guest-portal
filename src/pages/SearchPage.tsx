import { useTenantProcessingFee } from "../hooks/useTenantProcessingFee";
import { Fragment, lazy, Suspense, useMemo, useState, useEffect, useCallback, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useIsPhone } from "../hooks/useIsPhone";
import { Link, useSearchParams } from "react-router-dom";
import { AlertTriangle, Briefcase, CalendarDays, CalendarRange, ChevronDown, Wifi } from "lucide-react";

import { propertyData } from "../data";
import { fetchPublicListings, resolveStaticMaxGuests, type PublicListing } from "../api/listingClient";
import { WaitlistSignupForm } from "../components/availability/WaitlistSignupForm";
import { getCurrentLanguage } from "../i18n/i18n";
import { useTranslation } from "../i18n";
import { getListingDisplayName } from "../lib/listingDisplayName";
import { useDailyPricingSummary } from "../hooks/useDailyPricingSummary";
import { allInTotalLabel, directSavingsLabel, type DirectPriceDisplay } from "../utils/directBookingPrice";
import { isGroupHome, isSmallParty, sizedForPartyFirst } from "../utils/smallParty";
import { useMarketplaceCardPrices, type MarketplaceCardPriceItem } from "../hooks/useMarketplaceCardPrices";
import { hasOnlinePaymentRail, hasRazorpayRail } from "../tenant/paymentRail";
import { parseDate } from "../utils/formatting";
import { toCalendarISO, getIstCalendarDate } from "../utils/date";
import { useCurrency } from "../contexts/CurrencyContext";
import { buildHomeUnitPath, getPropertySlug } from "../utils/navigation";
import { installSpeculationRules, prefetchListingDetails } from "../perf/speculationRules";
import { getTenantContext } from "../tenant/tenantContext";
import { getTenantBrandName } from "../tenant/displayBrand";
import { getTenantOverrides, getTenantPublicListingIdAllowlist, getUnitNoun, shouldHideAtlasBranding, getTenantListingAddress } from "../tenant/tenantOverrides";
import { resolveEffectiveListingAddress } from "../utils/listingAddress";
import { LoadingState } from "../components/LoadingState";
import ErrorBanner from "../components/ErrorBanner"; // TASK-7195
import SEO from "../components/SEO"; // TASK-4290
import GuestGroupAndQuoteForms from "../components/inquiries/GuestGroupAndQuoteForms";
import CookieConsentBanner from "../components/CookieConsentBanner";
import { PriceDropAlertControl } from "../components/PriceDropAlertModal";

const IST_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });
import { SupportTriggerSlot } from "../components/support-drawer/SupportTriggerSlot";
import OptimizedImage from "../components/ui/OptimizedImage";
import { isPaidOnAtlastays } from "../tenant/paymentCollector";
import OwnerShareBadge from "../components/OwnerShareBadge"; // TASK-1705
import { isMessageHostOnly } from "@/tenant/messageHost";
import DirectDiscountBanner from "../components/DirectDiscountBanner"; // TASK-1708
import LongStayCalculator from "../components/LongStayCalculator"; // TASK-1739
import { filterGuestImageUrls, sanitizeGuestImageUrl } from "../utils/guestImageUrl";
import { compareAtlasHomesBuildingOrder } from "../utils/atlasHomesBuildingOrder";
import { buildApiUrl, getApiHeaders } from "../api/client";
import { useCuratedCollection } from "../utils/curatedCollection"; // BNB-104
import { isMarketplaceMode } from "../tenant/tenantResolver";
import GuestReadyHostBadge, { type HostReadinessBadgeDto } from "@/components/property/GuestReadyHostBadge";
import AirbnbSearchBar from "../components/marketplace/airbnbSearch/AirbnbSearchBar";
import { enrichMarketplaceCoverItems } from "../utils/marketplaceListingCover";
import {
  fetchAvailabilitySummary,
  type ListingAvailabilitySummary,
} from "../api/availabilitySummaryClient";
import {
  FlexibleDateChips,
  formatShortDateWindow,
  type DateFlexibilityMode,
  type FlexibleAvailabilityMatch,
} from "../components/date/FlexibleDateChips";
import RecentlyViewedStrip from "../components/RecentlyViewedStrip";
import { SearchByImageModal, type ImageSearchMatch } from "../components/search/SearchByImageModal";
import {
  CompareListingsDrawer,
  MAX_COMPARE_LISTINGS,
  type CompareListingItem,
} from "../components/search/CompareListingsDrawer";
import { fallbackCoordsForListing, hasMapCoords } from "../utils/mapCoords";
import { amenityCodeMatchesCategory, resolveAmenityLabel } from "../utils/amenityCodes";
import {
  ACCESSIBILITY_CHIP_KEYS,
  ACCESSIBILITY_CHIP_LABELS,
  DORM_BUNK_LABELS,
  getAccessibilityDeclarations,
} from "../utils/amenityCodes";
import { estimateStayNights, formatEstTotalInclGst } from "../utils/guestPriceEstimate";
import { isHostelDormType } from "../utils/dormListing";
import { CONTACT, formatDisplayNumber, getTelLink, getWhatsAppLink, hasHostContact } from "../config/contact";
import { getPropertyDesignImage } from "../config/branding";
import { dedupeLocationCity, MOBILE_393_CLASSNAMES } from "../utils/mobileLayoutPolish";
import "./search-page.css";

const SearchResultsMap = lazy(() => import("../components/search/SearchResultsMap"));

const ITEMS_PER_PAGE = 12;
const MAP_MARKER_CAP = 100;
import { MAX_GUESTS as MAX_GUESTS_FILTER } from "../components/marketplace/airbnbSearch/AirbnbSearchBar";

/**
 * The marketplace search bar sends adults/children and a derived `guests`; the filter reads
 * adults+children first. Any edit to the guest count must drop the breakdown too, or the
 * old total keeps winning and the box, the chip and "Clear filters" silently do nothing.
 */
function deleteGuestBreakdown(params: URLSearchParams) {
  params.delete("adults");
  params.delete("children");
}

import { appendQuerySuffix } from "../utils/navigation";
import { mayShowStruckPrice, promoBadgeLabel } from "../tenant/struckPrice";
// eslint-disable-next-line react-refresh/only-export-components -- re-export for backwards compatibility
export { appendQuerySuffix };

type NormalizedListing = {
  id: string;
  numericId: number;
  title: string;
  location: string;
  pricePerNight: number;
  maxGuests: number;
  /** GCP-138: canonical maximum guests from API (`effectiveMaxGuests` / `roomCapacity`). */
  effectiveMaxGuests?: number | null;
  /** GCP-138: canonical quantity-aware dorm flag from API. */
  isDorm?: boolean;
  /** Total sellable rooms/beds (`Listing.Quantity`). */
  quantity?: number | null;
  /** NEW-GCP-114: optional per-room adult & child ceilings (maxChildren === 0 = adults-only). */
  maxAdults?: number | null;
  maxChildren?: number | null;
  /** R11-P26 Row 8: whether infants count toward the room's maxGuests capacity ceiling. */
  infantsCountTowardGuestLimit?: boolean;
  propertyId?: number | string | null;
  imageUrl: string;
  amenities: { amenities_icon?: string }[];
  canonicalPath: string;
  property?: unknown;
  rating?: number;
  /** TASK-1025/TASK-1866: Minimum stay in nights (null = no minimum / 1 night). */
  minStay?: number | null;
  /** TASK-1695: LOS auto-discount tier 1 minimum nights (null = not configured). */
  losDiscountMinNights?: number | null;
  /** TASK-1695: LOS auto-discount tier 1 percent. */
  losDiscountPercent?: number | null;
  /** TASK-1695: LOS auto-discount tier 2 minimum nights. */
  losDiscount2MinNights?: number | null;
  /** TASK-1695: LOS auto-discount tier 2 percent. */
  losDiscount2Percent?: number | null;
  /** TASK-1649: last-minute discount rule percent from API (optional). */
  lastMinuteDiscountPercent?: number | null;
  /** TASK-1725: True when Atlas team has verified photos for this listing. */
  hasVerifiedPhotos?: boolean;
  /** TASK-1727: True when the tenant has a valid GSTIN on file. */
  isGstRegistered?: boolean;
  /** TASK-1457: Map pin coordinates (API or static fallback). */
  latitude?: number | null;
  longitude?: number | null;
  /** TASK-2076: number of verified reviews — shown as (N) next to ★ rating. */
  reviewCount?: number | null;
  /** TASK-577/TASK-1738: WiFi speed in Mbps — drives the remote-work / digital-nomad filters and badge. */
  wifiSpeedMbps?: number | null;
  /** TASK-577/TASK-1738: true when the listing has a dedicated co-working desk. */
  hasCoworkingDesk?: boolean;
  /** TASK-10086: canonical v1 accessibility features explicitly declared (never inferred). */
  accessibilityFeatures: string[];
  /** TASK-10086: true when no v1 accessibility feature is declared — "Not specified — ask host". */
  accessibilityUnknown: boolean;
  /** TASK-10299183: online payment / checkout gateway available for listing. */
  onlinePaymentsAvailable?: boolean;
  isBoosted?: boolean;
  /** TASK-1040101: whether online payment fee is charged on this listing (preserved from MarketplaceListingDto). */
  chargesOnlinePaymentFee?: boolean;
  messageHostOnly?: boolean;
  paymentCollectedBy?: string;
  /** TASK-10299183: whether small-party pricing is configured. */
  hasSmallPartyPricing?: boolean;
  /** TASK-10299109: dorm and hostel accommodation and gender fields */
  accommodationType?: string | null;
  dormGenderPolicy?: 'FemaleOnly' | 'MaleOnly' | 'Mixed' | null;
  propertyType?: string | null;
  /** HENG-012-FIX: server-backed white-label-safe Guest-Ready Host badge. */
  isGuestReadyHost?: boolean;
  engagementBadge?: HostReadinessBadgeDto | null;
};

function buildStaticListings(allowedIds?: Set<number>): NormalizedListing[] {
  let filtered = propertyData;
  if (allowedIds && allowedIds.size > 0) {
    filtered = propertyData.filter(p => allowedIds.has(Number(p.id)));
  }

  return [...filtered]
    .sort((a, b) => compareAtlasHomesBuildingOrder(a.id, b.id))
    .map((property) => {
      const listingId = property.listingId ?? property.id;
      const id = typeof listingId === "number" ? listingId : Number(listingId);
      if (!Number.isFinite(id) || id <= 0) return null;
      const propertySlug = getPropertySlug(property);
      const canonicalPath = buildHomeUnitPath(propertySlug, id);
      // TASK-102490: city-aware fallback — null when the city is unrecognised, so a
      // non-Hyderabad static listing never renders a fake Hyderabad pin.
      const pin = fallbackCoordsForListing(id, property.property_location ?? null);
      // TASK-10086: derive step-free declarations from static amenity icons (exact codes only).
      const staticAccessibility = getAccessibilityDeclarations(
        (property.property_amenities ?? []).map((a) => a?.amenities_icon ?? ""),
      );

      return {
        id: `${propertySlug}-${id}`,
        numericId: id,
        title: getListingDisplayName(id, property.property_name),
        location: dedupeLocationCity(property.property_location ?? ""),
        pricePerNight: property.property_price ?? 0,
        maxGuests:
          resolveStaticMaxGuests(property as Record<string, unknown>) ??
          (typeof property.maxCapacity === "number" && property.maxCapacity > 0 ? property.maxCapacity : 0),
        effectiveMaxGuests:
          resolveStaticMaxGuests(property as Record<string, unknown>) ??
          (typeof property.maxCapacity === "number" && property.maxCapacity > 0 ? property.maxCapacity : null),
        quantity:
          typeof (property as Record<string, unknown>).quantity === "number"
            ? ((property as Record<string, unknown>).quantity as number)
            : null,
        isDorm: isHostelDormType(
          (property as Record<string, unknown>).accommodationType,
          (property as Record<string, unknown>).quantity,
          typeof (property as Record<string, unknown>).isDorm === "boolean"
            ? ((property as Record<string, unknown>).isDorm as boolean)
            : null,
        ),
        imageUrl:
          sanitizeGuestImageUrl(property.property_img?.[0]) ?? getPropertyDesignImage(id),
        amenities: property.property_amenities?.slice(0, 3) ?? [],
        canonicalPath,
        property,
        rating: property.property_rating ?? undefined,
        reviewCount: (property as unknown as { property_reviews?: number }).property_reviews ?? null,
        latitude: pin?.lat ?? null,
        longitude: pin?.lng ?? null,
        accessibilityFeatures: staticAccessibility,
        accessibilityUnknown: staticAccessibility.length === 0,
        onlinePaymentsAvailable: undefined,
        hasSmallPartyPricing: false,
        accommodationType: (property as Record<string, unknown>).accommodationType as string ?? null,
        dormGenderPolicy: (property as Record<string, unknown>).dormGenderPolicy as any ?? null,
        propertyType: ((property as Record<string, unknown>).property_type as string) ?? ((property as Record<string, unknown>).propertyType as string) ?? null,
      };
    })
    .filter((l): l is NonNullable<typeof l> => l !== null);
}

function apiToNormalized(listings: PublicListing[]): NormalizedListing[] {
  return [...listings]
    .sort((a, b) => {
      const fa = a.floor ?? 0;
      const fb = b.floor ?? 0;
      if (fb !== fa) return fb - fa;
      return (a.name || "").localeCompare(b.name || "", undefined, { numeric: true });
    })
    .map((l) => {
      const propertySlug = getPropertySlug({ name: l.propertyName || l.name });
      const canonicalPath = buildHomeUnitPath(propertySlug, l.id);
      // TASK-10086: prefer the server's explicit AccessibilityFeatures field when present,
      // else derive from amenityCodes — exact canonical codes only, never inferred.
      const rawServerFeatures = (l as unknown as { accessibilityFeatures?: unknown }).accessibilityFeatures;
      const apiAccessibility = getAccessibilityDeclarations(
        Array.isArray(rawServerFeatures)
          ? rawServerFeatures.filter((x): x is string => typeof x === "string")
          : (l.amenityCodes ?? []),
      );

      const overrides = getTenantOverrides(getTenantContext()?.slug);
      const unitAddress = resolveEffectiveListingAddress(l, getTenantListingAddress(overrides, l.id)) ?? "";

      const canonicalIsDorm = isHostelDormType(l.accommodationType, l.quantity, l.isDorm);
      const baseMaxGuests = l.effectiveMaxGuests ?? l.roomCapacity ?? l.maxGuests;
      const canonicalMaxGuests =
        canonicalIsDorm && typeof l.quantity === "number" && l.quantity > 1
          ? Math.max(baseMaxGuests ?? 0, l.quantity)
          : baseMaxGuests;

      return {
        id: `api-${l.id}`,
        numericId: l.id,
        title: getListingDisplayName(l.id, l.name || l.propertyName, l.displayName),
        location: dedupeLocationCity(unitAddress) || (l.city ?? ""),
        pricePerNight: l.baseNightlyRate ?? 0,
        maxGuests: canonicalMaxGuests,
        effectiveMaxGuests: canonicalMaxGuests,
        isDorm: canonicalIsDorm,
        quantity: l.quantity ?? null,
        maxAdults: l.maxAdults ?? null,
        maxChildren: l.maxChildren ?? null,
        infantsCountTowardGuestLimit: l.infantsCountTowardGuestLimit === true,
        propertyId: l.propertyId ?? null,
        imageUrl:
          filterGuestImageUrls(l.photoUrls ?? [])[0] ??
          sanitizeGuestImageUrl(l.coverPhotoUrl) ??
          getPropertyDesignImage(l.id),
        // TASK-2552: use l.amenityCodes directly (now a proper field on PublicListing)
        amenities: (l.amenityCodes ?? []).map((code) => ({ amenities_icon: code })),
        canonicalPath,
        rating: l.propertyRating ?? undefined,
        reviewCount: l.reviewCount ?? null,
        // TASK-1866: map minStay so long-stay filter works on API listings
        minStay: l.minStay ?? null,
        losDiscountMinNights: l.losDiscountMinNights ?? null,
        losDiscountPercent: l.losDiscountPercent ?? null,
        losDiscount2MinNights: l.losDiscount2MinNights ?? null,
        losDiscount2Percent: l.losDiscount2Percent ?? null,
        lastMinuteDiscountPercent:
          (l as unknown as { lastMinuteDiscountPercent?: number | null }).lastMinuteDiscountPercent ?? null,
        hasVerifiedPhotos: l.photosVerifiedAt != null,
        isGstRegistered: l.isGstRegistered ?? false,
        latitude: l.latitude ?? null,
        longitude: l.longitude ?? null,
        // TASK-2552: wire nomad fields so WiFi/co-working badges and filters work on API listings
        wifiSpeedMbps: l.wifiSpeedMbps ?? null,
        hasCoworkingDesk: l.hasCoworkingDesk ?? false,
        accessibilityFeatures: apiAccessibility,
        accessibilityUnknown: apiAccessibility.length === 0,
        onlinePaymentsAvailable: l.onlinePaymentsAvailable,
        hasSmallPartyPricing: Boolean(l.hasSmallPartyPricing),
        accommodationType: l.accommodationType ?? null,
        dormGenderPolicy: l.dormGenderPolicy ?? null,
        propertyType: (l as Record<string, unknown>).propertyType as string ?? null,
        isGuestReadyHost: l.isGuestReadyHost === true,
        engagementBadge: l.engagementBadge ?? null,
      };
    })
    .filter((l) => l.numericId > 0);
}

type MarketplaceApiItem = {
  id: number;
  tenantSlug: string;
  title: string;
  displayName?: string | null;
  publicTitle?: string | null;
  nameFormatted?: string | null;
  name?: string | null;
  city?: string;
  pricePerNight: number;
  maxGuests: number;
  effectiveMaxGuests?: number | null;
  roomCapacity?: number | null;
  isDorm?: boolean;
  quantity?: number | null;
  maxAdults?: number | null;
  maxChildren?: number | null;
  infantsCountTowardGuestLimit?: boolean;
  coverImageUrl?: string;
  rating?: number | null;
  reviewCount?: number | null;
  chargesOnlinePaymentFee?: boolean;
  messageHostOnly?: boolean;
  isGuestReadyHost?: boolean;
  engagementBadge?: HostReadinessBadgeDto | null;
};

function marketplaceToNormalized(items: MarketplaceApiItem[]): NormalizedListing[] {
  return items.map((item) => {
    const explicitName = item.displayName?.trim() || item.publicTitle?.trim() || item.nameFormatted?.trim();
    const candidate = explicitName || item.title?.trim() || item.name?.trim() || item.title;
    const displayTitle =
      getListingDisplayName(
        item.id,
        candidate,
        explicitName || item.displayName,
      ) || item.title;
    const propertySlug = getPropertySlug({ property_name: displayTitle });
    const canonicalPath = `${buildHomeUnitPath(propertySlug, item.id)}?tenant=${encodeURIComponent(item.tenantSlug)}`;
    const itemAccommodationType = (item as Record<string, unknown>).accommodationType as string ?? null;
    const itemQuantity = item.quantity ?? (typeof (item as Record<string, unknown>).quantity === "number" ? ((item as Record<string, unknown>).quantity as number) : null);
    const canonicalIsDorm = isHostelDormType(itemAccommodationType, itemQuantity, item.isDorm);
    const baseMaxGuests = item.effectiveMaxGuests ?? item.roomCapacity ?? item.maxGuests;
    const canonicalMaxGuests =
      canonicalIsDorm && typeof itemQuantity === "number" && itemQuantity > 1
        ? Math.max(baseMaxGuests ?? 0, itemQuantity)
        : baseMaxGuests;
    return {
    id: `mp-${item.id}`,
    numericId: item.id,
    title: displayTitle,
    location: item.city ?? "",
    pricePerNight: item.pricePerNight,
    maxGuests: canonicalMaxGuests,
    effectiveMaxGuests: canonicalMaxGuests,
    isDorm: canonicalIsDorm,
    quantity: itemQuantity,
    maxAdults: item.maxAdults ?? null,
    maxChildren: item.maxChildren ?? null,
    infantsCountTowardGuestLimit: item.infantsCountTowardGuestLimit === true,
    imageUrl: sanitizeGuestImageUrl(item.coverImageUrl) ?? getPropertyDesignImage(item.id),
    amenities: [],
    canonicalPath,
    rating: item.rating ?? undefined,
    reviewCount: item.reviewCount ?? null,
    latitude: null,
    longitude: null,
    // TASK-10086: marketplace feed carries no accessibility declarations — unknown, never accessible.
    accessibilityFeatures: [],
    accessibilityUnknown: true,
    isBoosted: (item as { isBoosted?: unknown }).isBoosted === true,
    onlinePaymentsAvailable: (item as unknown as { onlinePaymentsAvailable?: boolean }).onlinePaymentsAvailable,
    chargesOnlinePaymentFee:
      typeof item.chargesOnlinePaymentFee === "boolean" ? item.chargesOnlinePaymentFee : undefined,
    messageHostOnly: (item as { messageHostOnly?: unknown }).messageHostOnly === true ? true : undefined,
    paymentCollectedBy: (item as { paymentCollectedBy?: string }).paymentCollectedBy,
    hasSmallPartyPricing: false,
    accommodationType: (item as Record<string, unknown>).accommodationType as string ?? null,
    dormGenderPolicy: (item as Record<string, unknown>).dormGenderPolicy as any ?? null,
    propertyType: (item as Record<string, unknown>).propertyType as string ?? null,
    isGuestReadyHost: item.isGuestReadyHost === true,
    engagementBadge: item.engagementBadge ?? null,
  };
  });
}

/** TASK-1460: compact label + colors for listing card availability chip. */
function availabilityChip(
  sum: ListingAvailabilitySummary | undefined,
  t: (key: string, params?: Record<string, string | number>) => string,
): { label: string; className: string } | null {
  if (!sum) return null;
  if (sum.isAvailableTonight) {
    return {
      label: t("r5.search.availableNow"),
      className: "bg-emerald-100 text-emerald-800",
    };
  }
  if (sum.nextAvailableDate) {
    const d = new Date(`${sum.nextAvailableDate}T12:00:00`);
    const label = Number.isNaN(d.getTime())
      ? t("r5.search.checkDates")
      : t("r5.search.fromDate", { date: d.toLocaleDateString("en-IN", { month: "short", day: "numeric" }) });
    return { label, className: "bg-sky-100 text-sky-900" };
  }
  if (sum.percentBookedNext30Days >= 75) {
    return { label: t("r5.search.limitedAvailability"), className: "bg-amber-100 text-amber-900" };
  }
  return null;
}

/** TASK-1039950: Helper to match property category ('homes', 'rooms', 'villas') */
function matchesCategory(unit: NormalizedListing, cat: string): boolean {
  if (!cat || cat === "all") return true;
  const raw = `${unit.propertyType || ""} ${unit.accommodationType || ""} ${unit.title || ""}`.toLowerCase();
  if (cat === "villas") {
    return raw.includes("villa");
  }
  if (cat === "rooms") {
    return (
      raw.includes("room") ||
      raw.includes("hotel") ||
      raw.includes("b&b") ||
      raw.includes("bnb") ||
      raw.includes("hostel") ||
      raw.includes("dorm")
    );
  }
  if (cat === "homes") {
    return (
      raw.includes("home") ||
      raw.includes("apartment") ||
      raw.includes("cottage") ||
      raw.includes("homestay") ||
      raw.includes("villa") ||
      raw.includes("studio")
    );
  }
  return true;
}

const SearchPage = ({ onEmptyStateChange }: { onEmptyStateChange?: (empty: boolean) => void }) => {
  const { t } = useTranslation();
  const { format: formatDisplayCurrency, formatINR, isConverted } = useCurrency();
  const processingFeePercent = useTenantProcessingFee();
  const [searchParams, setSearchParams] = useSearchParams();
  const isMarketplaceSearch =
    isMarketplaceMode() || searchParams.get("brand")?.trim().toLowerCase() === "atlastays";
  const [visibleCount, setVisibleCount] = useState(ITEMS_PER_PAGE);
  const [isLoading, setIsLoading] = useState(true);
  const [apiListings, setApiListings] = useState<NormalizedListing[] | null>(null);
  // TASK-1867: track real API errors separately; null apiListings on 0-listing response is not an error
  const [apiError, setApiError] = useState(false);
  const [paidPlacementOn, setPaidPlacementOn] = useState(false);
  const [loadingTimeoutReached, setLoadingTimeoutReached] = useState(false);
  const [imageSearchOpen, setImageSearchOpen] = useState(false);
  // Phones: the Filters card sits inside "More filters" and the found-count line above List/Map.
  const isPhone = useIsPhone();
  const [rankingOpen, setRankingOpen] = useState(false);
  const [bannerSlot, setBannerSlot] = useState<HTMLDivElement | null>(null);
  const [filtersSlot, setFiltersSlot] = useState<HTMLDivElement | null>(null);
  const [countSlot, setCountSlot] = useState<HTMLDivElement | null>(null);
  const onPhone = (slot: HTMLDivElement | null, node: ReactNode) => (isPhone && slot ? createPortal(node, slot) : node);
  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  const toggleCompareId = useCallback((id: number) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_COMPARE_LISTINGS) return prev;
      return [...prev, id];
    });
  }, []);
  const [imageSearchListings, setImageSearchListings] = useState<NormalizedListing[] | null>(null);
  const searchByImageEnabled = getTenantContext()?.searchByImageEnabled === true;
  const imageSearchMode = searchParams.get("image") === "true" || imageSearchListings !== null;
  // TASK-7195: bumping this re-runs the load effect below — same "Try again" pattern as
  // MyBookingsPage. Needed because `apiError` used to be tracked but never gated the empty-state
  // copy (see showEmptyState/showErrorState): a marketplace or onlyApiListings tenant whose
  // primary listings fetch failed on first load was told "No <homes> match your filters" with no
  // way to retry, indistinguishable from a real zero-result search.
  const [retryCount, setRetryCount] = useState(0);

  const checkInParam = searchParams.get("checkIn") ?? searchParams.get("checkin");
  const checkOutParam = searchParams.get("checkOut") ?? searchParams.get("checkout");
  const rawFlex = searchParams.get("flex");
  const flexMode: DateFlexibilityMode =
    rawFlex === "plus_minus_1" || rawFlex === "plus_minus_3" || rawFlex === "any_weekend"
      ? rawFlex
      : "exact";
  const [flexMatchesByListingId, setFlexMatchesByListingId] = useState<
    Record<number, FlexibleAvailabilityMatch>
  >({});
  const handleFlexChange = useCallback(
    (nextMode: DateFlexibilityMode) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (nextMode === "exact") {
            next.delete("flex");
          } else {
            next.set("flex", nextMode);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );
  const guestsParam = searchParams.get("guests");
  const adultsParam = searchParams.get("adults");
  const childrenParam = searchParams.get("children");
  const infantsParam = searchParams.get("infants");
  const childAgesParam = searchParams.get("childAges");
  const destinationParam = searchParams.get("destination") ?? searchParams.get("city") ?? searchParams.get("location");
  const availableNowParam = searchParams.get("availableNow");

  const loadFromMarketplace = useCallback(async (signal: AbortSignal) => {
    setApiError(false);
    try {
      const p = new URLSearchParams();
      if (destinationParam?.trim()) p.set("city", destinationParam.trim());
      if (checkInParam && checkOutParam) {
        p.set("checkIn", checkInParam);
        p.set("checkOut", checkOutParam);
      } else if (availableNowParam === "true") {
        const todayStr = IST_DATE_FORMATTER.format(new Date());
        const tomorrowDate = new Date(Date.now() + 86400000);
        const tomorrowStr = IST_DATE_FORMATTER.format(tomorrowDate);
        p.set("checkIn", todayStr);
        p.set("checkOut", tomorrowStr);
      } else {
        if (checkInParam) p.set("checkIn", checkInParam);
        if (checkOutParam) p.set("checkOut", checkOutParam);
      }
      const guestTotal =
        Math.max((Number(adultsParam) || 0) + (Number(childrenParam) || 0), Number(guestsParam) || 0);
      if (guestTotal > 0) p.set("guests", String(guestTotal));
      const adultsCountParam = Math.floor(Number(adultsParam) || 0);
      const childrenCountParam = Math.floor(Number(childrenParam) || 0);
      const infantsCountParam = Math.floor(Number(infantsParam) || 0);
      if (adultsCountParam > 0) p.set("adults", String(adultsCountParam));
      if (childrenCountParam > 0) p.set("children", String(childrenCountParam));
      if (infantsCountParam > 0) p.set("infants", String(infantsCountParam));
      p.set("page", "1");
      p.set("pageSize", "100");
      const res = await fetch(buildApiUrl(`/marketplace/listings?${p.toString()}`), {
        signal,
        headers: { Accept: "application/json" },
      });
      if (!res.ok) throw new Error("marketplace listings failed");
      const data = (await res.json()) as { items?: MarketplaceApiItem[]; paidPlacementOn?: boolean };
      setPaidPlacementOn(data.paidPlacementOn === true);
      const enriched = await enrichMarketplaceCoverItems(data.items ?? []);
      setApiListings(marketplaceToNormalized(enriched));
    } catch {
      if (!signal.aborted) {
        setApiError(true);
        setApiListings([]);
      }
    }
  }, [adultsParam, availableNowParam, checkInParam, checkOutParam, childrenParam, destinationParam, guestsParam, infantsParam]);

  const loadFromApi = useCallback(async (signal: AbortSignal) => {
    setApiError(false);
    const tenantOverrides = getTenantOverrides(getTenantContext()?.slug);
    const strictApiOnly = tenantOverrides.onlyApiListings === true;
    try {
      // TASK-8296: search must not serve a 60s-stale slice after a host publishes.
      // Force a network fetch so a freshly published listing appears within 5s;
      // the shared cache is still updated so non-search surfaces keep the TTL.
      const data = await fetchPublicListings(signal, { bypassCache: true, locale: getCurrentLanguage() });
      let normalized = apiToNormalized(data);
      const allow = getTenantPublicListingIdAllowlist(tenantOverrides);
      if (allow.size > 0) {
        normalized = normalized.filter((u) => allow.has(u.numericId));
      }
      // TASK-1867: always set apiListings (even empty array) so 0-listing response doesn't look like an error
      setApiListings(normalized);
    } catch {
      setApiError(true);
      if (strictApiOnly) {
        setApiListings([]);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setLoadingTimeoutReached(false);

    const loader = isMarketplaceSearch ? loadFromMarketplace : loadFromApi;
    loader(controller.signal).finally(() => setIsLoading(false));

    // Show cached/fallback results after 2s if API still loading
    const fallbackTimer = setTimeout(() => setLoadingTimeoutReached(true), 2000);

    return () => {
      controller.abort();
      clearTimeout(fallbackTimer);
    };
  }, [isMarketplaceSearch, loadFromApi, loadFromMarketplace, retryCount]);

  // TASK-1039950: sync category and amenity filter chips with URL query parameters
  const categoryParam = searchParams.get("category")?.toLowerCase() || "";
  const minPriceParam = searchParams.get("minPrice");
  const maxPriceParam = searchParams.get("maxPrice");
  const remoteWorkParam = searchParams.get("remoteWork");
  const longStayParam = searchParams.get("longStay");
  const amenitiesParamRaw = searchParams.get("amenities") || searchParams.get("amenity");
  const sortByParam = searchParams.get("sortBy") || searchParams.get("sort");
  const nomadWifiParam = searchParams.get("nomadWifi");
  const nomadWorkspaceParam = searchParams.get("nomadWorkspace");
  const monthlyStayParam = searchParams.get("monthlyStay");
  const viewParam = searchParams.get("view");

  const checkIn = useMemo(() => parseDate(checkInParam), [checkInParam]);
  const checkOut = useMemo(() => parseDate(checkOutParam), [checkOutParam]);
  const guests = useMemo(() => {
    const fromBreakdown = (Number(adultsParam) || 0) + (Number(childrenParam) || 0);
    const fromTotal = Number(guestsParam) || 0;
    const total = Math.max(fromBreakdown, fromTotal);
    // A hand-edited URL (?guests=-2) must not become a nonsense filter.
    // GCP-165: never clamp URL guest counts downward before evaluating unit.effectiveMaxGuests,
    // so /search?guests=25 (or >100) never matches a smaller room or downgrades /api/availability/flexible.
    return Number.isFinite(total) && total > 0 ? Math.floor(total) : null;
  }, [adultsParam, childrenParam, guestsParam]);
  const searchedAdults = useMemo(() => {
    const raw = Number(adultsParam);
    const n = Number.isFinite(raw) ? Math.floor(raw) : 0;
    return n > 0 ? n : null;
  }, [adultsParam]);
  const searchedChildren = useMemo(() => {
    const raw = Number(childrenParam);
    const n = Number.isFinite(raw) ? Math.floor(raw) : 0;
    return n > 0 ? n : null;
  }, [childrenParam]);
  // R11-P35 Row 8: When searching with ?guests=N alone (no children breakdown), treat all guests
  // as adults for maxAdults filtering (matching AvailabilityService, PricingService & MarketplaceController).
  const effectiveSearchedAdults = useMemo(() => {
    if (searchedAdults != null) return searchedAdults;
    if (guests != null) return Math.max(0, guests - (searchedChildren ?? 0));
    return null;
  }, [searchedAdults, guests, searchedChildren]);
  const searchedInfants = useMemo(() => {
    const raw = Number(infantsParam);
    const n = Number.isFinite(raw) ? Math.floor(raw) : 0;
    return n > 0 ? n : null;
  }, [infantsParam]);
  const minPrice = useMemo(() => Number(minPriceParam) || null, [minPriceParam]);
  const maxPrice = useMemo(() => Number(maxPriceParam) || null, [maxPriceParam]);
  const remoteWork = useMemo(() => remoteWorkParam === "true", [remoteWorkParam]);
  const longStay = useMemo(() => longStayParam === "true", [longStayParam]);
  /** TASK-1297: filter to listings with inventory for tonight (IST). */
  const availableNow = useMemo(() => availableNowParam === "true", [availableNowParam]);
  const amenitiesParam = useMemo(() => amenitiesParamRaw || "", [amenitiesParamRaw]);
  const selectedAmenities = useMemo(() => amenitiesParam ? amenitiesParam.split(",") : [], [amenitiesParam]);
  /** TASK-1714: sort order — default "recommended" (Atlas building/floor order). */
  const sortBy = useMemo(() => sortByParam || "recommended", [sortByParam]);
  /** TASK-1738: Digital nomad filter chips. */
  const nomadWifi = useMemo(() => nomadWifiParam === "true", [nomadWifiParam]);       // WiFi 50+ Mbps
  const nomadWorkspace = useMemo(() => nomadWorkspaceParam === "true", [nomadWorkspaceParam]); // dedicated workspace
  const monthlyStay = useMemo(() => monthlyStayParam === "true", [monthlyStayParam]);   // 30+ nights min stay
  /** TASK-1457: list vs map layout for search results. */
  const mapView = useMemo(() => viewParam === "map", [viewParam]);

  const hasInvalidDates = useMemo(() => Boolean(checkIn && checkOut && checkOut <= checkIn), [checkIn, checkOut]);
  const explicitDateSearch = useMemo(() => Boolean(checkIn && checkOut), [checkIn, checkOut]);
  /** TASK-1451: include guests so "Clear filters" resets guest count too. */
  const hasActiveFilters = Boolean(
    (categoryParam && categoryParam !== "all") ||
    minPrice || maxPrice || remoteWork || longStay || availableNow || selectedAmenities.length > 0
    || nomadWifi || nomadWorkspace || monthlyStay || guests != null
    || sortBy !== "recommended" || mapView,
  );

  const [tonightAvailableIds, setTonightAvailableIds] = useState<Set<number> | null>(null);
  const [tonightProbeLoading, setTonightProbeLoading] = useState(false);
  // TASK-1865 / TASK-1648: batch (or public availability) check for checkIn+checkOut dates + per-date-pair cache
  const [dateAvailableIds, setDateAvailableIds] = useState<Set<number> | null>(null);
  const [dateAvailLoading, setDateAvailLoading] = useState(false);
  const dateAvailCacheRef = useRef<Map<string, Set<number>>>(new Map());
  // GUEST-095 / R11-P31B Row 8: Tenant-scoped flexible-dates availability lookup (±1d, ±3d, or any open weekend)
  // forwarding full party breakdown (guests, adults, children, infants, childAges) for exact capacity parity.
  useEffect(() => {
    if (isMarketplaceSearch || flexMode === "exact") {
      setFlexMatchesByListingId({});
      return;
    }
    let cancelled = false;
    const params = new URLSearchParams({ mode: flexMode });
    if (checkInParam) params.set("checkIn", checkInParam);
    if (checkOutParam) params.set("checkOut", checkOutParam);
    const effectiveFlexGuests = guests ?? (Number(guestsParam) > 0 ? Math.floor(Number(guestsParam)) : null);
    if (effectiveFlexGuests != null && effectiveFlexGuests > 0) params.set("guests", String(effectiveFlexGuests));
    if (searchedAdults != null) params.set("adults", String(searchedAdults));
    if (searchedChildren != null) params.set("children", String(searchedChildren));
    else if (childrenParam === "0") params.set("children", "0");
    if (searchedInfants != null) params.set("infants", String(searchedInfants));
    if (childAgesParam?.trim()) params.set("childAges", childAgesParam.trim());
    fetch(buildApiUrl(`/api/availability/flexible?${params.toString()}`), {
      headers: getApiHeaders(),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const rawItems: Array<Record<string, unknown>> = Array.isArray(data)
          ? data
          : Array.isArray(data.matches)
            ? data.matches
            : Array.isArray(data.listings)
              ? data.listings
              : Array.isArray(data.items)
                ? data.items
                : [];
        const map: Record<number, FlexibleAvailabilityMatch> = {};
        for (const raw of rawItems) {
          if (!raw || typeof raw.listingId !== "number") continue;
          const firstWindow = Array.isArray(raw.matchedWindows)
            ? (raw.matchedWindows[0] as Record<string, unknown> | undefined)
            : undefined;
          const ci = typeof raw.checkIn === "string"
            ? raw.checkIn
            : (typeof firstWindow?.checkinDate === "string" ? firstWindow.checkinDate : undefined);
          const co = typeof raw.checkOut === "string"
            ? raw.checkOut
            : (typeof firstWindow?.checkoutDate === "string" ? firstWindow.checkoutDate : undefined);
          if (ci && co) {
            map[raw.listingId] = {
              listingId: raw.listingId,
              checkIn: ci,
              checkOut: co,
              allInTotal: typeof raw.allInTotal === "number" ? raw.allInTotal : null,
              currency: typeof raw.currency === "string" ? raw.currency : null,
              nights: typeof raw.nights === "number"
                ? raw.nights
                : (typeof firstWindow?.nights === "number" ? firstWindow.nights : null),
            };
          }
        }
        setFlexMatchesByListingId(map);
      })
      .catch(() => {
        if (!cancelled) setFlexMatchesByListingId({});
      });
    return () => {
      cancelled = true;
    };
  }, [isMarketplaceSearch, flexMode, checkInParam, checkOutParam, guests, guestsParam, searchedAdults, searchedChildren, childrenParam, searchedInfants, childAgesParam]);

  /** TASK-1460: batch availability hints for cards when guest has not set explicit date search. */
  const [availabilityById, setAvailabilityById] = useState<Record<number, ListingAvailabilitySummary>>({});
  const [availabilityFetchDone, setAvailabilityFetchDone] = useState(false);

  const tenant = getTenantContext();
  const overrides = getTenantOverrides(tenant?.slug);
  const hideAtlasBranding = shouldHideAtlasBranding(tenant, overrides);
  const unitNoun = getUnitNoun(overrides);
  // P0#3: use API-driven daily price (same source as Home page) so prices are consistent.
  const { getListingPricing: getDailyListingPricing } = useDailyPricingSummary();
  const tenantAllowedIds = useMemo(() => {
    const allowed = getTenantPublicListingIdAllowlist(overrides);
    return allowed.size > 0 ? allowed : undefined;
  }, [overrides]);

  const onlyApiListings = overrides.onlyApiListings === true;
  const estimateNights = useMemo(() => estimateStayNights(checkIn, checkOut), [checkIn, checkOut]);
  // BNB-104: ?collection=<slug> narrows this host's rooms to a shortlist; an unknown slug shows every room.
  const collectionSlug = isMarketplaceSearch ? null : searchParams.get("collection");
  const { collection, loading: collectionLoading, notFound: collectionNotFound } = useCuratedCollection(collectionSlug);

  const allListings = useMemo(() => {
    if (imageSearchListings !== null) {
      return imageSearchListings;
    }
    if (isMarketplaceSearch) {
      return apiListings !== null ? apiListings : [];
    }
    if (onlyApiListings) {
      return apiListings !== null ? apiListings : [];
    }
    if (apiListings !== null) {
      return apiListings;
    }
    // TASK-2904: never swap static homes in while the live API request is in flight
    if (isLoading) {
      return [];
    }
    return buildStaticListings(tenantAllowedIds);
  }, [apiListings, imageSearchListings, isMarketplaceSearch, tenantAllowedIds, onlyApiListings, isLoading]);
  const listings = useMemo(() => {
    if (collectionLoading) return [];
    if (!collection) return allListings;
    return allListings.filter((unit) => collection.listingIds.includes(unit.numericId));
  }, [allListings, collection, collectionLoading]);

  // BNB-104: the host's suggested dates apply only when the link carries none of its own.
  useEffect(() => {
    if (!collection?.defaultCheckIn || !collection.defaultCheckOut) return;
    if (searchParams.get("checkIn") || searchParams.get("checkin")) return;
    if (collection.defaultCheckIn < toCalendarISO(getIstCalendarDate())) return;
    const next = new URLSearchParams(searchParams);
    next.set("checkIn", collection.defaultCheckIn);
    next.set("checkOut", collection.defaultCheckOut);
    setSearchParams(next, { replace: true });
  }, [collection, searchParams, setSearchParams]);

  const showingSampleListings =
    !onlyApiListings && apiListings === null && !isLoading && listings.length > 0;

  // TASK-8351: single availability-batch call for [today, tomorrow) instead of 40× listing-availability fan-out (5 waves of 8) — reuses dateAvailCacheRef, fail-open on non-2xx.
  // TASK-1040101: skip single-tenant availability-batch on marketplace search (delegated to GET /marketplace/listings).
  useEffect(() => {
    if (!availableNow || isMarketplaceSearch) {
      setTonightAvailableIds(null);
      setTonightProbeLoading(false);
      return;
    }

    const todayStr = IST_DATE_FORMATTER.format(new Date());
    const tomorrowDate = new Date(Date.now() + 86400000);
    const tomorrowStr = IST_DATE_FORMATTER.format(tomorrowDate);
    const cacheKey = `${todayStr}|${tomorrowStr}`;
    if (dateAvailCacheRef.current.has(cacheKey)) {
      setTonightAvailableIds(new Set(dateAvailCacheRef.current.get(cacheKey)!));
      setTonightProbeLoading(false);
      return;
    }

    const controller = new AbortController();
    setTonightProbeLoading(true);
    setTonightAvailableIds(null);

    const parseIds = (payload: unknown): number[] | undefined => {
      if (!payload || typeof payload !== "object") return undefined;
      const o = payload as Record<string, unknown>;
      const raw = o.listingIds ?? o.availableListingIds ?? o.ListingIds ?? o.AvailableListingIds;
      if (!Array.isArray(raw)) return undefined;
      return raw.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0);
    };

    void (async () => {
      try {
        const timeoutPromise = new Promise<undefined>((resolve) => {
          setTimeout(() => resolve(undefined), 8000);
        });
        const fetchPromise = (async () => {
          const batchUrl = buildApiUrl(
            `/api/public/listings/availability-batch?startDate=${encodeURIComponent(todayStr)}&endDate=${encodeURIComponent(tomorrowStr)}`,
          );
          const res = await fetch(batchUrl, {
            signal: controller.signal,
            headers: { Accept: "application/json", ...getApiHeaders() },
          });
          if (res.ok) {
            const data = (await res.json()) as { availableListingIds?: number[] };
            return data.availableListingIds ?? parseIds(data);
          }
          return undefined;
        })();

        const listingIds = await Promise.race([fetchPromise, timeoutPromise]);
        if (controller.signal.aborted) return;
        if (listingIds != null) {
          const next = new Set(listingIds);
          dateAvailCacheRef.current.set(cacheKey, next);
          setTonightAvailableIds(next);
        } else {
          setTonightAvailableIds(null);
        }
      } catch {
        if (!controller.signal.aborted) {
          setTonightAvailableIds(null);
        }
      } finally {
        if (!controller.signal.aborted) setTonightProbeLoading(false);
      }
    })();

    return () => controller.abort();
  }, [availableNow, isMarketplaceSearch]);

  // TASK-1648: GET /api/public/listings/availability?checkIn&checkOut when present, else batch; cache by date pair; fail-open
  // TASK-1040101: skip single-tenant availability-batch on marketplace search (cross-tenant date filtering is handled by GET /marketplace/listings).
  useEffect(() => {
    if (isMarketplaceSearch || !checkIn || !checkOut || hasInvalidDates) {
      setDateAvailableIds(null);
      setDateAvailLoading(false);
      return;
    }
    // IST calendar day (toCalendarISO) — checkIn/checkOut round-trip a UTC-midnight ISO param today,
    // but toCalendarISO keeps them correct if the source ever becomes a local Date (ADR-0077).
    const startStr = toCalendarISO(checkIn);
    const endStr = toCalendarISO(checkOut);
    const cacheKey = `${startStr}|${endStr}`;
    if (dateAvailCacheRef.current.has(cacheKey)) {
      setDateAvailableIds(new Set(dateAvailCacheRef.current.get(cacheKey)!));
      setDateAvailLoading(false);
      return;
    }

    const controller = new AbortController();
    setDateAvailLoading(true);
    setDateAvailableIds(null);

    const parseIds = (payload: unknown): number[] | undefined => {
      if (!payload || typeof payload !== "object") return undefined;
      const o = payload as Record<string, unknown>;
      const raw =
        o.listingIds ??
        o.availableListingIds ??
        o.ListingIds ??
        o.AvailableListingIds;
      if (!Array.isArray(raw)) return undefined;
      return raw.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n > 0);
    };

    const headers = { Accept: "application/json", ...getApiHeaders() } as Record<string, string>;

    void (async () => {
      try {
        // Add 8-second timeout to prevent hanging availability checks
        const timeoutPromise = new Promise<undefined>((resolve) => {
          setTimeout(() => resolve(undefined), 8000);
        });

        const fetchPromise = (async () => {
          const batchUrl = buildApiUrl(
            `/api/public/listings/availability-batch?startDate=${encodeURIComponent(startStr)}&endDate=${encodeURIComponent(endStr)}`,
          );
          const resBatch = await fetch(batchUrl, { signal: controller.signal, headers });
          if (resBatch.ok) {
            const data = (await resBatch.json()) as { availableListingIds?: number[] };
            return data.availableListingIds ?? parseIds(data);
          }
          return undefined;
        })();

        const listingIds = await Promise.race([fetchPromise, timeoutPromise]);

        if (controller.signal.aborted) return;
        if (listingIds != null) {
          const next = new Set(listingIds);
          dateAvailCacheRef.current.set(cacheKey, next);
          setDateAvailableIds(next);
        } else {
          setDateAvailableIds(null);
        }
      } catch {
        if (!controller.signal.aborted) {
          setDateAvailableIds(null);
        }
      } finally {
        if (!controller.signal.aborted) setDateAvailLoading(false);
      }
    })();

    return () => controller.abort();
  }, [checkIn, checkOut, hasInvalidDates, isMarketplaceSearch]);

  const handleImageSearchResults = useCallback((matches: ImageSearchMatch[]) => {
    const normalized = apiToNormalized(matches.map((m) => m.listing));
    setImageSearchListings(normalized);
    setVisibleCount(ITEMS_PER_PAGE);
    const next = new URLSearchParams(searchParams);
    next.set("image", "true");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const hasAmenity = (unit: NormalizedListing, amenity: string): boolean => {
    const codes = (unit.amenities || []).map((a) => a.amenities_icon || "");
    return codes.some((code) => amenityCodeMatchesCategory(code, amenity));
  };

  // R11-P31B Row 8: Apply the same client-side party-limit filter (maxGuests, maxAdults, maxChildren,
  // infantsCountTowardGuestLimit) to flexible-date pills so adults-only or adult-capped rooms never slip into flex matches.
  const visibleFlexMatches = useMemo(() => {
    const entries = Object.values(flexMatchesByListingId);
    if (entries.length === 0) return entries;
    const byId = new Map(listings.map((u) => [u.numericId, u]));
    return entries.filter((m) => {
      const unit = byId.get(m.listingId);
      if (!unit) return true;
      const countedInfants = unit.infantsCountTowardGuestLimit && searchedInfants != null ? searchedInfants : 0;
      const effectiveGuestsForLimit = (guests ?? (countedInfants > 0 ? 1 : 0)) + countedInfants;
      const unitMaxGuests = unit.effectiveMaxGuests ?? unit.maxGuests;
      if (effectiveGuestsForLimit > 0 && unitMaxGuests > 0 && effectiveGuestsForLimit > unitMaxGuests) return false;
      if (effectiveSearchedAdults != null && unit.maxAdults != null && effectiveSearchedAdults > unit.maxAdults) return false;
      if (searchedChildren != null && unit.maxChildren != null && searchedChildren > unit.maxChildren) return false;
      return true;
    });
  }, [flexMatchesByListingId, listings, guests, effectiveSearchedAdults, searchedChildren, searchedInfants]);

  /** Every filter except price: the price filter needs the stay quote, which is fetched for these homes. */
  const unitsBeforePriceFilter = useMemo(() => {
    if (hasInvalidDates) return [];

    return listings.filter((unit) => {
      if (destinationParam?.trim()) {
        const dest = destinationParam.trim().toLowerCase();
        const haystack = `${unit.location} ${unit.title}`.toLowerCase();
        if (!haystack.includes(dest)) return false;
      }
      const countedInfants = unit.infantsCountTowardGuestLimit && searchedInfants != null ? searchedInfants : 0;
      const effectiveGuestsForLimit = (guests ?? (countedInfants > 0 ? 1 : 0)) + countedInfants;
      const unitMaxGuests = unit.effectiveMaxGuests ?? unit.maxGuests;
      if (effectiveGuestsForLimit > 0 && unitMaxGuests > 0 && effectiveGuestsForLimit > unitMaxGuests) return false;
      if (effectiveSearchedAdults != null && unit.maxAdults != null && effectiveSearchedAdults > unit.maxAdults) return false;
      if (searchedChildren != null && unit.maxChildren != null && searchedChildren > unit.maxChildren) return false;
      // TASK-1865 / TASK-1040101: exclude listings confirmed unavailable for selected dates on single-tenant search
      if (!isMarketplaceSearch && checkIn && checkOut && !dateAvailLoading && dateAvailableIds !== null) {
        if (!dateAvailableIds.has(unit.numericId)) return false;
      }
      // TASK-577: Filter by remote work friendliness (co-working desk or WiFi >= 25 Mbps)
      if (remoteWork) {
        const isRemoteWorkFriendly = unit.hasCoworkingDesk || (unit.wifiSpeedMbps ?? 0) >= 25;
        if (!isRemoteWorkFriendly) return false;
      }
      // TASK-1025/TASK-1866: Filter by long-stay (7+ night minimum).
      // minStay is now typed on NormalizedListing; apiToNormalized maps l.minStay so API listings work.
      if (longStay) {
        const minStay = unit.minStay ?? 1;
        if (minStay < 7) return false;
      }
      // TASK-1738: Digital nomad filters.
      if (nomadWifi) {
        if ((unit.wifiSpeedMbps ?? 0) < 50) return false;
      }
      if (nomadWorkspace) {
        const hasWorkspace = hasAmenity(unit, "workspace") || unit.hasCoworkingDesk;
        if (!hasWorkspace) return false;
      }
      if (monthlyStay) {
        const minStay = unit.minStay ?? 1;
        if (minStay < 30) return false;
      }
      // Filter by selected amenities
      if (selectedAmenities.length > 0) {
        const hasAllSelectedAmenities = selectedAmenities.every(amenity => hasAmenity(unit, amenity));
        if (!hasAllSelectedAmenities) return false;
      }
      // TASK-1039950: Category filter ('homes', 'rooms', 'villas')
      if (categoryParam && categoryParam !== "all") {
        if (!matchesCategory(unit, categoryParam)) return false;
      }
      if (availableNow && !isMarketplaceSearch) {
        if (tonightProbeLoading) return true;
        if (tonightAvailableIds === null) return true;
        if (!tonightAvailableIds.has(unit.numericId)) return false;
      }
      return true;
    });
  }, [
    availableNow,
    categoryParam,
    checkIn,
    checkOut,
    dateAvailableIds,
    dateAvailLoading,
    destinationParam,
    guests,
    hasInvalidDates,
    isMarketplaceSearch,
    listings,
    longStay,
    monthlyStay,
    nomadWifi,
    nomadWorkspace,
    remoteWork,
    effectiveSearchedAdults,
    searchedChildren,
    searchedInfants,
    selectedAmenities,
    tonightAvailableIds,
    tonightProbeLoading,
  ]);

  /** GCP-027: an empty search for a party no single room takes says what to do next (no host is named on atlastays.com). */
  const partyTooBigLine = useMemo(() => {
    if (!guests) return null;
    if (isMarketplaceSearch) return guests >= 2 ? t("guestCounts.marketplaceOnePlace", { count: guests }) : null;
    if (listings.length === 0) return null;
    if (listings.some((l) => (l.effectiveMaxGuests ?? l.maxGuests) >= guests)) {
      if (
        (effectiveSearchedAdults != null || searchedChildren != null) &&
        !listings.some(
          (l) =>
            (l.effectiveMaxGuests ?? l.maxGuests) >= guests &&
            (effectiveSearchedAdults == null || l.maxAdults == null || effectiveSearchedAdults <= l.maxAdults) &&
            (searchedChildren == null || l.maxChildren == null || searchedChildren <= l.maxChildren),
        )
      ) {
        return t("guestCounts.searchNoRoomForAdultsChildren");
      }
      return null;
    }
    const byProperty = new Map<string, number[]>();
    for (const l of listings) {
      if (l.propertyId == null) continue;
      const key = String(l.propertyId);
      byProperty.set(key, [...(byProperty.get(key) ?? []), l.effectiveMaxGuests ?? l.maxGuests]);
    }
    const twoRooms = [...byProperty.values()].some((caps) => {
      const [first = 0, second = 0] = [...caps].sort((a, b) => b - a);
      return second > 0 && first + second >= guests;
    });
    const canMessage = hasHostContact();
    const key = twoRooms
      ? canMessage ? "guestCounts.searchNoRoomTwoOrMessage" : "guestCounts.searchNoRoomTwo"
      : canMessage ? "guestCounts.searchNoRoomMessage" : "guestCounts.searchNoRoom";
    return t(key, { count: guests });
  }, [guests, isMarketplaceSearch, listings, effectiveSearchedAdults, searchedChildren, t]);

  /** TASK-1451 / TASK-2572 / TASK-4092: cheapest 3 available listings — excludes date-unavailable homes. */
  const emptyStateSuggestions = useMemo(() => {
    if (listings.length === 0) return [];
    const dateFiltered = dateAvailableIds !== null
      ? listings.filter((l) => dateAvailableIds.has(l.numericId))
      : listings;
    const pool = dateFiltered.length > 0 ? dateFiltered : listings;
    return [...pool]
      .sort((a, b) => a.pricePerNight - b.pricePerNight)
      .slice(0, 3);
  }, [listings, dateAvailableIds]);

  // GUEST-034 (founder ruling 2026-10-21 point 1): with dates in the search box every card shows the
  // checkout quote for THOSE dates and guests (GET /api/pricing/guest-breakdown), not tonight's rate times
  // the nights. Without dates the card keeps tonight's daily-summary price.
  const quoteStay = useMemo(() => {
    if (!checkIn || !checkOut || hasInvalidDates) return null;
    return { checkIn: toCalendarISO(checkIn), checkOut: toCalendarISO(checkOut), guests };
  }, [checkIn, checkOut, hasInvalidDates, guests]);
  const priceDrivenView = Boolean(minPrice || maxPrice || sortBy === "price_asc" || sortBy === "price_desc");
  // Non-price sort order matches sortedUnits so quoteItems always covers the exact visibleCount
  // cards rendered on screen (e.g. sizedForPartyFirst for 1-2 guests, rating_desc, newest) instead
  // of quoting unsorted indices and leaving reordered visible cards stuck on a loading skeleton.
  const nonPriceOrderedUnits = useMemo(() => {
    const s = [...unitsBeforePriceFilter];
    switch (sortBy) {
      case "rating_desc": return s.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
      case "newest": return s.sort((a, b) => b.numericId - a.numericId);
      case "price_asc":
      case "price_desc":
        return s;
      default:
        return sizedForPartyFirst(s, guests);
    }
  }, [unitsBeforePriceFilter, sortBy, guests]);
  const quoteItems = useMemo<MarketplaceCardPriceItem[]>(() => {
    if (!quoteStay) return [];
    // Price filter/sort needs every candidate's number; otherwise one quote per VISIBLE card.
    const baseScope = priceDrivenView ? unitsBeforePriceFilter : nonPriceOrderedUnits.slice(0, visibleCount);
    // TASK-10299183: also quote emptyStateSuggestions so suggestion cards calculate rate for searched dates
    const seenIds = new Set(baseScope.map((u) => u.numericId));
    const suggestionsToQuote = emptyStateSuggestions.filter((u) => !seenIds.has(u.numericId));
    const scope = [...baseScope, ...suggestionsToQuote];
    const defaultFeeCharged = isMarketplaceSearch ? true : hasRazorpayRail(getTenantContext());
    return scope.map((unit) => ({
      id: unit.numericId,
      tenantSlug: new URLSearchParams(unit.canonicalPath.split("?")[1] ?? "").get("tenant") ?? tenant?.slug ?? "",
      chargesOnlinePaymentFee: unit.chargesOnlinePaymentFee ?? defaultFeeCharged,
    }));
  }, [quoteStay, priceDrivenView, unitsBeforePriceFilter, nonPriceOrderedUnits, visibleCount, emptyStateSuggestions, isMarketplaceSearch, tenant?.slug]);
  const stayPrices = useMarketplaceCardPrices(quoteItems, quoteStay ?? { checkIn: null, checkOut: null, guests: null });
  /** The quote for the searched stay, when we have one for this home. */
  const stayDisplayFor = (id: number): DirectPriceDisplay | null => {
    if (!quoteStay) return null;
    const p = stayPrices.get(id);
    return p?.status === "ready" ? p.display : null;
  };
  /** Per-night price used by filter and sort: the stay quote when dates are searched, else tonight's price. */
  const nightlyPriceFor = (unit: NormalizedListing): number => {
    const quoted = stayDisplayFor(unit.numericId);
    if (quoted) return quoted.realNightly;
    const tonight = getDailyListingPricing(unit.numericId)?.actualPrice ?? 0;
    return tonight > 0 ? tonight : unit.pricePerNight;
  };

  const filteredUnits = useMemo(() => {
    return unitsBeforePriceFilter.filter((unit) => {
      // A home whose stay quote is still loading is kept, never filtered on a stale tonight number.
      if (quoteStay && !stayDisplayFor(unit.numericId) && stayPrices.get(unit.numericId)?.status !== "unavailable") return true;
      const displayedPrice = nightlyPriceFor(unit);
      // TASK-1039951: Price range filtering only considers active listings with valid positive rates (price > 0)
      if ((minPrice != null || maxPrice != null) && (!displayedPrice || displayedPrice <= 0)) return false;
      if (minPrice && displayedPrice < minPrice) return false;
      if (maxPrice && displayedPrice > maxPrice) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unitsBeforePriceFilter, quoteStay, stayPrices, getDailyListingPricing, minPrice, maxPrice]);

  /** TASK-1714: Apply chosen sort order on top of filtered results. */
  const sortedUnits = useMemo(() => {
    const s = [...filteredUnits];
    switch (sortBy) {
      case "price_asc": {
        // TASK-4555: Sort by displayed price (actualPrice with fallback), not base rate.
        return s.sort((a, b) => {
          const priceA = nightlyPriceFor(a);
          const priceB = nightlyPriceFor(b);
          return priceA - priceB;
        });
      }
      case "price_desc": {
        // TASK-4555: Sort by displayed price (actualPrice with fallback), not base rate.
        return s.sort((a, b) => {
          const priceA = nightlyPriceFor(a);
          const priceB = nightlyPriceFor(b);
          return priceB - priceA;
        });
      }
      case "rating_desc": return s.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
      case "newest":      return s.sort((a, b) => b.numericId - a.numericId);
      default:
        // GUEST-033: for 1-2 guests, homes sized for them come first (stable); otherwise preserve Atlas weighting.
        return sizedForPartyFirst(s, guests);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredUnits, sortBy, getDailyListingPricing, stayPrices, quoteStay, guests]);

  /** GUEST-033: cheapest per-night price among the homes a couple fits (from the quote when dates are searched). */
  const smallHomesFrom = useMemo(() => {
    if (!isSmallParty(guests)) return null;
    const prices = filteredUnits.filter((u) => !isGroupHome(u)).map((u) => nightlyPriceFor(u)).filter((n) => n > 0);
    return prices.length > 0 ? Math.min(...prices) : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredUnits, guests, stayPrices, quoteStay, getDailyListingPricing]);

  useEffect(() => {
    setVisibleCount(ITEMS_PER_PAGE);
  }, [availableNow, guests, hasInvalidDates, longStay, mapView, minPrice, maxPrice, monthlyStay, nomadWifi, nomadWorkspace, remoteWork, selectedAmenities, sortBy, tonightProbeLoading]);

  useEffect(() => {
    if (isMarketplaceSearch || isLoading || hasInvalidDates || explicitDateSearch) {
      if (isMarketplaceSearch || explicitDateSearch || hasInvalidDates) setAvailabilityById({});
      setAvailabilityFetchDone(isMarketplaceSearch || explicitDateSearch || hasInvalidDates);
      return;
    }
    const ids = sortedUnits.map((u) => u.numericId).filter((id) => id > 0);
    if (ids.length === 0) {
      setAvailabilityById({});
      setAvailabilityFetchDone(true);
      return;
    }
    setAvailabilityFetchDone(false);
    const c = new AbortController();
    fetchAvailabilitySummary(ids, c.signal)
      .then((rows) => {
        const next: Record<number, ListingAvailabilitySummary> = {};
        for (const r of rows) next[r.listingId] = r;
        setAvailabilityById(next);
      })
      .catch(() => setAvailabilityById({}))
      .finally(() => {
        if (!c.signal.aborted) setAvailabilityFetchDone(true);
      });
    return () => c.abort();
  }, [sortedUnits, isLoading, hasInvalidDates, explicitDateSearch, isMarketplaceSearch]);

  // Two date/filter edits can land before React re-renders (e.g. check-in then check-out typed in
  // quick succession). A functional setSearchParams built from the render-time searchParams then let the
  // second write overwrite the first, so one of the two edits was silently lost. Build every update from
  // the latest params we have written, not from the last render.
  const latestSearchParamsRef = useRef(searchParams);
  // Writes not yet reflected back in `searchParams`. A render that still shows an EARLIER write must not
  // roll the ref back (that dropped the check-out edit when check-in's render landed after it).
  const pendingWritesRef = useRef<string[]>([]);
  useEffect(() => {
    const current = searchParams.toString();
    const idx = pendingWritesRef.current.indexOf(current);
    if (idx >= 0) {
      pendingWritesRef.current = pendingWritesRef.current.slice(idx + 1);
      if (pendingWritesRef.current.length > 0) return; // later writes still in flight; keep the ref ahead
    } else {
      pendingWritesRef.current = []; // external navigation (back button, link): adopt it
    }
    latestSearchParamsRef.current = searchParams;
  }, [searchParams]);
  const applySearchParamsUpdate = (mutate: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(latestSearchParamsRef.current);
    mutate(next);
    latestSearchParamsRef.current = next;
    pendingWritesRef.current.push(next.toString());
    setSearchParams(next, { replace: true });
  };

  const updateParam = (key: string, value: string) => {
    applySearchParamsUpdate((next) => {
      if (value) {
        next.set(key, value);
        if (key === "sortBy") next.set("sort", value);
      } else {
        next.delete(key);
        if (key === "sortBy") next.delete("sort");
      }
      if (key === "guests") deleteGuestBreakdown(next);
    });
  };

  const toggleAmenity = (amenity: string) => {
    const newAmenities = selectedAmenities.includes(amenity)
      ? selectedAmenities.filter(a => a !== amenity)
      : [...selectedAmenities, amenity];
    updateParam("amenities", newAmenities.join(","));
  };

  const resetFilters = (preserveSearchScope: boolean) => {
    applySearchParamsUpdate((next) => {
      next.delete("category");
      next.delete("minPrice");
      next.delete("maxPrice");
      next.delete("amenities");
      next.delete("amenity");
      next.delete("remoteWork");
      next.delete("longStay");
      next.delete("availableNow");
      if (!preserveSearchScope) {
        next.delete("guests");
        deleteGuestBreakdown(next);
      }
      // TASK-1738: clear digital nomad filters
      next.delete("nomadWifi");
      next.delete("nomadWorkspace");
      next.delete("monthlyStay");
      next.delete("sortBy");
      next.delete("sort");
      next.delete("view");
    });
  };
  const clearFilters = () => resetFilters(false);
  const clearOptionalFilters = () => resetFilters(true);
  const focusSearchDates = () => {
    const input = document.getElementById("filter-checkin");
    // On phones the date fields sit inside the closed "More filters" disclosure.
    input?.closest("details")?.setAttribute("open", "");
    input?.focus({ preventScroll: true });
    input?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  /** TASK-1456: removable chips + count badge (one chip per logical filter). */
  const activeFilterChips = useMemo(() => {
    type Chip = { key: string; label: string; onRemove: () => void };
    const chips: Chip[] = [];
    const del = (key: string) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete(key);
        if (key === "guests") deleteGuestBreakdown(next);
        return next;
      }, { replace: true });
    };
    if (minPrice != null && maxPrice != null) {
      chips.push({
        key: "priceRange",
        label: `₹${minPrice.toLocaleString("en-IN")}–₹${maxPrice.toLocaleString("en-IN")}/night`,
        onRemove: () => {
          setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.delete("minPrice");
            next.delete("maxPrice");
            return next;
          }, { replace: true });
        },
      });
    } else {
      if (minPrice != null) {
        chips.push({
          key: "minPrice",
          label: t("r5.search.minPricePerNight", { amount: minPrice.toLocaleString("en-IN") }),
          onRemove: () => del("minPrice"),
        });
      }
      if (maxPrice != null) {
        chips.push({
          key: "maxPrice",
          label: t("r5.search.maxPricePerNight", { amount: maxPrice.toLocaleString("en-IN") }),
          onRemove: () => del("maxPrice"),
        });
      }
    }
    if (guests != null) {
      chips.push({
        key: "guests",
        label: `${guests} guest${guests === 1 ? "" : "s"}`,
        onRemove: () => del("guests"),
      });
    }
    for (const a of selectedAmenities) {
      if (!a) continue;
      // TASK-10086: accessibility chip keys render their guest-facing labels.
      const chipLabel = ACCESSIBILITY_CHIP_LABELS[a] ?? DORM_BUNK_LABELS[a] ?? a;
      chips.push({
        key: `amenity:${a}`,
        label: chipLabel,
        onRemove: () => {
          setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            const current = (next.get("amenities") || "").split(",").filter(Boolean);
            const rest = current.filter((x) => x !== a);
            if (rest.length) next.set("amenities", rest.join(","));
            else next.delete("amenities");
            return next;
          }, { replace: true });
        },
      });
    }
    if (remoteWork) {
      chips.push({ key: "remoteWork", label: t("r5.search.remoteWorkFriendly"), onRemove: () => del("remoteWork") });
    }
    if (longStay) {
      chips.push({ key: "longStay", label: t("r5.search.longStay7Nights"), onRemove: () => del("longStay") });
    }
    if (availableNow) {
      chips.push({ key: "availableNow", label: t("r5.search.availableTonight"), onRemove: () => del("availableNow") });
    }
    if (nomadWifi) {
      chips.push({ key: "nomadWifi", label: t('sweep.wifiMbps'), onRemove: () => del("nomadWifi") });
    }
    if (nomadWorkspace) {
      chips.push({ key: "nomadWorkspace", label: t("r5.search.dedicatedWorkspace"), onRemove: () => del("nomadWorkspace") });
    }
    if (monthlyStay) {
      chips.push({ key: "monthlyStay", label: t("r5.search.minStay30Nights"), onRemove: () => del("monthlyStay") });
    }
    if (categoryParam && categoryParam !== "all") {
      const catLabel = categoryParam.charAt(0).toUpperCase() + categoryParam.slice(1);
      chips.push({ key: "category", label: t('sweep.category', { catLabel }), onRemove: () => del("category") });
    }
    return chips;
  }, [
    availableNow,
    categoryParam,
    guests,
    longStay,
    maxPrice,
    minPrice,
    monthlyStay,
    nomadWifi,
    nomadWorkspace,
    remoteWork,
    effectiveSearchedAdults,
    searchedChildren,
    searchedInfants,
    selectedAmenities,
    setSearchParams,
    t,
  ]);

  const visibleUnits = sortedUnits.slice(0, visibleCount);
  const hasMore = visibleCount < sortedUnits.length;
  // PERF-126: prefetch the first visible property pages (never under Save-Data / 2g).
  const speculativePaths = visibleUnits.slice(0, 6).map((u) => u.canonicalPath).join("|");
  useEffect(() => {
    installSpeculationRules(speculativePaths ? speculativePaths.split("|") : []);
  }, [speculativePaths]);
  const speculativeIds = visibleUnits.slice(0, 3).map((u) => u.numericId).join("|");
  useEffect(() => {
    if (speculativeIds) prefetchListingDetails(speculativeIds.split("|").map(Number));
  }, [speculativeIds]);
  const dateAvailCheckFailed =
    !isMarketplaceSearch && explicitDateSearch && !dateAvailLoading && dateAvailableIds === null && !hasInvalidDates;
  const showTonightProbeBanner = availableNow && tonightProbeLoading;
  // TASK-7195: a failed primary listings fetch must never be told apart from a genuine
  // zero-result search. For most tenants a static fallback keeps `sortedUnits` non-empty on
  // failure (see the `listings` memo above), but marketplace search and `onlyApiListings`
  // tenants clear listings to `[]` in the same catch that sets `apiError` — before this, that
  // combination fell straight into showEmptyState's "No <homes> match your filters" copy, with
  // no retry.
  const showErrorState =
    !isLoading && !hasInvalidDates && apiError && sortedUnits.length === 0 && !showTonightProbeBanner;
  const showEmptyState =
    !isLoading && !hasInvalidDates && !apiError && sortedUnits.length === 0 && !showTonightProbeBanner &&
    !dateAvailLoading && !dateAvailCheckFailed;
  useEffect(() => {
    onEmptyStateChange?.(showEmptyState && !isMarketplaceSearch);
    return () => onEmptyStateChange?.(false);
  }, [isMarketplaceSearch, onEmptyStateChange, showEmptyState]);
  /** TASK-1648: skeleton while public availability resolves for selected dates (list view). */
  const showDateAvailabilitySkeleton =
    explicitDateSearch && !hasInvalidDates && dateAvailLoading && !isLoading && !mapView;
  /** TASK-2893: dates were searched but the live availability check returned nothing (fail-open),
   * so we're showing all homes unfiltered — don't claim they're "available for your dates". */
  const dateAvailUnconfirmed =
    !isMarketplaceSearch && explicitDateSearch && !hasInvalidDates && !dateAvailLoading && dateAvailableIds === null;
  /** TASK-4070: only true once the availability fetch resolved with real data. */
  const dateAvailConfirmed =
    explicitDateSearch && !hasInvalidDates && (isMarketplaceSearch ? (!isLoading && !apiError) : (!dateAvailLoading && dateAvailableIds !== null));
  const confirmedAvailableListingIds = useMemo(
    () => (explicitDateSearch && dateAvailConfirmed ? new Set(filteredUnits.map((u) => u.numericId)) : null),
    [explicitDateSearch, dateAvailConfirmed, filteredUnits],
  );
  const queryString = searchParams.toString();
  const querySuffix = queryString ? `?${queryString}` : "";
  const approximatePinHint = useMemo(
    () => apiListings != null && apiListings.some((u) => !hasMapCoords(u.latitude, u.longitude)),
    [apiListings],
  );
  const mapUnits = useMemo(
    () =>
      sortedUnits.slice(0, MAP_MARKER_CAP).map((u) => {
        const exact = hasMapCoords(u.latitude, u.longitude);
        const pin = exact
          ? { lat: u.latitude as number, lng: u.longitude as number }
          : fallbackCoordsForListing(u.numericId, u.location);
        return {
          numericId: u.numericId,
          title: u.title,
          pricePerNight: u.pricePerNight,
          canonicalPath: u.canonicalPath,
          // TASK-102490: null = unplaceable (no API coords, unrecognised city);
          // SearchResultsMap drops these instead of pinning fake Hyderabad.
          latitude: pin?.lat ?? null,
          longitude: pin?.lng ?? null,
          city: u.location,
        };
      }),
    [sortedUnits],
  );

  return (
    <div className="search-page min-h-screen bg-bg-muted">
      {/* TASK-4290: give /search a real document title instead of the bare "Atlas" default. */}
      <SEO
        title={t("r5.search.seoTitle", { brand: getTenantBrandName() })}
        description={`Search available homes and rooms and compare nightly rates on ${isMarketplaceSearch ? "Atlastays" : getTenantBrandName()}.`}
      />
      <div className={`search-page__shell ${MOBILE_393_CLASSNAMES.pageContainer}`}>
        {isMarketplaceSearch ? (
          <div className="py-1 max-sm:pb-0 md:p-0" data-testid="search-marketplace-bar-wrap">
            <AirbnbSearchBar compactMobile inFlowGuestsOnPhones />
          </div>
        ) : null}

        <header className="space-y-2 max-sm:-my-0.5">
          <p className="text-sm font-semibold uppercase tracking-wide text-text-muted">{t("searchPage.resultsHeading")}</p>
          {collection && (
            <p className="text-base font-semibold text-text-primary break-words" data-testid="search-collection-title">
              {collection.title}
            </p>
          )}
          {collectionNotFound && (
            <p className="text-sm text-text-secondary" role="status" data-testid="search-collection-missing">
              {t("searchPage.shortlistUnavailable")}
            </p>
          )}
          <h1 className="text-3xl font-bold text-text-primary sm:text-4xl" data-testid="search-results-h1">
            {destinationParam?.trim()
              ? `Stays in ${destinationParam.trim()}`
              : checkIn && checkOut
              ? !hasInvalidDates && (isLoading || dateAvailLoading)
                ? `${t("searchPage.checkingAvailability")}…`
                : `${filteredUnits.length} ${filteredUnits.length === 1 ? "home" : "homes"}${dateAvailConfirmed ? " for your dates" : ""}`
              : isMarketplaceSearch
              ? "Atlastays"
              : getTenantBrandName()}
          </h1>
          <p className="max-w-3xl text-base text-text-body">
            {checkIn && checkOut && !hasInvalidDates
              ? (dateAvailUnconfirmed
                  ? "We couldn't confirm live availability for these dates, so we're showing all homes — please reconfirm with the host before booking. Refine with price, guests, and amenities below."
                  : "Live availability and all-inclusive prices for your dates.")
              : "Browse all homes. Filter by price, guests and amenities below."}
          </p>
        </header>

        <div className={!showEmptyState || isMarketplaceSearch ? "search-support-group" : "search-support-group search-support-group--empty"}>
        <div className="search-filter-summary">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-text-primary max-sm:hidden">{t("searchPage.filters")}</span>
          {searchByImageEnabled && !isMarketplaceSearch ? (
            <button
              type="button"
              className="rounded-full border border-border-default px-3 py-1 text-sm font-medium text-text-primary hover:bg-bg-muted"
              data-testid="search-by-photo-button"
              onClick={() => setImageSearchOpen(true)}
            >
              {t("searchPage.searchByPhoto")}
            </button>
          ) : null}
          {activeFilterChips.length > 0 ? (
            <span
              className="inline-flex h-6 min-w-[1.5rem] items-center justify-center rounded-full bg-cta-primary px-2 text-xs font-bold text-[var(--text-on-cta)]"
              data-testid="search-active-filter-badge"
              aria-label={t("r5.search.activeFiltersCount", { count: activeFilterChips.length })}
            >
              {activeFilterChips.length}
            </span>
          ) : null}
        </div>
        {activeFilterChips.length > 0 ? (
          <ul
            className="m-0 flex list-none flex-wrap gap-2 p-0"
            data-testid="search-active-filter-chips"
            aria-label={t("r5.search.activeFilters")}
          >
            {activeFilterChips.map((c) => (
              <li key={c.key} className="contents">
                <button
                  type="button"
                  onClick={c.onRemove}
                  aria-label={t("r5.search.removeFilter", { label: c.label })}
                  className="inline-flex min-h-11 max-w-full items-center gap-1 rounded-full border border-border-subtle bg-bg-surface px-3.5 py-2 text-sm font-medium text-text-primary shadow-sm hover:border-support-error hover:text-support-error focus:outline-none focus:ring-2 focus:ring-cta-primary"
                >
                  <span className="truncate">{c.label}</span>
                  <span className="shrink-0 text-base leading-none" aria-hidden>×</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        </div>
        {/* Approved r2: dates and guests remain directly editable; all secondary controls stay available. */}
        {/* NOT sticky. `sticky top-16 z-10` came from TASK-2075, when this was a single-row
            ~90px filter bar; d1ab2590's redesign grew it to five rows (~344px at 1280px wide)
            and carried the pin over unexamined. A 344px panel pinned at top:64px occupies
            y 64-408 of a 720px viewport — which contains y=360, the point Chromium's
            scrollIntoViewIfNeeded (CenterIfNeeded) parks every click target on. Result: every
            result-card "View home" link below the fold was unclickable, and the panel's own
            top 52px sat behind the position:fixed 116px navbar (--nav-height), hiding the
            price inputs. Capping max-height cannot fix this — see search-page.css. */}
        {onPhone(filtersSlot, <div className="search-filters">
          <div className="search-filters__row search-filters__row--scope">
            <div className="search-filters__field">
              <label htmlFor="filter-checkin">{t("searchPage.checkIn")}</label>
              <input
                id="filter-checkin"
                type="date"
                min={IST_DATE_FORMATTER.format(new Date())}
                value={checkInParam ?? ""}
                onChange={(e) => updateParam("checkIn", e.target.value)}
              />
            </div>
            <div className="search-filters__field">
              <label htmlFor="filter-checkout">{t("searchPage.checkOut")}</label>
              <input
                id="filter-checkout"
                type="date"
                min={checkInParam || IST_DATE_FORMATTER.format(new Date())}
                value={checkOutParam ?? ""}
                onChange={(e) => updateParam("checkOut", e.target.value)}
              />
            </div>
            <div className="search-filters__field">
              <label htmlFor="filter-guests">{t("searchPage.guests")}</label>
              <input
                id="filter-guests"
                type="number"
                min={1}
                max={MAX_GUESTS_FILTER}
                placeholder={t("marketplace.any")}
                value={guests ?? ""}
                onChange={(e) => updateParam("guests", e.target.value)}
              />
            </div>
          </div>

          {/* GUEST-095: Flexible-dates search chips on tenant direct booking search */}
          {!isMarketplaceSearch && (
            <div className="mt-3 pt-3 border-t border-border-subtle" data-testid="search-flex-dates-bar">
              <FlexibleDateChips
                value={flexMode}
                onChange={handleFlexChange}
                testIdPrefix="search-flex-date"
              />
              {flexMode !== "exact" && visibleFlexMatches.length > 0 && (
                <div
                  data-testid="search-flex-matches-summary"
                  className="mt-2 flex flex-wrap gap-2 text-xs text-text-secondary"
                >
                  {visibleFlexMatches
                    .slice(0, 4)
                    .map((m) => (
                      <Link
                        key={m.listingId}
                        to={`/listing/${m.listingId}?checkIn=${encodeURIComponent(m.checkIn)}&checkOut=${encodeURIComponent(m.checkOut)}`}
                        data-testid={`flex-match-pill-${m.listingId}`}
                        className="inline-flex items-center gap-1.5 rounded-full bg-brand-primary/10 px-3 py-1 font-medium text-brand-primary hover:bg-brand-primary/20 transition"
                      >
                        <span>{formatShortDateWindow(m.checkIn, m.checkOut)}</span>
                        {typeof m.allInTotal === "number" && (
                          <span>· {t("searchPage.amountTotal", { amount: `₹${Math.round(m.allInTotal).toLocaleString("en-IN")}` })}</span>
                        )}
                      </Link>
                    ))}
                </div>
              )}
            </div>
          )}


          {onPhone(countSlot, <div className="search-filters__row search-filters__row--meta">
            <span className="text-sm text-text-muted">
              {!isLoading && !dateAvailLoading && listings.length > 0
                ? filteredUnits.length === 0 && hasActiveFilters
                  ? "No properties match your filters"
                  : `${filteredUnits.length} ${filteredUnits.length === 1 ? "property" : "properties"} found`
                : "\u00a0"}
            </span>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="min-h-10 rounded-lg border border-border-subtle px-4 text-sm font-medium text-text-muted hover:bg-bg-muted focus:outline-none"
              >
                {t("searchPage.clearFilters")}
              </button>
            ) : (
              <span />
            )}
          </div>)}

        </div>)}

        {(!showEmptyState || isMarketplaceSearch) && <SupportTriggerSlot />}
        </div>

        <div className="search-browse">
          <aside className="search-secondary-region" aria-label={t("r5.search.refineResults")}>          <details className="search-filters__secondary" data-testid="search-secondary-filters">
            <summary>{t("searchPage.moreFilters")} <span className="search-filters__summary-hint">{t("searchPage.moreFiltersHint")}</span></summary>
            <div className="search-filters__secondary-content">
              <div ref={setFiltersSlot} className="empty:hidden" />
              <div className="search-filters__row search-filters__row--prices">
            <div className="search-filters__field">
              <label htmlFor="filter-min-price">{t("searchPage.minPricePerNight")}</label>
              <input
                id="filter-min-price"
                type="number"
                min={0}
                placeholder={t('sweep.rupeeAnyPlaceholder')}
                value={minPrice ?? ""}
                onChange={(e) => updateParam("minPrice", e.target.value)}
              />
            </div>
            <div className="search-filters__field">
              <label htmlFor="filter-max-price">{t("searchPage.maxPricePerNight")}</label>
              <input
                id="filter-max-price"
                type="number"
                min={0}
                placeholder={t('sweep.rupeeAnyPlaceholder')}
                value={maxPrice ?? ""}
                onChange={(e) => updateParam("maxPrice", e.target.value)}
              />
            </div>
              </div>
          <div className="search-filters__row search-filters__row--toggles">
            <label className="search-filters__toggle">
              <input
                type="checkbox"
                id="filter-remote-work"
                checked={remoteWork}
                onChange={(e) => updateParam("remoteWork", e.target.checked ? "true" : "")}
              />
              <span>{t("searchPage.remoteWorkFriendly")}</span>
            </label>
            <label className="search-filters__toggle">
              <input
                type="checkbox"
                id="filter-long-stay"
                checked={longStay}
                onChange={(e) => updateParam("longStay", e.target.checked ? "true" : "")}
              />
              <span>{t("searchPage.longStay7Plus")}</span>
            </label>
            <label className="search-filters__toggle">
              <input
                type="checkbox"
                id="filter-available-tonight"
                checked={availableNow}
                onChange={(e) => {
                  const checked = e.target.checked;
                  updateParam("availableNow", checked ? "true" : "");
                  if (checked && (checkIn || checkOut)) {
                    const now = new Date();
                    const todayStr = IST_DATE_FORMATTER.format(now);
                    const tom = new Date(now.getTime() + 86400000);
                    const tomStr = IST_DATE_FORMATTER.format(tom);
                    updateParam("checkIn", todayStr);
                    updateParam("checkOut", tomStr);
                  }
                }}
                data-testid="search-filter-available-tonight"
              />
              <span>{t("searchPage.availableTonight")}</span>
            </label>
          </div>

          {/* TASK-1039950: Category filter pills */}
          <div className="search-filters__chips" data-testid="search-category-filters">
            <span className="search-filters__chip-label">{t("searchPage.category")}</span>
            {(
              [
                { key: "", label: t("searchPage.all") },
                { key: "homes", label: t("searchPage.homes") },
                { key: "rooms", label: t("searchPage.rooms") },
                { key: "villas", label: t("searchPage.villas") },
              ] as const
            ).map(({ key, label }) => {
              const active = (categoryParam || "") === key || (!categoryParam && key === "");
              return (
                <button
                  key={key || "all"}
                  type="button"
                  data-testid={`marketplace-filter-${key || "all"}`}
                  onClick={() => updateParam("category", key)}
                  className={`rounded-full px-3.5 py-1.5 text-sm font-medium min-h-9 transition-colors ${
                    active
                      ? "bg-cta-primary text-[var(--text-on-cta)] border border-cta-primary"
                      : "bg-bg-muted border border-border-subtle text-text-primary hover:border-cta-primary"
                  }`}
                  aria-pressed={active}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="search-filters__chips">
            <div className="flex items-center gap-2 min-w-[150px]">
              <span className="search-filters__chip-label !min-w-0">{t("listingDetail.amenities")}</span>
              {selectedAmenities.length > 0 && (
                <>
                  <span className="inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-cta-primary px-1.5 text-[10px] font-bold text-[var(--text-on-cta)]">
                    {selectedAmenities.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateParam("amenities", "")}
                    className="text-xs font-medium text-cta-primary hover:underline whitespace-nowrap"
                  >
                    {t("searchPage.clearAll")}
                  </button>
                </>
              )}
            </div>
            {["AC", "Parking", "Pool", "WiFi", "Pet-friendly", "Balcony"].map((amenity) => (
              <button
                key={amenity}
                type="button"
                onClick={() => toggleAmenity(amenity)}
                className={`rounded-full px-3 py-1.5 text-sm font-medium min-h-9 ${
                  selectedAmenities.includes(amenity)
                    ? "bg-cta-primary text-[var(--text-on-cta)] border border-cta-primary"
                    : "bg-bg-muted border border-border-subtle text-text-primary hover:border-cta-primary"
                }`}
              >
                {amenity}
              </button>
            ))}
          </div>

          {listings.some((u) => isHostelDormType(u.accommodationType, u.quantity, u.isDorm)) && (
            <div className="search-filters__chips" data-testid="search-dorm-bunk-filters">
              <span className="search-filters__chip-label">{t("searchPage.dormBunk")}</span>
              {Object.entries(DORM_BUNK_LABELS).map(([code, label]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => toggleAmenity(code)}
                  data-testid={`search-filter-dorm-${code}`}
                  aria-pressed={selectedAmenities.includes(code)}
                  className={`rounded-full px-3 py-1.5 text-sm font-medium min-h-9 ${
                    selectedAmenities.includes(code)
                      ? "bg-cta-primary text-[var(--text-on-cta)] border border-cta-primary"
                      : "bg-bg-muted border border-border-subtle text-text-primary hover:border-cta-primary"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          <div className="search-filters__chips" data-testid="search-accessibility-filters">
            <span className="search-filters__chip-label">{t("searchPage.accessibilityNeeds")}</span>
            {ACCESSIBILITY_CHIP_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => toggleAmenity(key)}
                data-testid={`search-filter-accessibility-${key}`}
                aria-pressed={selectedAmenities.includes(key)}
                className={`rounded-full px-3 py-1.5 text-sm font-medium min-h-9 ${
                  selectedAmenities.includes(key)
                    ? "bg-cta-primary text-[var(--text-on-cta)] border border-cta-primary"
                    : "bg-bg-muted border border-border-subtle text-text-primary hover:border-cta-primary"
                }`}
              >
                {ACCESSIBILITY_CHIP_LABELS[key] ?? key}
              </button>
            ))}
          </div>
          <p className="text-xs text-text-muted">
            {t("searchPage.hostDeclaredFeaturesNote")}
          </p>

          <div className="search-filters__chips">
            <span className="search-filters__chip-label">{t("searchPage.digitalNomad")}</span>
            {(
              [
                { param: "nomadWifi", active: nomadWifi, icon: Wifi, text: "WiFi 50+ Mbps" },
                { param: "nomadWorkspace", active: nomadWorkspace, icon: Briefcase, text: "Workspace" },
                { param: "longStay", active: longStay, icon: CalendarDays, text: "7+ nights" },
                { param: "monthlyStay", active: monthlyStay, icon: CalendarRange, text: "30+ nights" },
              ] as const
            ).map(({ param, active, icon: Icon, text }) => (
              <button
                key={param}
                type="button"
                onClick={() => updateParam(param, active ? "" : "true")}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium min-h-9 ${
                  active
                    ? "bg-emerald-600 text-white border border-emerald-600"
                    : "bg-bg-muted border border-border-subtle text-text-primary hover:border-emerald-500"
                }`}
                aria-pressed={active}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>{text}</span>
              </button>
            ))}
          </div>
            </div>
          </details></aside>
          <div className="search-results-workspace">
        <div ref={setCountSlot} className="search-count-slot empty:hidden" />
        {/* TASK-1457: list/map toggle · TASK-1714: sort */}
        <div className="search-results-controls flex flex-wrap items-center justify-between gap-3">
          <div
            className="inline-flex rounded-xl border border-border-subtle bg-bg-surface p-1 shadow-sm"
            role="group"
            aria-label={t("r5.search.resultLayout")}
          >
            <button
              type="button"
              aria-pressed={!mapView}
              onClick={() => updateParam("view", "")}
              className={`min-h-[44px] sm:min-h-[36px] rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                !mapView ? "bg-cta-primary text-[var(--text-on-cta)]" : "text-text-primary hover:bg-bg-muted"
              }`}
              data-testid="search-view-list"
            >
              {t("searchPage.list")}
            </button>
            <button
              type="button"
              aria-pressed={mapView}
              onClick={() => updateParam("view", "map")}
              className={`min-h-[44px] sm:min-h-[36px] rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                mapView ? "bg-cta-primary text-[var(--text-on-cta)]" : "text-text-primary hover:bg-bg-muted"
              }`}
              data-testid="search-view-map"
            >
              {t("searchPage.map")}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-sm text-text-muted" htmlFor="sort-by">{t("searchPage.sort")}</label>
            <select
              id="sort-by"
              data-testid="marketplace-sort-select"
              aria-label={t("marketplace.sortListings")}
              value={sortBy}
              onChange={(e) => updateParam("sortBy", e.target.value === "recommended" ? "" : e.target.value)}
              className="rounded-lg border border-border-subtle bg-bg-surface px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-cta-primary cursor-pointer"
            >
              <option value="recommended" title={t("r5.search.sortedBySuggested", { brand: getTenantBrandName() })}>{t("marketplace.sortRecommended")}</option>
              <option value="price_asc">{t("marketplace.sortPriceAsc")}</option>
              <option value="price_desc">{t("marketplace.sortPriceDesc")}</option>
              <option value="rating_desc">{t("searchPage.topRated")}</option>
              <option value="newest">{t("searchPage.newest")}</option>
            </select>
          </div>
        </div>

        {/* GUEST-200/208: the ranking explained beside "Recommended". Matches RankingScoreService and sizedForPartyFirst. */}
        {/* Proposal P5: on phones the heading is a 44 px row and the same words open under it. */}
        {isMarketplaceSearch && sortBy === "recommended" && (isPhone ? (
          <div className="text-xs leading-4 text-text-muted" data-testid="search-ranking-explained">
            <button
              type="button"
              className="flex min-h-11 w-full items-center justify-between gap-2 text-left"
              aria-expanded={rankingOpen}
              aria-controls="search-ranking-body"
              onClick={() => setRankingOpen((open) => !open)}
            >
              <strong>{t("marketplaceLegal.rankingTitle")}</strong>
              <ChevronDown className={`h-4 w-4 shrink-0 ${rankingOpen ? "rotate-180" : ""}`} aria-hidden="true" />
            </button>
            {/* The paid-placement disclosure never folds; open, the paragraph reads as on a laptop. */}
            <p id="search-ranking-body" hidden={!rankingOpen && !paidPlacementOn}>
              <span hidden={!rankingOpen}>{t("marketplaceLegal.rankingBody")}</span>
              {paidPlacementOn && <> {t("marketplaceLegal.rankingPaid")}</>}
            </p>
          </div>
        ) : (
          <p className="text-xs max-sm:leading-4 text-text-muted" data-testid="search-ranking-explained">
            <strong>{t("marketplaceLegal.rankingTitle")}:</strong> {t("marketplaceLegal.rankingBody")}
            {paidPlacementOn && <> {t("marketplaceLegal.rankingPaid")}</>}
          </p>
        ))}

        {/* TASK-1708: Direct booking discount nudge — shows for direct traffic only */}
        {/* Proposal P15: on phones the banner is drawn in the slot after the first home. */}
        {onPhone(bannerSlot, <DirectDiscountBanner />)}

        {/* TASK-1648: directional GPU shimmer skeleton while resolving date-based availability */}
        {explicitDateSearch && !hasInvalidDates && dateAvailLoading && !mapView && (
          <section
            className="space-y-4"
            data-testid="search-date-availability-skeleton"
            aria-busy="true"
            aria-label={t("r5.search.checkingAvailability")}
          >
            <span className="sr-only">
              {t("searchPage.checkingAvailability")} — {t("searchPage.findingHomes")}
            </span>
            <LoadingState kind="skeleton-card" count={4} message={t("searchPage.checkingAvailability")} />
          </section>
        )}

        {/* TASK-1867: only show banner on a real fetch error, not when API returns 0 listings */}
        {showingSampleListings && (
          <div
            className="flex items-center gap-3 rounded-xl border border-border-subtle bg-bg-muted/60 px-4 py-3 text-sm text-text-secondary"
            data-testid="search-sample-listings-banner"
          >
            {t("searchPage.showingSampleHomesRefresh")}
          </div>
        )}

        {dateAvailCheckFailed && (
          <div
            className="flex items-center gap-3 rounded-xl border border-support-warning/40 bg-support-warning/10 px-4 py-3 text-support-warning"
            data-testid="search-date-availability-failed"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
            <span>
              {t("searchPage.couldNotVerifyAvailability")}
            </span>
          </div>
        )}

        {showTonightProbeBanner && (
          <div
            className="flex items-center gap-3 rounded-xl border border-border-subtle bg-bg-surface px-4 py-3 text-text-secondary"
            data-testid="search-tonight-probe-loading"
            aria-live="polite"
          >
            <div className="h-5 w-5 shrink-0 rounded-full border-2 border-border-subtle border-t-cta-primary animate-spin" aria-hidden />
            <span>{t("searchPage.checkingTonightAvailability")}</span>
          </div>
        )}

        {!isLoading && apiError && listings.length > 0 && (
          <div data-testid="search-load-error" className="mb-2">
            <ErrorBanner
              severity="warning"
              message={`Live listing refresh failed. Showing cached results — call +91-${CONTACT.business.phone} to confirm before booking.`}
              onRetry={() => setRetryCount((n) => n + 1)}
            />
          </div>
        )}

        {hasInvalidDates && (
          <div className="rounded-xl border border-support-error/40 bg-support-error/10 px-4 py-3 text-support-error">
            {t("searchPage.checkoutAfterCheckinError")}
          </div>
        )}

        {showErrorState && !mapView && (
          <div data-testid="search-load-error" className="mb-6">
            <ErrorBanner
              message={`We couldn't load ${unitNoun.marketingPlural}. Check your connection and try again.`}
              onRetry={() => setRetryCount((n) => n + 1)}
            />
          </div>
        )}

        {showEmptyState && !mapView && (
          <div className="flex flex-col gap-8">
            <div
              className="search-empty-recovery rounded-2xl border border-border-subtle bg-bg-surface px-4 py-8 text-center shadow-sm sm:px-8"
              data-testid="search-empty-state"
            >
              {isMarketplaceSearch && !hideAtlasBranding && (
                <div className="mx-auto mb-6 flex max-w-xs justify-center" aria-hidden>
                  {tenant?.logoUrl ? (
                    <img
                      src={tenant.logoUrl}
                      alt=""
                      className="h-20 w-auto max-w-full object-contain opacity-90"
                      loading="lazy"
                      decoding="async"
                      width={300}
                      height={80}
                    />
                  ) : (
                    <img
                      src="/images/static-map-preview.svg"
                      alt=""
                      className="h-28 w-auto max-w-full object-contain opacity-90"
                      loading="lazy"
                      decoding="async"
                      width={300}
                      height={112}
                    />
                  )}
                </div>
              )}
              <h2 className="text-xl font-bold text-text-primary sm:text-2xl">{isMarketplaceSearch ? `No ${unitNoun.marketingPlural} match your filters` : t("searchPage.noStaysAvailable")}</h2>
              {partyTooBigLine && (
                <p className="mx-auto mt-3 max-w-lg font-medium text-text-primary" data-testid="search-party-too-big">
                  {partyTooBigLine}
                  {!isMarketplaceSearch && hasHostContact() && getWhatsAppLink() && (
                    <>
                      {" "}
                      <a href={getWhatsAppLink()} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                        {t("guestCounts.messageTheHost")}
                      </a>
                    </>
                  )}
                </p>
              )}
              <p className="mx-auto mt-3 max-w-lg text-text-muted">
                {t("searchPage.tryAdjustingFilters")}
              </p>
              <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row sm:flex-wrap">
                {!isMarketplaceSearch && (
                  <button type="button" onClick={focusSearchDates} data-testid="search-empty-change-dates"
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-cta-primary px-5 py-3 text-sm font-semibold text-[var(--text-on-cta)] hover:bg-cta-secondary">
                    {t("searchPage.changeDates")}
                  </button>
                )}
                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={isMarketplaceSearch ? clearFilters : clearOptionalFilters}
                    className="inline-flex min-h-[44px] w-full max-w-xs items-center justify-center rounded-xl bg-cta-primary px-5 py-3 text-sm font-semibold text-[var(--text-on-cta)] shadow hover:bg-cta-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cta-secondary sm:w-auto"
                    data-testid="search-empty-clear-filters"
                  >
                    {t("searchPage.clearFilters")}
                  </button>
                ) : null}
                <Link
                  to="/search"
                  className={`inline-flex min-h-[44px] w-full max-w-xs items-center justify-center rounded-xl border border-border-subtle px-5 py-3 text-sm font-semibold text-text-primary shadow-sm hover:bg-bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cta-secondary sm:w-auto ${hasActiveFilters ? "" : "bg-cta-primary text-[var(--text-on-cta)] border-transparent hover:bg-cta-secondary"}`}
                  data-testid="search-empty-browse-all"
                >
                  {isMarketplaceSearch ? t("searchPage.browseAllApartments") : t("searchPage.browseAllStays")}
                </Link>
              </div>
              {!isMarketplaceSearch && getTelLink() && (
                <p className="mt-4 text-sm text-text-muted">
                  {t("stayPage.needHelp")} <a href={getTelLink()} className="font-semibold underline underline-offset-4">{t("searchPage.callBrandPhone", { brand: getTenantBrandName(), phone: formatDisplayNumber() })}</a>
                </p>
              )}
              {!isMarketplaceSearch && checkInParam && checkOutParam && !hasInvalidDates && (
                <WaitlistSignupForm
                  checkinDate={checkInParam}
                  checkoutDate={checkOutParam}
                  guestsCount={Number(guestsParam) || 2}
                  roomsRequested={1}
                />
              )}
            </div>

            {emptyStateSuggestions.length > 0 && (
              <section
                className="space-y-4"
                data-testid="search-empty-suggestions"
                aria-label={t("searchPage.youMightAlsoLike")}
              >
                <h3 className="text-lg font-semibold text-text-primary">{t("searchPage.youMightAlsoLike")}</h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  {emptyStateSuggestions.map((unit) => (
                    <article
                      key={`suggest-${unit.id}`}
                      className="flex flex-col overflow-hidden rounded-2xl border border-border-subtle bg-bg-surface shadow-sm"
                      data-testid="search-empty-suggestion-card"
                    >
                      <div className="h-36 w-full overflow-hidden bg-bg-muted">
                        <OptimizedImage
                          src={unit.imageUrl?.trim() ? unit.imageUrl : getPropertyDesignImage(unit.numericId)}
                          alt={unit.title ?? t("r5.search.propertyListing")}
                          className="h-full w-full object-cover"
                          wrapperClassName="h-full"
                          sizes="(max-width: 640px) 100vw, 33vw"
                        />
                      </div>
                      <div className="flex flex-1 flex-col gap-2 p-4">
                        <h4 className="line-clamp-2 text-base font-semibold text-text-primary">{unit.title}</h4>
                        <p className="text-sm text-text-muted">{unit.location}</p>
                        {(() => {
                          const stayQuote = stayDisplayFor(unit.numericId);
                          const suggestBreakdown = getDailyListingPricing(unit.numericId);
                          const suggestDisplayedPrice = stayQuote
                            ? stayQuote.realNightly
                            : (suggestBreakdown?.actualPrice ?? 0) > 0 ? suggestBreakdown!.actualPrice : unit.pricePerNight;
                          // TASK-7543: GST slab is selected off the CHARGED (discounted) per-night
                          // rate, matching the server — see accommodationGstSlabPercentForChargedRate's
                          // doc comment. `suggestDisplayedPrice` is already that charged value, so the
                          // default (no override) banding basis is correct here.
                          return (
                            <>
                              <div className="flex items-baseline gap-2">
                                {mayShowStruckPrice() && stayQuote?.standardNightly != null && stayQuote.savingsPercent > 0 && (
                                  <span className="text-sm text-text-muted line-through">
                                    {formatDisplayCurrency(stayQuote.standardNightly)}
                                  </span>
                                )}
                                <p className="text-lg font-bold text-text-primary">
                                  {formatDisplayCurrency(suggestDisplayedPrice)}
                                  <span className="text-sm font-normal text-text-muted"> / night</span>
                                </p>
                              </div>
                              {/* TASK-10299183: when searched dates exist, show the calculated all-in total */}
                              {stayQuote ? (
                                <p className="text-xs text-text-muted" data-testid="search-suggestion-total">
                                  {allInTotalLabel(formatDisplayCurrency(stayQuote.total), stayQuote.nights)}
                                </p>
                              ) : (
                                <p className="text-xs text-text-muted">
                                  {formatEstTotalInclGst(
                                    suggestDisplayedPrice,
                                    estimateNights,
                                    formatDisplayCurrency,
                                    processingFeePercent,
                                    unit.isGstRegistered,
                                  )}
                                </p>
                              )}
                            </>
                          );
                        })()}
                        {/* TASK-10299183: Online checkout availability chip on suggestion card */}
                        {(!isMessageHostOnly(unit.messageHostOnly) && (isMarketplaceSearch ? unit.onlinePaymentsAvailable === true : unit.onlinePaymentsAvailable !== false && hasOnlinePaymentRail(getTenantContext()))) && (
                          <span
                            className="w-fit inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 border border-emerald-200"
                            data-testid="search-suggestion-online-payment-chip"
                          >
                            {t("searchPage.onlineCheckout")}
                          </span>
                        )}
                        <Link
                          to={appendQuerySuffix(unit.canonicalPath, querySuffix)}
                          className="mt-auto inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--cta-primary-hover)] px-4 py-2 text-sm font-semibold text-[var(--text-on-cta)] hover:bg-[var(--cta-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cta-secondary"
                        >
                          {`View ${unitNoun.singular}`}
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {isLoading && loadingTimeoutReached && (
          <div
            className="mb-4 flex items-center gap-3 rounded-xl border border-border-subtle bg-bg-muted/60 px-4 py-3 text-sm text-text-secondary"
            data-testid="search-still-loading-banner"
            role="status"
          >
            {t("searchPage.stillLoadingLiveHomes")}
          </div>
        )}

        {isLoading && (
          <section
            data-testid="search-skeleton"
            aria-busy="true"
            aria-label={t("r5.search.loadingResults")}
          >
            <LoadingState kind="skeleton-card" count={8} />
          </section>
        )}

        {!isLoading && !(explicitDateSearch && dateAvailLoading) && !hasInvalidDates && mapView && (
          <div className="flex flex-col gap-3">
            <div className="relative">
              {showErrorState && (
                <div data-testid="search-load-error" className="absolute inset-x-0 top-4 z-10 mx-auto w-fit max-w-sm px-4">
                  <ErrorBanner
                    message={`We couldn't load ${unitNoun.marketingPlural}. Try again.`}
                    onRetry={() => setRetryCount((n) => n + 1)}
                  />
                </div>
              )}
              {showEmptyState && (
                <div className="absolute inset-x-0 top-4 z-10 mx-auto w-fit rounded-xl border border-border-subtle bg-bg-surface/95 px-4 py-3 text-sm text-text-secondary shadow-md text-center">
                  {t("searchPage.noMatchesInArea")}
                </div>
              )}
              <Suspense
                fallback={
                  <div
                    className="flex min-h-[50vh] items-center justify-center rounded-2xl border border-border-subtle bg-bg-surface text-text-muted"
                    data-testid="search-map-suspense"
                  >
                    {t("searchPage.loadingMap")}
                  </div>
                }
              >
                <SearchResultsMap
                  units={mapUnits}
                  formatPrice={formatDisplayCurrency}
                  querySuffix={querySuffix}
                  approximatePinHint={approximatePinHint}
                />
              </Suspense>
            </div>
            {/* TASK-1457: quick-scroll listing strip on small screens (map is primary). */}
            <div
              className="flex gap-3 overflow-x-auto pb-1 md:hidden"
              data-testid="search-map-mobile-strip"
              aria-label={t("r5.search.matchingHomes")}
            >
              {sortedUnits.slice(0, 16).map((unit) => (
                <Link
                  key={`map-strip-${unit.id}`}
                  to={appendQuerySuffix(unit.canonicalPath, querySuffix)}
                  className="flex w-32 shrink-0 flex-col gap-1 rounded-xl border border-border-subtle bg-bg-surface p-2 shadow-sm"
                >
                  <div className="h-16 w-full overflow-hidden rounded-lg bg-bg-muted">
                    <OptimizedImage
                      src={unit.imageUrl?.trim() ? unit.imageUrl : getPropertyDesignImage(unit.numericId)}
                      alt={unit.title ?? t('sweep.listing2')}
                      className="h-full w-full object-cover"
                      wrapperClassName="h-full"
                      sizes="128px"
                    />
                  </div>
                  {/* TASK-2574: text-sm for readability on 360px Android */}
                  <p className="line-clamp-2 text-sm font-medium text-text-primary">{unit.title}</p>
                  {/* TASK-5199: use same displayedPrice as list cards (not raw base rate) */}
                  <p className="text-xs font-semibold text-cta-primary">
                    {formatDisplayCurrency(
                      (getDailyListingPricing(unit.numericId)?.actualPrice ?? 0) > 0
                        ? getDailyListingPricing(unit.numericId)!.actualPrice
                        : unit.pricePerNight,
                    )}
                  </p>
                </Link>
              ))}
            </div>
          </div>
        )}

        {imageSearchMode && imageSearchListings !== null ? (
          <p className="text-sm text-text-muted mb-4" data-testid="image-search-results-banner">
            {t("searchPage.foundSimilarListings", { count: imageSearchListings.length })}
          </p>
        ) : null}

        {showingSampleListings && (
          <div
            className="mb-4 flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
            data-testid="search-static-fallback-banner"
            role="status"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
            <span>{t("searchPage.showingSampleHomesLoading")}</span>
          </div>
        )}

        {showDateAvailabilitySkeleton && (
          <section
            className="space-y-4"
            data-testid="search-date-availability-skeleton"
            aria-busy="true"
            aria-label={t("r5.search.checkingAvailability")}
          >
            <span className="sr-only">
              {t("searchPage.checkingAvailability")} — {t("searchPage.findingHomes")}
            </span>
            <LoadingState kind="skeleton-card" count={4} message={t("searchPage.checkingAvailability")} />
          </section>
        )}

        {!isLoading && !showDateAvailabilitySkeleton && !showEmptyState && !showErrorState && !hasInvalidDates && !mapView && (
          <section
            className="search-results-grid"
            data-testid="guest-search-results"
            aria-live="polite"
            aria-label={t("r5.search.apartmentsMatch", { count: filteredUnits.length })}
          >
            {visibleUnits.map((unit) => {
              const amenityLabels = unit.amenities
                .map((amenity, index) => {
                  const code = amenity.amenities_icon?.trim();
                  if (!code) return null;
                  const label = resolveAmenityLabel(code);
                  return label ? { key: `${unit.id}-amenity-${index}`, label } : null;
                })
                .filter((x): x is { key: string; label: string } => Boolean(x))
                .slice(0, 4);
              const dailyBreakdown = getDailyListingPricing(unit.numericId);
              // GUEST-034: with dates searched the card shows the quote for those dates and guests.
              const stayQuote = stayDisplayFor(unit.numericId);
              // TASK-10299109: per-bed wording only for a listing that really sells beds (accommodationType), not for every room of a Hostel property.
              const isHostel = isHostelDormType(unit.accommodationType, unit.quantity, unit.isDorm);
              const stayPriceLoading = Boolean(quoteStay) && stayPrices.get(unit.numericId)?.status !== "ready"
                && stayPrices.get(unit.numericId)?.status !== "unavailable";
              const displayedPrice = stayQuote
                ? stayQuote.realNightly
                : (dailyBreakdown?.actualPrice ?? 0) > 0 ? dailyBreakdown!.actualPrice : unit.pricePerNight;
              // TASK-7543: GST slab is selected off the CHARGED (discounted) rate, matching the
              // server — see accommodationGstSlabPercentForChargedRate's doc comment.
              // `displayedPrice` is already that charged value, so the default (no override)
              // banding basis below is correct.

              const ratingChip = (unit.reviewCount ?? 0) > 0 && unit.rating != null && unit.rating >= 4 && (
                <span className="mt-1.5 max-sm:mt-0 inline-flex items-center gap-1 rounded-full bg-yellow-50 border border-yellow-200 px-2 py-0.5 text-xs font-semibold text-yellow-800">
                  <span aria-hidden>★</span>
                  <span>{unit.rating.toFixed(1)}</span>
                  <span className="font-normal">({(unit.reviewCount ?? 0).toLocaleString()})</span>
                </span>
              );
              const ownerShareBadge = (
                <OwnerShareBadge className="self-start max-sm:self-center" processingFeePercent={isMessageHostOnly(unit.messageHostOnly) ? 0 : undefined} paidOnAtlastays={isPaidOnAtlastays(unit.paymentCollectedBy)} />
              );

              return (
              <Fragment key={unit.id}>
              <article data-testid="guest-listing-card" className="search-card">
                <div className="search-card__media">
                  <OptimizedImage
                    src={unit.imageUrl?.trim() ? unit.imageUrl : getPropertyDesignImage(unit.numericId)}
                    fallbackSrcs={[getPropertyDesignImage(unit.numericId)]}
                    alt={unit.title ?? t("r5.search.propertyListing")}
                    className="block h-full w-full object-cover"
                    wrapperClassName="h-full w-full"
                    sizes="(max-width: 640px) 100vw, 50vw"
                    // [img-opt-6] CLS fix (2026-09-26): `.search-card__media` already reserves a
                    // fixed 12.5rem height via CSS (search-page.css), but the <img> itself carried
                    // no width/height attributes and no aspect-ratio, so browsers that compute CLS
                    // from the <img> box directly still counted it as shift-prone. This is exactly
                    // the img-opt-6 check's own heuristic. Explicit intrinsic width/height below are
                    // a display ratio hint only -- `h-full w-full object-cover` on both this element
                    // and OptimizedImage's wrapper div still fully control the actual rendered box,
                    // so this cannot change layout, only how early the browser reserves space for it.
                    width={400}
                    height={200}
                  />
                </div>
                <div className="search-card__body">
                  <div className="min-h-6 max-sm:min-h-0 max-sm:empty:hidden" data-testid="search-listing-availability-slot">
                    {explicitDateSearch ? (
                      dateAvailLoading ? (
                        <span className="inline-block h-5 w-16 rounded-full bg-bg-muted" aria-hidden />
                      ) : (dateAvailableIds !== null || isMarketplaceSearch) ? (
                        <span
                          className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold bg-emerald-100 text-emerald-800"
                          data-testid="search-listing-availability-chip"
                        >
                          {t("bookingWidget.available")}
                        </span>
                      ) : null
                    ) : (() => {
                      const chip = availabilityChip(availabilityById[unit.numericId], t);
                      return chip ? (
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${chip.className}`}
                          data-testid="search-listing-availability-chip"
                        >
                          {chip.label}
                        </span>
                      ) : !availabilityFetchDone ? (
                        <span className="inline-block h-5 w-16 rounded-full bg-bg-muted" aria-hidden />
                      ) : null;
                    })()}
                  </div>

                  <div className="search-card__title-row">
                    <div className="min-w-0">
                      <h2 className="search-card__title">{unit.title}</h2>
                      {!isPhone && ratingChip}
                    </div>
                    <span className="search-card__loc" title={unit.location}>{unit.location}</span>
                    {isPhone && (
                      <div className="col-span-2 flex flex-wrap items-center gap-2 empty:hidden">
                        {ratingChip}
                        {ownerShareBadge}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5 max-sm:empty:hidden">
                    {unit.wifiSpeedMbps && unit.wifiSpeedMbps >= 25 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-700">
                        <Wifi className="h-3 w-3" /> {t("searchPage.wifiSpeedMbps", { speed: unit.wifiSpeedMbps })}
                      </span>
                    )}
                    {unit.hasCoworkingDesk && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">
                        <Briefcase className="h-3 w-3" /> {t("searchPage.desk")}
                      </span>
                    )}
                    {unit.hasVerifiedPhotos && (
                      <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700">
                        {t("marketplace.verifiedPhotos")}
                      </span>
                    )}
                    {unit.isGuestReadyHost && (
                      <GuestReadyHostBadge earned badge={unit.engagementBadge} compact />
                    )}
                    {unit.isGstRegistered && (
                      <span className="inline-flex items-center rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 border border-blue-200">
                        GST
                      </span>
                    )}
                    {/* TASK-10299183: Payment gateway / online checkout availability flag */}
                    {(!isMessageHostOnly(unit.messageHostOnly) && (isMarketplaceSearch ? unit.onlinePaymentsAvailable === true : unit.onlinePaymentsAvailable !== false && hasOnlinePaymentRail(getTenantContext()))) && (
                      <span
                        className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 border border-emerald-200"
                        data-testid="search-listing-online-payment-chip"
                      >
                        {t("searchPage.onlineCheckout")}
                      </span>
                    )}
                  </div>

                  {isSmallParty(guests) && (isGroupHome(unit) || unit.hasSmallPartyPricing) && (
                    <div className="text-xs text-text-muted" data-testid="guest-listing-group-hint">
                      <p style={{ margin: 0 }}>
                        {unit.hasSmallPartyPricing
                          ? "Special rate available for 1-2 guests"
                          : `Best for groups of 4–${unit.maxGuests}`}
                      </p>
                      {smallHomesFrom != null && !unit.hasSmallPartyPricing && (
                        <button
                          type="button"
                          className="underline font-semibold"
                          data-testid="guest-listing-small-homes-link"
                          onClick={() => updateParam("sortBy", "price_asc")}
                        >
                          {t("searchPage.seeHomesForTwoFrom", { price: formatDisplayCurrency(smallHomesFrom) })}
                        </button>
                      )}
                    </div>
                  )}

                  {!isPhone && ownerShareBadge}

                  {amenityLabels.length > 0 ? (
                    <ul className="search-card__amenities">
                      {amenityLabels.map((a) => (
                        <li key={a.key}>{a.label}</li>
                      ))}
                    </ul>
                  ) : (
                    null
                  )}

                  {isHostel && Object.entries(DORM_BUNK_LABELS).some(([code]) => hasAmenity(unit, code)) && (
                    <ul className="flex flex-wrap gap-1 mb-2" data-testid="dorm-bunk-pills">
                      {Object.entries(DORM_BUNK_LABELS)
                        .filter(([code]) => hasAmenity(unit, code))
                        .map(([code, label]) => (
                          <li key={code} className="rounded-md border border-border-subtle bg-bg-muted px-2 py-0.5 text-xs text-text-primary">
                            {label}
                          </li>
                        ))}
                    </ul>
                  )}

                  <div className="search-card__foot">
                    <div className="search-card__price">
                      {isHostel && (
                        <span
                          className="inline-flex items-center rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-xs font-semibold text-indigo-700 mb-1"
                          data-testid="hostel-per-bed-indicator"
                        >
                          {t("marketplace.startingPerBed")}
                        </span>
                      )}
                      {quoteStay ? (
                        stayPriceLoading ? (
                          <span className="inline-block h-12 w-28 rounded bg-bg-muted" data-testid="guest-listing-price-loading" aria-hidden />
                        ) : stayQuote ? (
                          <>
                            {stayQuote.appliedPromotionLabel && stayQuote.savingsPercent > 0 && promoBadgeLabel(stayQuote.appliedPromotionLabel, stayQuote.standardNightly ?? 0, stayQuote.realNightly) && (
                              <span
                                className="mb-1 inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800"
                                data-testid="guest-listing-deal-badge"
                              >
                                {promoBadgeLabel(stayQuote.appliedPromotionLabel, stayQuote.standardNightly ?? 0, stayQuote.realNightly)}
                              </span>
                            )}
                            {stayQuote.standardNightly != null && stayQuote.savingsPercent > 0 && (
                              <p className="text-xs" data-testid="guest-listing-direct-saving" style={{ margin: 0 }}>
                                {mayShowStruckPrice() && (
                                  <>
                                    <span className="sr-only">{t("marketplace.standardPrice")} </span>
                                    <span style={{ textDecoration: 'line-through', color: 'var(--text-muted, #6b5a55)' }}>
                                      {formatDisplayCurrency(stayQuote.standardNightly)}
                                    </span>{' '}
                                  </>
                                )}
                                {mayShowStruckPrice() && (
                                <span style={{ fontWeight: 600, color: '#b8472f' }}>
                                  {directSavingsLabel(stayQuote.savingsPercent)}
                                </span>
                                )}
                              </p>
                            )}
                            <p className="search-card__price-amt" data-testid="guest-listing-nightly-price">
                              {formatDisplayCurrency(stayQuote.realNightly)}
                            </p>
                            {isConverted && (
                              <p className="mt-0.5 text-xs text-text-muted">{t("favorites.amountOnPayment", { amount: formatINR(stayQuote.realNightly) })}</p>
                            )}
                            <p className="mt-0.5 text-sm text-text-muted" data-testid="guest-listing-unit-label">
                              {isHostel ? t("searchPage.perBedNight") : t("listingDetail.perNight")}
                            </p>
                            <p className="text-xs text-text-muted" data-testid="guest-listing-stay-total">
                              {allInTotalLabel(formatDisplayCurrency(stayQuote.total), stayQuote.nights)}
                            </p>
                          </>
                        ) : (
                          <p className="text-sm text-text-muted" data-testid="guest-listing-price-unavailable">
                            {t("searchPage.openToSeePriceForDates")}
                          </p>
                        )
                      ) : (
                      <>
                      {/* Founder ruling 2026-10-21: show the direct-booking saving next to the real price —
                          the daily-summary row is built from the checkout quote. */}
                      {dailyBreakdown &&
                        (dailyBreakdown.originalNightlyRate ?? dailyBreakdown.baseAmount) > dailyBreakdown.actualPrice &&
                        dailyBreakdown.actualPrice > 0 && (
                        <>
                          {dailyBreakdown.appliedPromotionLabel && (
                            <span
                              className="mb-1 inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800"
                              data-testid="guest-listing-deal-badge"
                            >
                              {promoBadgeLabel(
                                dailyBreakdown.appliedPromotionLabel,
                                dailyBreakdown.originalNightlyRate ?? dailyBreakdown.baseAmount,
                                dailyBreakdown.actualPrice,
                              )}
                            </span>
                          )}
                          <p className="text-xs" data-testid="guest-listing-direct-saving" style={{ margin: 0 }}>
                            {mayShowStruckPrice() && (
                              <>
                                <span className="sr-only">{t("marketplace.standardPrice")} </span>
                                <span style={{ textDecoration: 'line-through', color: 'var(--text-muted, #6b5a55)' }}>
                                  {formatDisplayCurrency(dailyBreakdown.originalNightlyRate ?? dailyBreakdown.baseAmount)}
                                </span>{' '}
                              </>
                            )}
                            {mayShowStruckPrice() && (
                            <span style={{ fontWeight: 600, color: '#b8472f' }}>
                              {directSavingsLabel(
                                Math.round(
                                  (((dailyBreakdown.originalNightlyRate ?? dailyBreakdown.baseAmount) - dailyBreakdown.actualPrice) /
                                    (dailyBreakdown.originalNightlyRate ?? dailyBreakdown.baseAmount)) *
                                    100,
                                ),
                              )}
                            </span>
                            )}
                          </p>
                        </>
                      )}
                      {displayedPrice > 0 ? (
                        <>
                          <p className="search-card__price-amt" data-testid="guest-listing-nightly-price">
                            {formatDisplayCurrency(displayedPrice)}
                          </p>
                          {isConverted && (
                            <p className="mt-0.5 text-xs text-text-muted">{t("favorites.amountOnPayment", { amount: formatINR(displayedPrice) })}</p>
                          )}
                          <p className="mt-0.5 text-sm text-text-muted" data-testid="guest-listing-unit-label">
                            {isHostel ? t("searchPage.perBedNight") : t("listingDetail.perNight")}
                          </p>
                          <p className="text-xs text-text-muted">
                            {formatEstTotalInclGst(displayedPrice, estimateNights, formatDisplayCurrency, processingFeePercent, unit.isGstRegistered)}
                          </p>
                        </>
                      ) : (
                        <p className="text-sm font-medium text-text-muted" data-testid="guest-listing-nightly-price">
                          {t("homeLocations.seePriceForDates")}
                        </p>
                      )}
                      </>
                      )}
                      {longStay && (
                        <LongStayCalculator
                          pricePerNight={unit.pricePerNight}
                          tier1MinNights={unit.losDiscountMinNights}
                          tier1Percent={unit.losDiscountPercent}
                          tier2MinNights={unit.losDiscount2MinNights}
                          tier2Percent={unit.losDiscount2Percent}
                        />
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {!isMarketplaceSearch && (displayedPrice > 0 || unit.pricePerNight > 0) && (
                        <PriceDropAlertControl
                          listingId={unit.numericId}
                          listingName={unit.title}
                          nightlyRateInr={displayedPrice > 0 ? displayedPrice : unit.pricePerNight}
                          maxGuests={unit.maxGuests}
                          initialCheckIn={checkInParam || undefined}
                          initialCheckOut={checkOutParam || undefined}
                          initialGuests={guests ?? undefined}
                        />
                      )}
                      {listings.length >= 2 && (() => {
                        const isCompared = compareIds.includes(unit.numericId);
                        const atCap = !isCompared && compareIds.length >= MAX_COMPARE_LISTINGS;
                        return (
                          <button
                            type="button"
                            data-testid="guest-listing-compare-toggle"
                            aria-pressed={isCompared}
                            disabled={atCap}
                            title={atCap ? t("r5.search.compareUpTo", { max: MAX_COMPARE_LISTINGS }) : undefined}
                            onClick={() => toggleCompareId(unit.numericId)}
                            className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                              isCompared
                                ? 'border-cta-primary bg-cta-primary/10 text-cta-primary'
                                : 'border-border bg-bg-surface text-text-primary hover:bg-bg-muted'
                            } disabled:cursor-not-allowed disabled:opacity-50`}
                          >
                            {isCompared ? 'Comparing ✓' : 'Compare'}
                          </button>
                        );
                      })()}
                      <Link to={appendQuerySuffix(unit.canonicalPath, querySuffix)} className="search-card__cta">
                        {`View ${unitNoun.singular}`}
                      </Link>
                    </div>
                  </div>
                </div>
              </article>
              {isPhone && unit.id === visibleUnits[0].id && <div ref={setBannerSlot} className="empty:hidden" />}
              </Fragment>
              );
            })}
            {hasMore && (
              <div className="col-span-full flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + ITEMS_PER_PAGE)}
                  className="min-h-[44px] w-full max-w-sm rounded-xl bg-cta-primary px-6 py-3 text-base font-semibold text-[var(--text-on-cta)] shadow hover:bg-cta-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cta-secondary sm:w-auto"
                >
                  {t("searchPage.loadMore")}
                </button>
              </div>
            )}
          </section>
        )}
          </div>
        </div>

        {!(explicitDateSearch && !hasInvalidDates && (isLoading || dateAvailLoading)) && (
          <RecentlyViewedStrip
            availableListingIds={confirmedAvailableListingIds}
            availabilityConfirmed={dateAvailConfirmed}
            querySuffix={querySuffix}
          />
        )}
      </div>
      <SearchByImageModal
        isOpen={imageSearchOpen}
        onClose={() => setImageSearchOpen(false)}
        onResults={handleImageSearchResults}
      />
      {listings.length >= 2 && (
        <CompareListingsDrawer
          items={compareIds
            .map((id) => listings.find((l) => l.numericId === id))
            .filter((u): u is NormalizedListing => Boolean(u))
            .map((u): CompareListingItem => {
              const q = stayDisplayFor(u.numericId);
              const allInTotalLabel = q
                ? `${formatDisplayCurrency(q.total)} total`
                : 'Pick dates for price';
              const nightlyRateLabel = q
                ? `${formatDisplayCurrency(q.realNightly)} / night`
                : u.pricePerNight > 0
                  ? `${formatDisplayCurrency(u.pricePerNight)} / night`
                  : undefined;
              const uExt = u as NormalizedListing & {
                bedrooms?: number;
                bathrooms?: number;
                breakfastIncluded?: boolean;
                cancellationTier?: string;
              };
              const bedParts: string[] = [];
              if (uExt.bedrooms && uExt.bedrooms > 0) bedParts.push(`${uExt.bedrooms} ${uExt.bedrooms === 1 ? 'bedroom' : 'bedrooms'}`);
              if (uExt.bathrooms && uExt.bathrooms > 0) bedParts.push(`${uExt.bathrooms} ${uExt.bathrooms === 1 ? 'bath' : 'baths'}`);
              const bedLayoutLabel = bedParts.length > 0 ? bedParts.join(' · ') : `Sleeps ${u.maxGuests}`;
              const amenities = u.amenities
                .map((a) => (a.amenities_icon ? resolveAmenityLabel(a.amenities_icon.trim()) : null))
                .filter((x): x is string => Boolean(x))
                .slice(0, 5);
              const mealPlansLabel = uExt.breakfastIncluded ? 'Breakfast included (CP)' : 'Room only (EP)';
              const cancellationLabel = uExt.cancellationTier
                ? uExt.cancellationTier.charAt(0).toUpperCase() + uExt.cancellationTier.slice(1)
                : 'Standard';
              return {
                id: u.numericId,
                title: u.title,
                imageUrl: u.imageUrl?.trim() ? u.imageUrl : getPropertyDesignImage(u.numericId),
                allInTotalLabel,
                nightlyRateLabel,
                maxGuests: u.maxGuests,
                bedLayoutLabel,
                amenities,
                mealPlansLabel,
                cancellationLabel,
                href: appendQuerySuffix(u.canonicalPath, querySuffix),
              };
            })}
          open={compareOpen}
          onOpen={() => setCompareOpen(true)}
          onClose={() => setCompareOpen(false)}
          onRemove={(id) => {
            setCompareIds((prev) => {
              const next = prev.filter((x) => x !== id);
              if (next.length < 2) setCompareOpen(false);
              return next;
            });
          }}
          onClear={() => {
            setCompareIds([]);
            setCompareOpen(false);
          }}
        />
      )}
      <div className="mx-auto max-w-7xl px-4 pb-8 sm:px-6 lg:px-8">
        <GuestGroupAndQuoteForms
          defaultCity={searchParams.get("city") || searchParams.get("q") || ""}
          defaultCheckIn={checkInParam || ""}
          defaultCheckOut={checkOutParam || ""}
          defaultGuests={guests}
          tenantSlug={getTenantContext()?.slug ?? null}
          showGroupTrigger
          showQuoteTrigger={false}
        />
      </div>
      <div className="mx-auto max-w-7xl px-4 pb-6 sm:px-6 lg:px-8 empty:hidden" data-testid="search-inline-cookie-consent">
        <CookieConsentBanner inline />
      </div>
    </div>
  );
};

export default SearchPage;
