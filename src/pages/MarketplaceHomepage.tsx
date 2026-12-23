import HostIdentityLabel from '@/components/property/HostIdentityLabel';
import { feePercent } from "../utils/paymentFeeCopy";
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { FaHeart, FaRegHeart } from 'react-icons/fa';
import { buildApiUrl } from '@/api/client';
import { fetchAllMarketplacePages } from '@/api/marketplacePaging'; // TASK-1040072
import { recordMarketplaceFunnelEvent } from '@/api/marketplaceFunnel'; // MKT-079
import { formatCurrency } from '@/utils/formatting'; // TASK-1872
import { getFavoriteIds, toggleFavorite } from '@/utils/guestHistory'; // TASK-1873
import {
  createTripWishlist,
  getTripWishlists,
  toggleListingInTripWishlist,
} from '@/utils/tripWishlists'; // MKT-069
import OptimizedImage from '@/components/ui/OptimizedImage'; // TASK-1874
import SkeletonCard from '@/components/apartments/SkeletonCard'; // TASK-1875
import SEO from '@/components/SEO'; // TASK-1876
import MultiPinMap, { type MapBounds, type MapPin, type MapPolygonPoint } from '@/components/map/MultiPinMap'; // TL-PROP
import { SaveSearchModal } from '@/components/marketplace/SaveSearchModal'; // MKT-097
import { useMarketplaceCardPrices, type MarketplaceCardPrice } from '@/hooks/useMarketplaceCardPrices'; // TASK-10298999
import { sizedForPartyFirst } from '@/utils/smallParty'; // GUEST-033
import { allInTotalLabel, directSavingsLabel } from '@/utils/directBookingPrice';
import AirbnbSearchBar from '@/components/marketplace/airbnbSearch/AirbnbSearchBar';
import { AboutCurrencySelect, AboutPrice, useAboutCurrency, type About } from '@/components/marketplace/AboutCurrency'; // MKT-106
import VerifiedLocationBadge from '@/components/marketplace/VerifiedLocationBadge';
import NaturalLanguageFilterChips from '@/components/marketplace/NaturalLanguageFilterChips';
import { computeHaversineKm, formatDistanceLabel } from '@/components/marketplace/airbnbSearch/destinationData';
import ExploreDestinationsStrip from '@/components/marketplace/ExploreDestinationsStrip'; // MKT-034
import { buildHomeUnitPath, getPropertySlug } from '@/utils/navigation';
import { getListingDisplayName } from '@/lib/listingDisplayName';
import { sanitizeGuestImageUrl } from '@/utils/guestImageUrl';
import { enrichMarketplaceCoverItems } from '@/utils/marketplaceListingCover';
import ReviewSummary from '@/components/ReviewSummary'; // TASK-4511
import OwnerShareBadge from '@/components/OwnerShareBadge'; // TASK-4511
import { isMessageHostOnly } from '@/tenant/messageHost';
import AmenityFilterPills, { type PaymentTimingFilter } from '@/components/marketplace/AmenityFilterPills';
import PriceRangeHistogram, {
  buildFallbackPriceHistogram,
  type PriceHistogramDto,
} from '@/components/marketplace/PriceRangeHistogram';
import {
  CompareStaysDrawer,
  MAX_COMPARE_STAYS,
  type CompareStayItem,
} from '@/components/marketplace/CompareStaysDrawer';
import { TopHostBadge, type TopHostStatsDto } from '@/components/marketplace/TopHostBadge';
import SplitStayPairCard from '@/components/marketplace/SplitStayPairCard';
import {
  buildClientSplitStayPairs,
  type SplitStayPairDto,
} from '@/utils/splitStayPairing';
import {
  formatMatchedWindowBadge,
  parseFlexDays,
  parseFlexLength,
  parseFlexMonths,
} from '@/utils/flexibleSearch';
import {
  countMarketplaceStayNights,
  getMonthlyStayDateRange,
  getTonightDateRange,
  isMonthlyStayWindow,
  isTonightDateRange,
} from '@/utils/marketplaceDiscoveryPills'; // MKT-140
import {
  buildShortlistShareUrl,
  buildShortlistWhatsAppUrl,
} from '@/utils/marketplaceShortlistShare'; // MKT-141
import {
  loadRecentFilterPrefs,
  MARKETPLACE_FILTER_PREF_DEFS,
  recordFilterPref,
  resolvePrefIdForAmenityLabel,
  type FilterPrefEntry,
  type MarketplaceFilterPrefId,
} from '@/utils/marketplaceFilterPrefs'; // MKT-142
import {
  hasListingWifi,
  hasListingWorkation,
  hasListingWorkspace,
  isFamilyFriendlyPill,
  isPetFriendlyPill,
  matchesAmenityFilter,
  serverAccessibilityCodeFor,
  serverAccessibilityCodesFor,
  ACCESSIBILITY_BADGE_LABELS,
  serverAmenityCodesFor,
  parseSelectedAmenities,
  serverAmenityGroupsFor,
  amenityGroupsQueryValue,
  buildMarketplaceMealBadges,
  MARKETPLACE_MEAL_PLAN_FILTERS,
  type MealPlanFilterCode,
  DEFAULT_MARKETPLACE_AMENITY_PILLS,
} from '@/utils/amenityFilters';
import AccessibilityFilterCheckboxes from '@/components/marketplace/AccessibilityFilterCheckboxes';
import { hasListingSelfCheckIn, resolveAmenityLabel } from '@/utils/amenityCodes';
import {
  dedupeCardAmenityChips,
  MAX_VISIBLE_CARD_BADGES,
  normalizeCardBadgeKey,
} from '@/utils/marketplaceCardBadges';
import { isHostelDormType } from '@/utils/dormListing';
import { hasOnlinePaymentRail } from '@/tenant/paymentRail';
import { getPublicSiteOrigin } from '@/config/siteOrigin';
import { MARKETPLACE_BRAND_BASELINE } from '@/tenant/displayBrand';
import { OUR_HOMES_ANCHOR_ID } from '@/config/navigation'; // TASK-10299142
import './marketplace-homepage.css';
import { useScrollToHash } from '@/hooks/useScrollToHash'; // TASK-10299142
import { useTranslation } from '@/i18n';
import { translate } from '@/i18n/i18n';
import { mayShowStruckPrice, promoBadgeLabel } from '@/tenant/struckPrice';
import {
  MarketplaceWave20Badges,
  VerifiedTravelerPhotoStrip,
  type PublicReviewPhoto,
} from '@/components/booking/GuestPortalWave20Cards';
import {
  computeHostResponsivenessApi,
  deriveIncludedPerksApi,
  fetchCombinedGroupSearchApi,
  filterVerifiedReviewPhotosApi,
  type GroupSearchMatchResult,
  type IncludedPerkItem,
  type VerifiedReviewPhotoCandidate,
} from '@/api/marketplaceWave20Client';

// TL-PROP: shape from GET /marketplace/properties (powers the map view).
type MarketplacePropertyApi = {
  propertyId: number;
  listingId: number;
  tenantSlug?: string;
  propertyName: string;
  propertyAddress?: string | null;
  listingName: string;
  latitude?: number | null;
  longitude?: number | null;
};

type MarketplaceItem = {
  hostIdentityVerified?: unknown;
  id: number;
  tenantSlug: string;
  tenantName: string;
  tenantCategory?: string;
  title: string;
  displayName?: string | null;
  publicTitle?: string | null;
  nameFormatted?: string | null;
  name?: string | null;
  city?: string;
  pricePerNight: number;
  maxGuests: number;
  coverImageUrl?: string;
  photoUrls?: string[] | null;
  slug: string;
  // TASK-1873: rating + reviewCount for parity with ListingCard
  rating?: number | null;
  reviewCount?: number | null;
  // TASK-4511: Trust signals
  hasVerifiedPhotos?: boolean;
  isGstRegistered?: boolean;
  /** MKT-086: Opt-in eco-certified / sustainability flag */
  isEcoCertified?: boolean;
  /** MKT-107: set only on a dealsOnly search, from a real quote. */
  dealLabel?: string | null;
  /** MKT-082: Host-declared thematic stay tags */
  themeTags?: string[] | null;
  // TASK-10089: source-aware review provenance from GET /marketplace/listings.
  // verifiedStayCount = native completed stays verified by Atlas (only these may
  // render "verified"); externalReviewCount = imported feedback (Google etc.).
  verifiedStayCount?: number | null;
  externalReviewCount?: number | null;
  // MKT-012: dominant source name and sourceUrl gate for imported reviews
  externalReviewSource?: string | null;
  externalReviewSourceUrl?: string | null;
  // MKT-001: server-derived per-tenant payment routing (TenantsController/IPaymentRoutingService).
  // Missing metadata must remain unknown, without a platform-wide percentage fallback.
  chargesOnlinePaymentFee?: boolean;
  messageHostOnly?: boolean;
  convenienceFeePercent?: number;
  // MKT-029: true only when the booking auto-confirms on payment with no host approval (Razorpay, Stripe or
  // Atlas-managed routing). UPI hosts need to confirm the payment first, so the API sends false for them.
  // Missing metadata (an older API) is "unknown": no chip, never a guess.
  isInstantBookable?: boolean;
  // TASK-10298932: Amenity filtering support
  amenityCodes?: string[];
  // MKT-104: the host's own pet rule from house rules (absent on an older API).
  petsAllowed?: boolean;
  petRuleSummary?: string | null;
  isLocationVerified?: boolean;
  amenities?: (string | { code?: string; name?: string; title?: string })[];
  description?: string;
  propertyType?: string | null;
  accommodationType?: string | null;
  category?: string | null;
  // MKT-049: cancellation policy summary
  cancellationPolicyTier?: string | null;
  freeCancellationWindowHours?: number | null;
  freeCancellationDeadlineUtc?: string | null;
  hasFreeCancellation?: boolean;
  // MKT-050 / MKT-127: meal plan & dietary badges
  hasBreakfastIncluded?: boolean;
  hasBreakfastOptional?: boolean;
  mealPlanCodes?: string[];
  hasHalfBoardMap?: boolean;
  hasAllMealsAp?: boolean;
  isPureVeg?: boolean;
  hasInVillaChef?: boolean;
  // MKT-047: Top host badge + criteria stats
  topHost?: boolean;
  topHostStats?: TopHostStatsDto | null;
  // MKT-058 / MKT-059 / MKT-075: flexible & shifted date search match fields
  matchedCheckIn?: string | null;
  matchedCheckOut?: string | null;
  matchedTotalPrice?: number | null;
  matchedDateDeltaDays?: number | null;
  monthlyDiscountPercent?: number | null;
  // MKT-060: landmark proximity search fields
  latitude?: number | null;
  longitude?: number | null;
  distanceKm?: number | null;
  distanceLabel?: string | null;
  // MKT-063: self check-in
  hasSelfCheckIn?: boolean;
  selfCheckInMethod?: string | null;
  // MKT-064: bedrooms, beds, bathrooms
  bedrooms?: number | null;
  beds?: number | null;
  bathrooms?: number | null;
  // MKT-066: house rules
  eventsAllowed?: boolean | null;
  smokingAllowed?: boolean | null;
  // MKT-067: workation essentials
  hasDedicatedWorkspace?: boolean;
  wifiSpeedMbps?: number | null;
  // MKT-073: payment timing
  paymentTiming?: 'pay_at_property' | 'partial_advance' | 'full_prepayment' | null;
  advanceDepositPercent?: number | null;
  // MKT-061: India trust filters (opt-in only — null/undefined never implies true)
  couplesWelcome?: boolean | null;
  localIdAccepted?: boolean | null;
  // MKT-130..135: Wave 20 marketplace enrichment inputs
  propertyId?: number | null;
  propertyName?: string | null;
  tenantId?: number | null;
  mealPlanCode?: string | null;
  packageInclusions?: string[] | null;
  replyMinutesSamples?: number[] | null;
  // MKT-137: Real listing launch freshness from Listing.CreatedAtUtc (<= 30 days)
  createdAtUtc?: string | null;
  isNewListing?: boolean;
  // MKT-139: Honest live open unit count strictly for the selected stay dates (1 or 2 only; null otherwise)
  openUnitsForDates?: number | null;
  confirmedBookingsCount?: number | null;
  totalBookingRequestsCount?: number | null;
  reviewPhotos?: VerifiedReviewPhotoCandidate[] | null;
  clusterRole?: string | null;
  parentListingId?: number | null;
};

/**
 * TASK-1039954: Resolves property type badge ("Homestay", "Villa", "B&B", "Hostel", "Hotel")
 * for marketplace property cards with clean tag alignment.
 */
// eslint-disable-next-line react-refresh/only-export-components -- co-located marketplace helper
export function resolvePropertyTypeBadge(item: {
  propertyType?: string | null;
  accommodationType?: string | null;
  category?: string | null;
  title?: string | null;
  name?: string | null;
}): string {
  const raw = `${item.propertyType || ''} ${item.category || ''} ${item.accommodationType || ''}`.toLowerCase();
  if (raw.includes('hostel') || raw.includes('dorm') || isHostelDormType(item.accommodationType)) return 'Hostel';
  if (raw.includes('villa')) return 'Villa';
  if (raw.includes('b&b') || raw.includes('bnb') || raw.includes('bed & breakfast') || raw.includes('bed and breakfast') || raw.includes('guesthouse') || raw.includes('guest house')) return 'B&B';
  if (raw.includes('hotel') || raw.includes('resort')) return 'Hotel';
  if (raw.includes('homestay') || raw.includes('apartment') || raw.includes('home') || raw.includes('cottage') || raw.includes('studio')) return 'Homestay';

  const text = `${item.title || ''} ${item.name || ''}`.toLowerCase();
  if (text.includes('hostel') || text.includes('dorm')) return 'Hostel';
  if (text.includes('villa')) return 'Villa';
  if (text.includes('b&b') || text.includes('bnb')) return 'B&B';
  if (text.includes('hotel')) return 'Hotel';

  return 'Homestay';
}

/**
 * TASK-10299086: Resolves guest-facing display name for marketplace listing cards.
 * Prefers listing.displayName / listing.title / listing.nameFormatted over internal slug/code,
 * and maps internal Atlas SKU codes (e.g. Atlas101 -> Studio 101, Atlas501_PH -> Penthouse 501)
 * using getListingDisplayName.
 */
// eslint-disable-next-line react-refresh/only-export-components -- co-located marketplace helper
export function resolveMarketplaceListingDisplayName(item: {
  id?: number | string | null;
  title?: string | null;
  displayName?: string | null;
  publicTitle?: string | null;
  nameFormatted?: string | null;
  name?: string | null;
  slug?: string | null;
}): string {
  const explicitGuestName =
    item.displayName?.trim() ||
    item.publicTitle?.trim() ||
    item.nameFormatted?.trim();
  const rawFallback = item.title?.trim() || item.name?.trim() || item.slug?.trim() || '';
  const candidate = explicitGuestName || rawFallback;
  const resolved = getListingDisplayName(item.id, candidate, explicitGuestName || undefined);
  return resolved || candidate || 'Listing';
}

// eslint-disable-next-line react-refresh/only-export-components -- co-located marketplace path helper
export function marketplaceListingPath(
  item: Pick<MarketplaceItem, 'id' | 'title' | 'tenantSlug'> & {
    displayName?: string | null;
    publicTitle?: string | null;
    nameFormatted?: string | null;
    name?: string | null;
    slug?: string | null;
  },
  searchSuffix = '',
): string {
  // TASK-10299207: build the route slug from the raw listing name (`item.title` / `item.name`),
  // never the humanised display name ("Suite 202"), so the link matches `acceptablePropertySlugs`
  // and `functions/sitemap.xml.ts` (`/homes/atlas202/4?tenant=atlas`).
  const rawSlugSource =
    item.title?.trim() || item.name?.trim() || resolveMarketplaceListingDisplayName(item);
  const propertySlug = getPropertySlug({ property_name: rawSlugSource });
  const base = buildHomeUnitPath(propertySlug, item.id);
  // TASK-102058: carry the active search criteria forward into the details URL
  // (mirrors SearchPage's querySuffix). Without this the details page hydrates
  // default dates/guests, its back-to-results link is null, and Back-navigation
  // restores the grid but the booking context is already lost.
  const p = new URLSearchParams(searchSuffix);
  p.set('tenant', item.tenantSlug);
  return `${base}?${p.toString()}`;
}

// TASK-10089: source-aware provenance labels. "Verified" applies ONLY to completed
// stays verified by Atlas; imported feedback is labelled by its source. Zero/absent
// counts render nothing — never "0 verified stays", never a fabricated claim.
// eslint-disable-next-line react-refresh/only-export-components -- co-located provenance formatter
export function formatVerifiedStaysLabel(count?: number | null): string | null {
  if (count == null || count <= 0) return null;
  return count === 1 ? '1 verified stay' : `${count} verified stays`;
}

// MKT-012 / MKT-015: external review count labelled by its real dominant source, e.g. "54 reviews on Airbnb".
// Says "Google" only when the source is Google. Normalizes raw sync source codes (e.g. "AtlasSyncBookingCom" -> "Booking.com")
// and still renders the provenance label as plain text when sourceUrl is null/empty.
function normalizeExternalReviewSourceName(source?: string | null): string {
  const raw = source?.trim() || 'Google';
  const lower = raw.toLowerCase();
  if (
    lower === 'atlassyncbookingcom' ||
    lower === 'booking_com' ||
    lower === 'booking.com' ||
    lower === 'bookingcom'
  ) {
    return 'Booking.com';
  }
  if (lower === 'airbnb') return 'Airbnb';
  if (lower === 'google') return 'Google';
  return raw;
}

// eslint-disable-next-line react-refresh/only-export-components -- co-located provenance formatter
export function formatExternalReviewsLabel(
  count?: number | null,
  source?: string | null,
  _sourceUrl?: string | null,
): string | null {
  if (count == null || count <= 0) return null;

  const normalizedSource = normalizeExternalReviewSourceName(source);
  if (normalizedSource.toLowerCase() === 'google') {
    return count === 1 ? '1 Google review' : `${count} Google reviews`;
  }
  return count === 1 ? `1 review on ${normalizedSource}` : `${count} reviews on ${normalizedSource}`;
}

type ApiResponse = {
  items: MarketplaceItem[];
  total: number;
  page: number;
  pageSize: number;
  topHostEnabled?: boolean;
  priceHistogram?: PriceHistogramDto | null;
  splitStays?: SplitStayPairDto[] | null;
};

// TASK-101491: the grid requests one page at a time and appends. This constant is the request
// size, NOT a ceiling on what the page can show - everything past it is reachable via the
// "Show more homes" control below. Do not "fix" a truncated grid by raising this: that just
// moves the cliff and pulls every listing + cover image on first paint.
const PAGE_SIZE = 20;
// MKT-136: Bounded timeout + fast fallback threshold so marketplace cards never stay skeletonized past 26s.
// eslint-disable-next-line react-refresh/only-export-components -- co-located timeout constants
export const MARKETPLACE_LISTINGS_TIMEOUT_MS = 12_000;
// eslint-disable-next-line react-refresh/only-export-components -- co-located timeout constants
export const MARKETPLACE_FAST_PROPERTIES_FALLBACK_MS = 2_500;

function mapMarketplacePropertiesToItems(rows: MarketplacePropertyApi[]): MarketplaceItem[] {
  const seen = new Set<number>();
  const out: MarketplaceItem[] = [];
  for (const row of rows) {
    if (!Number.isFinite(row.listingId) || row.listingId <= 0 || seen.has(row.listingId)) continue;
    seen.add(row.listingId);
    const title =
      row.listingName?.trim() ||
      row.propertyName?.trim() ||
      translate('sweep.listing', { listingId: row.listingId });
    out.push({
      id: row.listingId,
      propertyId: row.propertyId,
      propertyName: row.propertyName,
      tenantSlug: row.tenantSlug?.trim() || 'atlas',
      tenantName: row.propertyName?.trim() || row.tenantSlug?.trim() || 'Atlas',
      title,
      city: row.propertyAddress?.trim() || undefined,
      pricePerNight: 0,
      maxGuests: 2,
      slug: getPropertySlug({ property_name: title }),
      latitude: row.latitude ?? null,
      longitude: row.longitude ?? null,
    });
  }
  return out;
}

export type MarketplaceCategoryOption =
  | 'all'
  | 'homestays'
  | 'villas'
  | 'bnb'
  | 'hotels'
  | 'hostels'
  | 'homes'
  | 'rooms';

const MARKETPLACE_CATEGORIES: { id: MarketplaceCategoryOption; label: string }[] = [
  { id: 'all', get label() { return translate('searchPage.all'); } },
  { id: 'homestays', get label() { return translate('sweep.homestays'); } },
  { id: 'villas', get label() { return translate('searchPage.villas'); } },
  { id: 'bnb', label: 'B&Bs' },
  { id: 'hotels', get label() { return translate('sweep.hotels'); } },
  { id: 'hostels', get label() { return translate('sweep.hostels'); } },
  { id: 'homes', get label() { return translate('searchPage.homes'); } },
  { id: 'rooms', get label() { return translate('searchPage.rooms'); } },
];

// MKT-082: Curated thematic stay categories synced to ?theme=
const MARKETPLACE_THEMES: { slug: string; labelKey: string; icon: string }[] = [
  { slug: 'heritage', labelKey: 'r5.mkt.themeHeritage', icon: '🏛️' },
  { slug: 'farmstay', labelKey: 'r5.mkt.themeFarmstay', icon: '🌾' },
  { slug: 'pool_villa', labelKey: 'r5.mkt.themePoolVilla', icon: '🏊' },
  { slug: 'hill_retreat', labelKey: 'r5.mkt.themeHillRetreat', icon: '⛰️' },
  { slug: 'workation', labelKey: 'r5.mkt.themeWorkation', icon: '💻' },
];

function parseCategoryParam(raw: string | null): MarketplaceCategoryOption {
  const cat = raw?.toLowerCase() ?? '';
  if (
    cat === 'homes' ||
    cat === 'rooms' ||
    cat === 'villas' ||
    cat === 'homestays' ||
    cat === 'bnb' ||
    cat === 'hotels' ||
    cat === 'hostels'
  ) {
    return cat;
  }
  return 'all';
}

function parseBoundsFromSearchParams(sp: URLSearchParams): MapBounds | null {
  const swLat = Number(sp.get('swLat'));
  const swLng = Number(sp.get('swLng'));
  const neLat = Number(sp.get('neLat'));
  const neLng = Number(sp.get('neLng'));
  if (
    sp.has('swLat') &&
    sp.has('swLng') &&
    sp.has('neLat') &&
    sp.has('neLng') &&
    Number.isFinite(swLat) &&
    Number.isFinite(swLng) &&
    Number.isFinite(neLat) &&
    Number.isFinite(neLng) &&
    swLat <= neLat
  ) {
    return { swLat, swLng, neLat, neLng };
  }
  return null;
}

function parsePositiveIntParam(raw: string | null): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function parseMinRatingParam(raw: string | null): number | null {
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  if (n < 4.0) return 4.0;
  if (n > 5.0) return 5.0;
  return Math.round(n * 10) / 10;
}

// MKT-105: accessibility choices are checkboxes of their own, not amenity pills.
const AMENITY_ROW_PILLS = DEFAULT_MARKETPLACE_AMENITY_PILLS.filter(({ label }) => !serverAccessibilityCodeFor(label));

function parsePaymentTimingParam(raw: string | null): PaymentTimingFilter | null {
  if (raw === 'pay_at_property' || raw === 'partial_advance' || raw === 'no_full_prepayment') {
    return raw;
  }
  return null;
}

// eslint-disable-next-line react-refresh/only-export-components -- co-located marketplace helper
export function formatRoomCapacitySummary(item: {
  bedrooms?: number | null;
  beds?: number | null;
  bathrooms?: number | null;
  maxGuests: number;
}): string {
  const parts: string[] = [];
  if (typeof item.bedrooms === 'number' && item.bedrooms > 0) {
    parts.push(`${item.bedrooms} bedroom${item.bedrooms === 1 ? '' : 's'}`);
  }
  if (typeof item.beds === 'number' && item.beds > 0) {
    parts.push(`${item.beds} bed${item.beds === 1 ? '' : 's'}`);
  }
  if (typeof item.bathrooms === 'number' && item.bathrooms > 0) {
    parts.push(`${item.bathrooms} bath${item.bathrooms === 1 ? '' : 's'}`);
  }
  const sleeps = `Sleeps up to ${item.maxGuests} guest${item.maxGuests === 1 ? '' : 's'}`;
  parts.push(sleeps);
  return parts.join(' · ');
}

export type MarketplaceSortOption = 'recommended' | 'price_asc' | 'price_desc' | 'rating_desc' | 'distance_asc' | 'newest';

export default function MarketplaceHomepage() {
  const { t, intlLocale, formatNumber } = useTranslation();
  const navigate = useNavigate();
  // TASK-4413 / MKT-141: read dates, guests, and all active filters from URL params so shared shortlist links hydrate cleanly on load
  const [searchParams, setSearchParams] = useSearchParams();
  // GUEST-189: default Filters collapsed on both desktop (1366px) and mobile so stay cards render above the fold.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersSummaryRef = useRef<HTMLElement>(null);
  const filtersSheetRef = useRef<HTMLDivElement>(null);
  // GUEST-190: Escape dismisses open filter sheet/panel and restores focus to the Filters trigger,
  // unless another interactive dialog (e.g. SupportDrawer, wishlist/compare modal) is open.
  useEffect(() => {
    if (!filtersOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const otherInteractiveDialogOpen = Array.from(document.querySelectorAll('[role="dialog"]')).some(
        (el) =>
          el !== filtersSheetRef.current &&
          !filtersSheetRef.current?.contains(el) &&
          el.getAttribute('data-testid') !== 'cookie-consent-banner',
      );
      if (otherInteractiveDialogOpen) return;
      setFiltersOpen(false);
      filtersSummaryRef.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [filtersOpen]);
  const initialUrlCity = searchParams.get('city')?.trim() || searchParams.get('destination')?.trim() || '';
  const [query, setQuery] = useState(initialUrlCity);
  const lastUrlCityRef = useRef(initialUrlCity);
  const [items, setItems] = useState<MarketplaceItem[]>([]);
  const [propertiesFallbackReady, setPropertiesFallbackReady] = useState(false);
  const marketplacePropertiesRef = useRef<MarketplacePropertyApi[]>([]);
  // MKT-135: Wave 20 marketplace badges, group search, perks & verified traveler photos
  const [wave20PerksById, setWave20PerksById] = useState<Record<number, IncludedPerkItem[]>>({});
  const [wave20ReplyBadgeByTenant, setWave20ReplyBadgeByTenant] = useState<Record<string, string>>({});
  const [wave20GroupMatches, setWave20GroupMatches] = useState<GroupSearchMatchResult[]>([]);
  const [wave20VerifiedPhotos, setWave20VerifiedPhotos] = useState<PublicReviewPhoto[]>([]);
  const [onlyWithGuestPhotos, setOnlyWithGuestPhotos] = useState(false);
  const [loading, setLoading] = useState(true);
  // TASK-102711: a failed fetch used to fall into the "No stays match these filters" empty state,
  // telling a guest the marketplace was empty during an API blip. Track it separately + retry.
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  // TASK-101491: server-reported total + progressive paging state. Before this, the component
  // fetched page 1 only and rendered no pager, so with 27 marketplace-visible listings the last 7
  // were unreachable by any in-page route - silently, with no truncation notice.
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  // TASK-1873: save-heart state keyed by listing id
  const [favEpoch, setFavEpoch] = useState(0);
  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  // MKT-072: server-provided split stays (if present); falls back to client-side pairing
  const [serverSplitStays, setServerSplitStays] = useState<SplitStayPairDto[]>([]);
  const [wishlistPickerItem, setWishlistPickerItem] = useState<{ id: number; tenantSlug: string; title: string } | null>(null);
  const [newWishlistName, setNewWishlistName] = useState('');

  const toggleCompareStay = useCallback((id: number) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_COMPARE_STAYS) return prev;
      return [...prev, id];
    });
  }, []);
  const favIds = useMemo(() => {
    void favEpoch;
    return new Set(getFavoriteIds());
  }, [favEpoch]);
  // TL-PROP: map view of all marketplace properties. Toggle to show/hide.
  const [showMap, setShowMap] = useState(false);
  const [marketplaceProperties, setMarketplaceProperties] = useState<MarketplacePropertyApi[]>([]);
  // TASK-10299142: an in-app click on "Stays" (/?...#our-homes) does not make the browser scroll; do it once the grid is in the DOM.
  useScrollToHash();

  // TASK-1039950 / MKT-051: sync category and amenity filter pills with URL query parameters
  const [category, setCategory] = useState<MarketplaceCategoryOption>(() =>
    parseCategoryParam(searchParams.get('category')),
  );

  // MKT-023 / TASK-1039950: Quick amenity filter selection synced with ?amenity= and ?amenities=
  const [selectedAmenity, setSelectedAmenity] = useState<string | null>(
    searchParams.get('amenity')?.trim() || searchParams.get('amenities')?.trim() || null,
  );

  // MKT-049 & MKT-050: Free cancellation & Breakfast included filter toggles synced with URL
  const [freeCancellation, setFreeCancellation] = useState<boolean>(
    () => searchParams.get('freeCancellation') === 'true',
  );
  const [selectedMealPlan, setSelectedMealPlan] = useState<string | null>(() => {
    const raw = searchParams.get('mealPlan')?.trim().toLowerCase() || null;
    return raw && ['breakfast', 'cp', 'map', 'ap', 'pure_veg', 'in_villa_chef'].includes(raw) ? raw : null;
  });
  const breakfastIncluded = selectedMealPlan === 'breakfast' || selectedMealPlan === 'cp';
  const [topHostFilter, setTopHostFilter] = useState<boolean>(
    () => searchParams.get('topHost') === 'true',
  );
  const [topHostFeatureEnabled, setTopHostFeatureEnabled] = useState<boolean>(false);
  // MKT-063: Self check-in filter synced with ?selfCheckIn=true
  const [selfCheckIn, setSelfCheckIn] = useState<boolean>(
    () => searchParams.get('selfCheckIn') === 'true',
  );
  // MKT-064: Min bedrooms, beds, bathrooms synced with URL
  const [minBedrooms, setMinBedrooms] = useState<number | null>(
    () => parsePositiveIntParam(searchParams.get('minBedrooms')),
  );
  const [minBeds, setMinBeds] = useState<number | null>(
    () => parsePositiveIntParam(searchParams.get('minBeds')),
  );
  const [minBathrooms, setMinBathrooms] = useState<number | null>(
    () => parsePositiveIntParam(searchParams.get('minBathrooms')),
  );
  // MKT-065: Minimum guest review score (>= 4.0 visible review rule)
  const [minRating, setMinRating] = useState<number | null>(
    () => parseMinRatingParam(searchParams.get('minRating')),
  );
  // MKT-066: Instant Book & House Rules filters synced with URL
  const [instantBook, setInstantBook] = useState<boolean>(
    () => searchParams.get('instantBook') === 'true',
  );
  const [eventsAllowed, setEventsAllowed] = useState<boolean>(
    () => searchParams.get('eventsAllowed') === 'true',
  );
  const [smokingAllowed, setSmokingAllowed] = useState<boolean>(
    () => searchParams.get('smokingAllowed') === 'true',
  );
  // MKT-067: Workation essentials (Dedicated workspace + Wi-Fi) synced with ?workation=true
  const [workation, setWorkation] = useState<boolean>(
    () => searchParams.get('workation') === 'true',
  );
  // MKT-061: Couples welcome & local ID accepted synced with ?couplesWelcome=true / ?localIdAccepted=true
  const [couplesWelcome, setCouplesWelcome] = useState<boolean>(
    () => searchParams.get('couplesWelcome') === 'true',
  );
  const [localIdAccepted, setLocalIdAccepted] = useState<boolean>(
    () => searchParams.get('localIdAccepted') === 'true',
  );
  // MKT-073: Payment timing filter synced with ?paymentTiming=
  const [paymentTiming, setPaymentTiming] = useState<PaymentTimingFilter | null>(
    () => parsePaymentTimingParam(searchParams.get('paymentTiming')),
  );
  // MKT-082: Thematic stay category synced with ?theme=
  const [selectedTheme, setSelectedTheme] = useState<string | null>(
    () => searchParams.get('theme')?.trim() || null,
  );
  // MKT-085: GST-invoice-assured filter synced with ?gstInvoiceAssured=true
  const [gstInvoiceAssured, setGstInvoiceAssured] = useState<boolean>(
    () => searchParams.get('gstInvoiceAssured') === 'true',
  );
  // MKT-107: Special deals filter synced with ?dealsOnly=true (the server decides what is a deal).
  const [dealsOnly, setDealsOnly] = useState<boolean>(() => searchParams.get('dealsOnly') === 'true');
  // MKT-137: "New on atlastays" 30-day discovery filter synced with ?newOnly=true.
  const [newOnly, setNewOnly] = useState<boolean>(
    () => searchParams.get('newOnly') === 'true' || searchParams.get('newOnAtlastays') === 'true',
  );
  // MKT-086: Eco-certified filter synced with ?ecoCertified=true
  const [ecoCertified, setEcoCertified] = useState<boolean>(
    () => searchParams.get('ecoCertified') === 'true',
  );

  // MKT-048: Map bounding box synced with URL (?swLat=&swLng=&neLat=&neLng=)
  const [mapBounds, setMapBounds] = useState<MapBounds | null>(() =>
    parseBoundsFromSearchParams(searchParams),
  );
  const [pendingMapBounds, setPendingMapBounds] = useState<MapBounds | null>(null);

  // MKT-138: Search header toggle between per-night price and all-in stay total when dates are selected
  const [priceDisplayMode, setPriceDisplayMode] = useState<'per_night' | 'total'>(() =>
    searchParams.get('priceDisplay') === 'total' ? 'total' : 'per_night',
  );

  const aboutCurrency = useAboutCurrency(); // MKT-106

  // TASK-1039952: sort dropdown options ("Recommended" | "Price: Low to High" | "Price: High to Low" | "Rating: High to Low")
  const sortParam = searchParams.get('sort') || searchParams.get('sortBy');
  const [sortBy, setSortBy] = useState<MarketplaceSortOption>(
    sortParam === 'price_asc' || sortParam === 'price_desc' || sortParam === 'rating_desc' || sortParam === 'newest'
      ? sortParam
      : 'recommended',
  );

  useEffect(() => {
    setCategory(parseCategoryParam(searchParams.get('category')));
    const amen = searchParams.get('amenity')?.trim() || searchParams.get('amenities')?.trim() || null;
    setSelectedAmenity(amen);
    setFreeCancellation(searchParams.get('freeCancellation') === 'true');
    const rawMeal = searchParams.get('mealPlan')?.trim().toLowerCase() || null;
    setSelectedMealPlan(
      rawMeal && ['breakfast', 'cp', 'map', 'ap', 'pure_veg', 'in_villa_chef'].includes(rawMeal) ? rawMeal : null,
    );
    setTopHostFilter(searchParams.get('topHost') === 'true');
    setSelfCheckIn(searchParams.get('selfCheckIn') === 'true');
    setMinBedrooms(parsePositiveIntParam(searchParams.get('minBedrooms')));
    setMinBeds(parsePositiveIntParam(searchParams.get('minBeds')));
    setMinBathrooms(parsePositiveIntParam(searchParams.get('minBathrooms')));
    setMinRating(parseMinRatingParam(searchParams.get('minRating')));
    setInstantBook(searchParams.get('instantBook') === 'true');
    setEventsAllowed(searchParams.get('eventsAllowed') === 'true');
    setSmokingAllowed(searchParams.get('smokingAllowed') === 'true');
    setSelectedTheme(searchParams.get('theme')?.trim() || null);
    setGstInvoiceAssured(searchParams.get('gstInvoiceAssured') === 'true');
    setEcoCertified(searchParams.get('ecoCertified') === 'true');
    setDealsOnly(searchParams.get('dealsOnly') === 'true');
    setNewOnly(searchParams.get('newOnly') === 'true' || searchParams.get('newOnAtlastays') === 'true');
    setWorkation(searchParams.get('workation') === 'true');
    setCouplesWelcome(searchParams.get('couplesWelcome') === 'true');
    setLocalIdAccepted(searchParams.get('localIdAccepted') === 'true');
    setPaymentTiming(parsePaymentTimingParam(searchParams.get('paymentTiming')));
    setMapBounds(parseBoundsFromSearchParams(searchParams));
    setPriceDisplayMode(searchParams.get('priceDisplay') === 'total' ? 'total' : 'per_night');
    const urlCityNext = searchParams.get('city')?.trim() || searchParams.get('destination')?.trim() || '';
    if (urlCityNext !== lastUrlCityRef.current) {
      lastUrlCityRef.current = urlCityNext;
      setQuery(urlCityNext);
    }
    const urlMinPrice = searchParams.get('minPrice') ?? '';
    const urlMaxPrice = searchParams.get('maxPrice') ?? '';
    setMinPriceInput((prev) => (prev === urlMinPrice ? prev : urlMinPrice));
    setMaxPriceInput((prev) => (prev === urlMaxPrice ? prev : urlMaxPrice));

    const s = searchParams.get('sort') || searchParams.get('sortBy');
    if (s === 'price_asc' || s === 'price_desc' || s === 'rating_desc' || s === 'newest') {
      setSortBy(s);
    } else {
      setSortBy('recommended');
    }
  }, [searchParams]);

  const handleCategoryChange = useCallback((c: MarketplaceCategoryOption) => {
    setCategory(c);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (c !== 'all') {
        next.set('category', c);
      } else {
        next.delete('category');
      }
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  // MKT-142: "Recommended for you" recent filter shortcuts stored safely in localStorage (zero PII)
  const [recentFilterPrefs, setRecentFilterPrefs] = useState<FilterPrefEntry[]>(() => loadRecentFilterPrefs());

  const handleToggleFreeCancellation = useCallback(() => {
    const nextVal = !freeCancellation;
    if (nextVal) setRecentFilterPrefs(recordFilterPref('free_cancellation'));
    setFreeCancellation(nextVal);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (nextVal) next.set('freeCancellation', 'true');
      else next.delete('freeCancellation');
      return next;
    }, { replace: true });
  }, [freeCancellation, setSearchParams]);

  const handleSelectMealPlan = useCallback((code: MealPlanFilterCode | 'breakfast' | null) => {
    const nextVal = selectedMealPlan === code ? null : code;
    if (nextVal === 'breakfast' || nextVal === 'cp') setRecentFilterPrefs(recordFilterPref('breakfast'));
    setSelectedMealPlan(nextVal);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (nextVal) next.set('mealPlan', nextVal);
      else next.delete('mealPlan');
      return next;
    }, { replace: true });
  }, [selectedMealPlan, setSearchParams]);

  const handleToggleBreakfastIncluded = useCallback(() => {
    handleSelectMealPlan(breakfastIncluded ? null : 'breakfast');
  }, [breakfastIncluded, handleSelectMealPlan]);

  const handleToggleTopHost = useCallback(() => {
    const nextVal = !topHostFilter;
    setTopHostFilter(nextVal);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (nextVal) next.set('topHost', 'true');
      else next.delete('topHost');
      return next;
    }, { replace: true });
  }, [topHostFilter, setSearchParams]);

  const handleToggleSelfCheckIn = useCallback(() => {
    const nextVal = !selfCheckIn;
    if (nextVal) setRecentFilterPrefs(recordFilterPref('self_checkin'));
    setSelfCheckIn(nextVal);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (nextVal) next.set('selfCheckIn', 'true');
      else next.delete('selfCheckIn');
      return next;
    }, { replace: true });
  }, [selfCheckIn, setSearchParams]);

  const handleRoomCountFilterChange = useCallback(
    (key: 'minBedrooms' | 'minBeds' | 'minBathrooms', value: number | null) => {
      if (key === 'minBedrooms') setMinBedrooms(value);
      if (key === 'minBeds') setMinBeds(value);
      if (key === 'minBathrooms') setMinBathrooms(value);
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (value != null && value > 0) next.set(key, String(value));
        else next.delete(key);
        return next;
      }, { replace: true });
    },
    [setSearchParams],
  );

  const handleMinRatingChange = useCallback((rating: number | null) => {
    const clamped = rating == null ? null : Math.min(5.0, Math.max(4.0, Math.round(rating * 10) / 10));
    setMinRating(clamped);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (clamped != null) next.set('minRating', String(clamped));
      else next.delete('minRating');
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const handleToggleBooleanParam = useCallback(
    (
      key:
        | 'instantBook'
        | 'eventsAllowed'
        | 'smokingAllowed'
        | 'workation'
        | 'couplesWelcome'
        | 'localIdAccepted'
        | 'gstInvoiceAssured'
        | 'ecoCertified'
        | 'dealsOnly'
        | 'newOnly',
      currentVal: boolean,
    ) => {
      const nextVal = !currentVal;
      if (nextVal) {
        const prefMap: Partial<Record<typeof key, MarketplaceFilterPrefId>> = {
          instantBook: 'instant_book',
          workation: 'workation',
          couplesWelcome: 'couples_welcome',
          gstInvoiceAssured: 'gst_invoice',
          ecoCertified: 'eco_certified',
        };
        const prefId = prefMap[key];
        if (prefId) setRecentFilterPrefs(recordFilterPref(prefId));
      }
      if (key === 'instantBook') setInstantBook(nextVal);
      if (key === 'eventsAllowed') setEventsAllowed(nextVal);
      if (key === 'smokingAllowed') setSmokingAllowed(nextVal);
      if (key === 'workation') setWorkation(nextVal);
      if (key === 'couplesWelcome') setCouplesWelcome(nextVal);
      if (key === 'localIdAccepted') setLocalIdAccepted(nextVal);
      if (key === 'gstInvoiceAssured') setGstInvoiceAssured(nextVal);
      if (key === 'ecoCertified') setEcoCertified(nextVal);
      if (key === 'dealsOnly') setDealsOnly(nextVal);
      if (key === 'newOnly') setNewOnly(nextVal);
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (nextVal) next.set(key, 'true');
        else next.delete(key);
        return next;
      }, { replace: true });
    },
    [setSearchParams],
  );

  const handlePaymentTimingChange = useCallback(
    (value: PaymentTimingFilter | null) => {
      setPaymentTiming(value);
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set('paymentTiming', value);
        else next.delete('paymentTiming');
        return next;
      }, { replace: true });
    },
    [setSearchParams],
  );

  const handleSearchThisArea = useCallback(() => {
    if (!pendingMapBounds) return;
    const b = pendingMapBounds;
    setMapBounds(b);
    setPendingMapBounds(null);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('swLat', String(b.swLat));
      next.set('swLng', String(b.swLng));
      next.set('neLat', String(b.neLat));
      next.set('neLng', String(b.neLng));
      return next;
    }, { replace: true });
  }, [pendingMapBounds, setSearchParams]);

  const handleClearMapBounds = useCallback(() => {
    setMapBounds(null);
    setPendingMapBounds(null);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('swLat');
      next.delete('swLng');
      next.delete('neLat');
      next.delete('neLng');
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const handleAmenityChange = useCallback((amenity: string | null) => {
    const prevList = parseSelectedAmenities(selectedAmenity).map((x) => x.toLowerCase());
    const nextList = parseSelectedAmenities(amenity);
    for (const label of nextList) {
      if (!prevList.includes(label.toLowerCase())) {
        const prefId = resolvePrefIdForAmenityLabel(label);
        if (prefId) setRecentFilterPrefs(recordFilterPref(prefId));
      }
    }
    setSelectedAmenity(amenity);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (amenity) {
        next.set('amenity', amenity);
        next.set('amenities', amenity);
      } else {
        next.delete('amenity');
        next.delete('amenities');
      }
      return next;
    }, { replace: true });
  }, [selectedAmenity, setSearchParams]);

  // MKT-142: Toggle a "Recommended for you" shortcut chip in 1 tap
  const isRecommendedPrefActive = useCallback(
    (prefId: MarketplaceFilterPrefId): boolean => {
      const def = MARKETPLACE_FILTER_PREF_DEFS[prefId];
      if (!def) return false;
      if (def.kind === 'amenity') {
        const activeAmenities = parseSelectedAmenities(selectedAmenity);
        return activeAmenities.some((a) => a.toLowerCase() === def.amenityLabel.toLowerCase());
      }
      if (def.kind === 'mealPlan') {
        return breakfastIncluded;
      }
      switch (def.key) {
        case 'freeCancellation':
          return freeCancellation;
        case 'workation':
          return workation;
        case 'instantBook':
          return instantBook;
        case 'selfCheckIn':
          return selfCheckIn;
        case 'ecoCertified':
          return ecoCertified;
        case 'gstInvoiceAssured':
          return gstInvoiceAssured;
        case 'couplesWelcome':
          return couplesWelcome;
      }
    },
    [
      selectedAmenity,
      breakfastIncluded,
      freeCancellation,
      workation,
      instantBook,
      selfCheckIn,
      ecoCertified,
      gstInvoiceAssured,
      couplesWelcome,
    ],
  );

  const handleToggleRecommendedPref = useCallback(
    (prefId: MarketplaceFilterPrefId) => {
      const def = MARKETPLACE_FILTER_PREF_DEFS[prefId];
      if (!def) return;
      if (def.kind === 'amenity') {
        const activeAmenities = parseSelectedAmenities(selectedAmenity);
        const exists = activeAmenities.some((a) => a.toLowerCase() === def.amenityLabel.toLowerCase());
        const nextList = exists
          ? activeAmenities.filter((a) => a.toLowerCase() !== def.amenityLabel.toLowerCase())
          : [...activeAmenities, def.amenityLabel];
        handleAmenityChange(nextList.length > 0 ? nextList.join(',') : null);
        return;
      }
      if (def.kind === 'mealPlan') {
        handleToggleBreakfastIncluded();
        return;
      }
      if (def.key === 'freeCancellation') {
        handleToggleFreeCancellation();
        return;
      }
      if (def.key === 'selfCheckIn') {
        handleToggleSelfCheckIn();
        return;
      }
      const currentVal =
        def.key === 'workation'
          ? workation
          : def.key === 'instantBook'
            ? instantBook
            : def.key === 'ecoCertified'
              ? ecoCertified
              : def.key === 'gstInvoiceAssured'
                ? gstInvoiceAssured
                : couplesWelcome;
      handleToggleBooleanParam(def.key, currentVal);
    },
    [
      selectedAmenity,
      handleAmenityChange,
      handleToggleBreakfastIncluded,
      handleToggleFreeCancellation,
      handleToggleSelfCheckIn,
      handleToggleBooleanParam,
      workation,
      instantBook,
      ecoCertified,
      gstInvoiceAssured,
      couplesWelcome,
    ],
  );

  const handlePriceDisplayModeChange = useCallback(
    (mode: 'per_night' | 'total') => {
      setPriceDisplayMode(mode);
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (mode === 'total') next.set('priceDisplay', 'total');
        else next.delete('priceDisplay');
        return next;
      }, { replace: true });
    },
    [setSearchParams],
  );

  const handleSortChange = useCallback((newSort: string) => {
    const valid: MarketplaceSortOption =
      newSort === 'price_asc' || newSort === 'price_desc' || newSort === 'rating_desc' || newSort === 'distance_asc' || newSort === 'newest'
        ? newSort
        : 'recommended';
    setSortBy(valid);
    setPage(1);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (valid !== 'recommended') {
        next.set('sort', valid);
        next.set('sortBy', valid);
      } else {
        next.delete('sort');
        next.delete('sortBy');
      }
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  // TASK-102058: the criteria the grid was filtered by, forwarded into every property
  // link (cards + map pins) so details hydrates and Back-navigation restores the bar.
  const searchSuffix = useMemo(() => {
    const p = new URLSearchParams();
    for (const k of [
      'city',
      'destination',
      'checkIn',
      'checkOut',
      'guests',
      'adults',
      'children',
      'infants',
      'pets',
      'category',
      'amenity',
      'amenities',
      'sort',
      'sortBy',
      'freeCancellation',
      'mealPlan',
      'topHost',
      'selfCheckIn',
      'minBedrooms',
      'minBeds',
      'minBathrooms',
      'minRating',
      'instantBook',
      'eventsAllowed',
      'smokingAllowed',
      'workation',
      'couplesWelcome',
      'localIdAccepted',
      'paymentTiming',
      'swLat',
      'swLng',
      'neLat',
      'neLng',
      'priceDisplay',
      // MKT-031: marketplace brand switch (QA/preview) + campaign attribution survive the click-through
      'brand',
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_term',
      'utm_content',
    ]) {
      const v = searchParams.get(k);
      if (v != null && v !== '') p.set(k, v);
    }
    const scopedTenant = searchParams.get('tenant')?.trim();
    if (scopedTenant && scopedTenant.toLowerCase() !== 'marketplace') {
      p.set('scope', 'tenant');
    }
    return p.toString();
  }, [searchParams]);
  // TASK-4413 / MKT-016 / MKT-071: price-range control synced with ?minPrice=&maxPrice=
  // and paired with the visual price distribution histogram.
  const [minPriceInput, setMinPriceInput] = useState(() => searchParams.get('minPrice') ?? '');
  const [maxPriceInput, setMaxPriceInput] = useState(() => searchParams.get('maxPrice') ?? '');
  const [serverPriceHistogram, setServerPriceHistogram] = useState<PriceHistogramDto | null>(null);

  const handleMinPriceInputChange = useCallback((val: string) => {
    setMinPriceInput(val);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (val.trim() !== '') next.set('minPrice', val.trim());
      else next.delete('minPrice');
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const handleMaxPriceInputChange = useCallback((val: string) => {
    setMaxPriceInput(val);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (val.trim() !== '') next.set('maxPrice', val.trim());
      else next.delete('maxPrice');
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const handleClearPrice = useCallback(() => {
    setMinPriceInput('');
    setMaxPriceInput('');
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('minPrice');
      next.delete('maxPrice');
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const effectivePriceHistogram = useMemo(
    () => serverPriceHistogram ?? buildFallbackPriceHistogram(items.map((i) => i.pricePerNight)),
    [serverPriceHistogram, items],
  );

  const minPrice = useMemo(() => {
    const n = Number(minPriceInput);
    return minPriceInput.trim() !== '' && Number.isFinite(n) ? n : null;
  }, [minPriceInput]);
  const maxPrice = useMemo(() => {
    const n = Number(maxPriceInput);
    return maxPriceInput.trim() !== '' && Number.isFinite(n) ? n : null;
  }, [maxPriceInput]);

  // TASK-101491: the FILTER half of the query only - deliberately excludes page/pageSize so that
  // changing a filter produces a new key (resetting paging) while paging does not re-trigger the
  // first-page effect.
  const nearSearch = useMemo(() => {
    const latRaw = searchParams.get('nearLat');
    const lngRaw = searchParams.get('nearLng');
    if (!latRaw || !lngRaw) return null;
    const lat = Number(latRaw);
    const lng = Number(lngRaw);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    const label = searchParams.get('nearLabel')?.trim() || searchParams.get('city')?.trim() || 'selected location';
    const radiusRaw = Number(searchParams.get('radiusKm'));
    const radiusKm = Number.isFinite(radiusRaw) && radiusRaw > 0 ? Math.min(100, radiusRaw) : 25;
    return { lat, lng, label, radiusKm };
  }, [searchParams]);

  const scopedTenantSlug = useMemo(() => {
    const raw = searchParams.get('tenant')?.trim() || '';
    return raw && raw.toLowerCase() !== 'marketplace' ? raw : '';
  }, [searchParams]);

  // MKT-114: several pills at once; `selectedAmenity` holds them comma-joined (also the `?amenities=` URL value).
  const selectedAmenities = useMemo(() => parseSelectedAmenities(selectedAmenity), [selectedAmenity]);
  const serverAmenityGroups = useMemo(() => serverAmenityGroupsFor(selectedAmenities), [selectedAmenities]);
  const serverAmenityGroupsParam = useMemo(() => amenityGroupsQueryValue(serverAmenityGroups), [serverAmenityGroups]);
  // MKT-104: Pet Friendly is a server filter (petFriendly=true), not a client text guess.
  const serverPetFriendly = useMemo(() => selectedAmenities.some((a) => isPetFriendlyPill(a)), [selectedAmenities]);
  // MKT-108 / MKT-105: family and step-free pills are server filters too (familyFriendly=true, accessibility=...).
  const serverFamilyFriendly = useMemo(() => selectedAmenities.some((a) => isFamilyFriendlyPill(a)), [selectedAmenities]);
  const serverAccessibility = useMemo(
    () => serverAccessibilityCodesFor(selectedAmenities).join(',') || null,
    [selectedAmenities],
  );
  const filterQuery = useMemo(() => {
    const p = new URLSearchParams();
    if (scopedTenantSlug) p.set('tenant', scopedTenantSlug);
    if (category !== 'all') p.set('category', category);
    // TASK-1040280: user-typed 'Search by city' input takes precedence over stale URL ?city= / ?destination=
    const urlCity = searchParams.get('city') || searchParams.get('destination');
    const effectiveCity = query.trim() || urlCity?.trim() || '';
    if (effectiveCity) p.set('city', effectiveCity);
    if (nearSearch) {
      p.set('nearLat', String(nearSearch.lat));
      p.set('nearLng', String(nearSearch.lng));
      p.set('nearLabel', nearSearch.label);
      p.set('radiusKm', String(nearSearch.radiusKm));
    }
    const checkIn = searchParams.get('checkIn');
    if (checkIn) p.set('checkIn', checkIn);
    const checkOut = searchParams.get('checkOut');
    if (checkOut) p.set('checkOut', checkOut);
    const flexDays = parseFlexDays(searchParams.get('flexDays'));
    if (flexDays > 0 && checkIn && checkOut) {
      p.set('flexDays', String(flexDays));
    }
    const flexLength = parseFlexLength(searchParams.get('flexLength'));
    if (flexLength && !checkIn && !checkOut) {
      p.set('flexLength', flexLength);
      const flexMonths = parseFlexMonths(searchParams.get('flexMonths'));
      if (flexMonths.length > 0) p.set('flexMonths', flexMonths.join(','));
    }
    const guests = searchParams.get('guests');
    if (guests) p.set('guests', guests);
    if (minPrice != null) p.set('minPrice', String(minPrice));
    if (maxPrice != null) p.set('maxPrice', String(maxPrice));
    // MKT-026: the server filters on real amenity codes before pagination, so page 2+ is filtered too.
    if (serverAmenityGroupsParam) p.set('amenityGroups', serverAmenityGroupsParam);
    if (serverPetFriendly) p.set('petFriendly', 'true');
    if (serverFamilyFriendly) p.set('familyFriendly', 'true');
    if (serverAccessibility) p.set('accessibility', serverAccessibility);
    if (freeCancellation) p.set('freeCancellation', 'true');
    if (selectedMealPlan) p.set('mealPlan', selectedMealPlan);
    if (topHostFilter) p.set('topHost', 'true');
    if (selfCheckIn) p.set('selfCheckIn', 'true');
    if (minBedrooms != null) p.set('minBedrooms', String(minBedrooms));
    if (minBeds != null) p.set('minBeds', String(minBeds));
    if (minBathrooms != null) p.set('minBathrooms', String(minBathrooms));
    if (minRating != null) p.set('minRating', String(minRating));
    if (instantBook) p.set('instantBook', 'true');
    if (eventsAllowed) p.set('eventsAllowed', 'true');
    if (smokingAllowed) p.set('smokingAllowed', 'true');
    if (workation) p.set('workation', 'true');
    if (couplesWelcome) p.set('couplesWelcome', 'true');
    if (localIdAccepted) p.set('localIdAccepted', 'true');
    if (paymentTiming) p.set('paymentTiming', paymentTiming);
    if (selectedTheme) p.set('theme', selectedTheme);
    if (gstInvoiceAssured) p.set('gstInvoiceAssured', 'true');
    if (ecoCertified) p.set('ecoCertified', 'true');
    if (dealsOnly) p.set('dealsOnly', 'true');
    if (newOnly) p.set('newOnly', 'true');
    if (mapBounds) {
      p.set('swLat', String(mapBounds.swLat));
      p.set('swLng', String(mapBounds.swLng));
      p.set('neLat', String(mapBounds.neLat));
      p.set('neLng', String(mapBounds.neLng));
    }
    const languagesParam = searchParams.get('languages');
    if (languagesParam) p.set('languages', languagesParam);
    const safetyParam = searchParams.get('safety');
    if (safetyParam) p.set('safety', safetyParam);
    const polygonParam = searchParams.get('polygon');
    if (polygonParam) p.set('polygon', polygonParam);
    if (sortBy !== 'recommended') p.set('sort', sortBy);
    return p.toString();
  }, [scopedTenantSlug, category, query, searchParams, minPrice, maxPrice, serverAmenityGroupsParam, serverPetFriendly, serverFamilyFriendly, serverAccessibility, freeCancellation, selectedMealPlan, topHostFilter, selfCheckIn, minBedrooms, minBeds, minBathrooms, minRating, instantBook, eventsAllowed, smokingAllowed, workation, couplesWelcome, localIdAccepted, paymentTiming, selectedTheme, gstInvoiceAssured, ecoCertified, dealsOnly, newOnly, mapBounds, sortBy]);

  const buildPagePath = useCallback(
    (pageNumber: number) => {
      const p = new URLSearchParams(filterQuery);
      p.set('page', String(pageNumber));
      p.set('pageSize', String(PAGE_SIZE));
      return `/marketplace/listings?${p.toString()}`;
    },
    [filterQuery],
  );

  // TASK-101875: generation token for the "Show more homes" race. The page-1 effect above
  // already guards with `cancelled`, but `loadMore` had none — a filter change while page N+1
  // was in flight let the stale response append old-filter listings and rewind `page`.
  const [saveSearchOpen, setSaveSearchOpen] = useState(false);
  // MKT-141: Shortlist share state & serialized URL preserving dates, guests, and every active filter
  const [shortlistCopied, setShortlistCopied] = useState(false);
  const shortlistCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (shortlistCopyTimerRef.current) clearTimeout(shortlistCopyTimerRef.current);
  }, []);
  const shortlistShareUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : getPublicSiteOrigin();
    const pathname = typeof window !== 'undefined' && window.location?.pathname ? window.location.pathname : '/';
    return buildShortlistShareUrl(origin, pathname, searchParams, {
      city: query,
      category,
      selectedAmenity,
      minPrice: minPriceInput,
      maxPrice: maxPriceInput,
      sort: sortBy,
      freeCancellation,
      mealPlan: selectedMealPlan,
      topHost: topHostFilter,
      selfCheckIn,
      minBedrooms,
      minBeds,
      minBathrooms,
      minRating,
      instantBook,
      eventsAllowed,
      smokingAllowed,
      workation,
      couplesWelcome,
      localIdAccepted,
      paymentTiming,
      theme: selectedTheme,
      gstInvoiceAssured,
      ecoCertified,
      dealsOnly,
      priceDisplay: priceDisplayMode,
      mapBounds,
    });
  }, [
    searchParams,
    query,
    category,
    selectedAmenity,
    minPriceInput,
    maxPriceInput,
    sortBy,
    freeCancellation,
    selectedMealPlan,
    topHostFilter,
    selfCheckIn,
    minBedrooms,
    minBeds,
    minBathrooms,
    minRating,
    instantBook,
    eventsAllowed,
    smokingAllowed,
    workation,
    couplesWelcome,
    localIdAccepted,
    paymentTiming,
    selectedTheme,
    gstInvoiceAssured,
    ecoCertified,
    dealsOnly,
    priceDisplayMode,
    mapBounds,
  ]);
  const shortlistWhatsAppUrl = useMemo(() => {
    const gNum = Number(searchParams.get('guests'));
    return buildShortlistWhatsAppUrl(shortlistShareUrl, t('marketplace.shortlistShareSummary'), {
      city: query.trim() || searchParams.get('city')?.trim() || searchParams.get('destination')?.trim() || null,
      checkIn: searchParams.get('checkIn'),
      checkOut: searchParams.get('checkOut'),
      guests: Number.isFinite(gNum) && gNum > 0 ? Math.floor(gNum) : null,
    });
  }, [shortlistShareUrl, searchParams, query, t]);
  const handleCopyShortlistLink = useCallback(async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shortlistShareUrl);
      } else if (typeof document !== 'undefined') {
        const ta = document.createElement('textarea');
        ta.value = shortlistShareUrl;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      setShortlistCopied(true);
      if (shortlistCopyTimerRef.current) clearTimeout(shortlistCopyTimerRef.current);
      shortlistCopyTimerRef.current = setTimeout(() => setShortlistCopied(false), 2500);
    } catch {
      /* clipboard blocked in restricted context */
    }
  }, [shortlistShareUrl]);
  const activeFilterRef = useRef(filterQuery);
  useEffect(() => {
    activeFilterRef.current = filterQuery;
  }, [filterQuery]);

  useEffect(() => {
    let cancelled = false;
    const ac = new AbortController();
    setLoading(true);
    setLoadError(false);
    setPropertiesFallbackReady(false);
    setPage(1);

    const fastFallbackTimer = setTimeout(() => {
      if (!cancelled) setPropertiesFallbackReady(true);
    }, MARKETPLACE_FAST_PROPERTIES_FALLBACK_MS);

    const timeoutTimer = setTimeout(() => {
      if (!cancelled) ac.abort();
    }, MARKETPLACE_LISTINGS_TIMEOUT_MS);

    fetch(buildApiUrl(buildPagePath(1)), { signal: ac.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(`marketplace listings ${r.status}`);
        return (await r.json()) as ApiResponse;
      })
      .then((data) => {
        clearTimeout(fastFallbackTimer);
        clearTimeout(timeoutTimer);
        if (cancelled) return;
        const rawItems = Array.isArray(data.items) ? data.items : [];
        const scopedRaw = scopedTenantSlug
          ? rawItems.filter((x) => x.tenantSlug?.trim().toLowerCase() === scopedTenantSlug.toLowerCase())
          : rawItems;
        setTopHostFeatureEnabled(Boolean(data.topHostEnabled || scopedRaw.some((x) => x.topHost)));
        setServerPriceHistogram(data.priceHistogram ?? null);
        setServerSplitStays(Array.isArray(data.splitStays) ? data.splitStays : []);
        // MKT-136: paint stay cards immediately; never block initial render on per-card cover enrichment.
        setItems(scopedRaw);
        setLoading(false);
        const impressionIds = scopedRaw.map((x) => Number(x.id)).filter((id) => Number.isFinite(id) && id > 0);
        if (impressionIds.length > 0) {
          void recordMarketplaceFunnelEvent({
            eventType: 'SearchImpression',
            listingIds: impressionIds,
            city: searchParams.get('city') || searchParams.get('destination') || undefined,
          });
        }
        setTotal(
          scopedTenantSlug
            ? (scopedRaw.length !== rawItems.length ? scopedRaw.length : (typeof data.total === 'number' ? data.total : scopedRaw.length))
            : (typeof data.total === 'number' ? data.total : scopedRaw.length),
        );
        // Enrich missing covers in the background without blocking first paint.
        void enrichMarketplaceCoverItems(scopedRaw).then((enriched) => {
          if (cancelled) return;
          const coverById = new Map(enriched.map((it) => [it.id, it.coverImageUrl]));
          setItems((prev) =>
            prev.map((it) => {
              const nextCover = coverById.get(it.id);
              return nextCover && nextCover !== it.coverImageUrl ? { ...it, coverImageUrl: nextCover } : it;
            }),
          );
        });
      })
      .catch(() => {
        clearTimeout(fastFallbackTimer);
        clearTimeout(timeoutTimer);
        if (!cancelled) {
          const fallbackProps = marketplacePropertiesRef.current;
          if (ac.signal.aborted && fallbackProps.length > 0) {
            const mapped = mapMarketplacePropertiesToItems(fallbackProps);
            const scopedMapped = scopedTenantSlug
              ? mapped.filter((x) => x.tenantSlug?.trim().toLowerCase() === scopedTenantSlug.toLowerCase())
              : mapped;
            if (scopedMapped.length > 0) {
              setItems(scopedMapped);
              setTotal(scopedMapped.length);
              setLoadError(false);
              setLoading(false);
              return;
            }
          }
          setItems([]);
          setTotal(0);
          setLoadError(true);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
      clearTimeout(fastFallbackTimer);
      clearTimeout(timeoutTimer);
      ac.abort();
    };
  }, [buildPagePath, reloadKey]);

  // MKT-136: If /marketplace/properties already returned 200 while /marketplace/listings is slow (>2.5s),
  // surface real stay cards immediately instead of keeping skeletons past 26s.
  useEffect(() => {
    marketplacePropertiesRef.current = marketplaceProperties;
    if (!loading || !propertiesFallbackReady || items.length > 0 || marketplaceProperties.length === 0) return;
    const mapped = mapMarketplacePropertiesToItems(marketplaceProperties);
    const scopedMapped = scopedTenantSlug
      ? mapped.filter((x) => x.tenantSlug?.trim().toLowerCase() === scopedTenantSlug.toLowerCase())
      : mapped;
    if (scopedMapped.length > 0) {
      setItems(scopedMapped);
      setTotal(scopedMapped.length);
      setLoading(false);
    }
  }, [loading, propertiesFallbackReady, items.length, marketplaceProperties, scopedTenantSlug]);

  // TASK-101491: everything the server said exists but we have not fetched yet.
  const hasMore = !loading && items.length < total;

  const loadMore = useCallback(() => {
    if (loadingMore || !hasMore) return;
    const next = page + 1;
    const requestFilter = filterQuery;
    setLoadingMore(true);
    fetch(buildApiUrl(buildPagePath(next)))
      .then(async (r) => (r.ok ? ((await r.json()) as ApiResponse) : null))
      .then(async (data) => {
        if (!data) return;
        // TASK-101875: discard a stale next-page response when the filter changed while it
        // was in flight. The page-1 effect has already reset items/page/total for the new
        // filter, so appending here would mix old-filter listings into the fresh grid and
        // desynchronise `page` for the next request.
        if (activeFilterRef.current !== requestFilter) return;
        const enriched = await enrichMarketplaceCoverItems(data.items ?? []);
        const seen = new Set(items.map((i) => i.id));
        const fresh = enriched.filter((i) => !seen.has(i.id));
        if (fresh.length === 0) {
          // Ranking is score-based and can shift between requests, so a page can come back
          // entirely deduped. Settle the total to what we actually hold rather than leaving a
          // button that can never add anything.
          setTotal(items.length);
          return;
        }
        setItems((prev) => [...prev, ...fresh]);
        setPage(next);
      })
      .catch(() => {
        /* keep what is already rendered; the control stays available for a retry */
      })
      .finally(() => setLoadingMore(false));
  }, [buildPagePath, filterQuery, hasMore, items, loadingMore, page]);

  // TASK-10298999: one checkout quote per card, for the searched dates when given (tonight otherwise).
  const cardStay = useMemo(() => {
    const g = Number(searchParams.get('guests'));
    return {
      checkIn: searchParams.get('checkIn'),
      checkOut: searchParams.get('checkOut'),
      guests: Number.isFinite(g) && g > 0 ? Math.floor(g) : null,
    };
  }, [searchParams]);
  const cardPrices = useMarketplaceCardPrices(items, cardStay);
  const selectedStayNights = useMemo(
    () => countMarketplaceStayNights(cardStay.checkIn, cardStay.checkOut),
    [cardStay.checkIn, cardStay.checkOut],
  );
  const hasSelectedStayDates = selectedStayNights != null && selectedStayNights > 0;
  // MKT-140: One-tap trip-intent discovery pills ("Available tonight" & "Monthly stays (28+ nights)")
  const isAvailableTonightActive = useMemo(
    () => isTonightDateRange(cardStay.checkIn, cardStay.checkOut),
    [cardStay.checkIn, cardStay.checkOut],
  );
  const isMonthlyStayActive = useMemo(
    () => isMonthlyStayWindow(cardStay.checkIn, cardStay.checkOut, searchParams.get('flexLength')),
    [cardStay.checkIn, cardStay.checkOut, searchParams],
  );
  const handleToggleAvailableTonight = useCallback(() => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (isTonightDateRange(prev.get('checkIn'), prev.get('checkOut'))) {
        next.delete('checkIn');
        next.delete('checkOut');
      } else {
        const range = getTonightDateRange();
        next.set('checkIn', range.checkIn);
        next.set('checkOut', range.checkOut);
        next.delete('flexDays');
        next.delete('flexLength');
        next.delete('flexMonths');
      }
      return next;
    }, { replace: true });
  }, [setSearchParams]);
  const handleToggleMonthlyStays = useCallback(() => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (isMonthlyStayWindow(prev.get('checkIn'), prev.get('checkOut'), prev.get('flexLength'))) {
        next.delete('checkIn');
        next.delete('checkOut');
        if (prev.get('flexLength') === 'month') next.delete('flexLength');
      } else {
        const range = getMonthlyStayDateRange();
        next.set('checkIn', range.checkIn);
        next.set('checkOut', range.checkOut);
        next.delete('flexDays');
        next.delete('flexLength');
        next.delete('flexMonths');
      }
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  // MKT-135: Hydrate Wave 20 marketplace badges & verified review photos strictly from real candidate fields
  useEffect(() => {
    if (!items.length) {
      setWave20PerksById((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      setWave20ReplyBadgeByTenant((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      setWave20VerifiedPhotos((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    const ac = new AbortController();
    let cancelled = false;

    const perkCandidates = items.filter(
      (it) =>
        Boolean(it.mealPlanCode?.trim()) ||
        (Array.isArray(it.mealPlanCodes) && it.mealPlanCodes.length > 0) ||
        (Array.isArray(it.packageInclusions) && it.packageInclusions.length > 0),
    );
    if (perkCandidates.length > 0) {
      void Promise.all(
        perkCandidates.slice(0, 20).map(async (it) => {
          const mp = it.mealPlanCode?.trim() || it.mealPlanCodes?.[0] || null;
          const perks = await deriveIncludedPerksApi(mp, it.packageInclusions ?? null, ac.signal);
          return [it.id, perks] as const;
        }),
      ).then((entries) => {
        if (cancelled) return;
        const map: Record<number, IncludedPerkItem[]> = {};
        for (const [id, perks] of entries) {
          if (perks.length > 0) map[id] = perks;
        }
        setWave20PerksById(map);
      });
    } else {
      setWave20PerksById((prev) => (Object.keys(prev).length === 0 ? prev : {}));
    }

    const hostRespCandidates = new Map<string, MarketplaceItem>();
    for (const it of items) {
      const slug = it.tenantSlug?.trim().toLowerCase();
      if (slug && Array.isArray(it.replyMinutesSamples) && it.replyMinutesSamples.length >= 5 && !hostRespCandidates.has(slug)) {
        hostRespCandidates.set(slug, it);
      }
    }
    if (hostRespCandidates.size > 0) {
      void Promise.all(
        Array.from(hostRespCandidates.entries()).map(async ([slug, it]) => {
          const resp = await computeHostResponsivenessApi(
            {
              hostTenantId: it.tenantId ?? it.id,
              replyMinutesSamples: it.replyMinutesSamples ?? [],
              confirmedBookings: it.confirmedBookingsCount ?? 0,
              totalBookingRequests: it.totalBookingRequestsCount ?? 0,
            },
            ac.signal,
          );
          return [slug, resp?.hasSufficientSample && resp.replySpeedBadge ? resp.replySpeedBadge : null] as const;
        }),
      ).then((entries) => {
        if (cancelled) return;
        const map: Record<string, string> = {};
        for (const [slug, badge] of entries) {
          if (badge) map[slug] = badge;
        }
        setWave20ReplyBadgeByTenant(map);
      });
    } else {
      setWave20ReplyBadgeByTenant((prev) => (Object.keys(prev).length === 0 ? prev : {}));
    }

    const photoCandidates = items.flatMap((it) => (Array.isArray(it.reviewPhotos) ? it.reviewPhotos : []));
    if (photoCandidates.length > 0) {
      void filterVerifiedReviewPhotosApi(photoCandidates, ac.signal).then((photos) => {
        if (!cancelled) setWave20VerifiedPhotos(photos);
      });
    } else {
      setWave20VerifiedPhotos((prev) => (prev.length === 0 ? prev : []));
    }

    return () => {
      cancelled = true;
      ac.abort();
    };
  }, [items]);

  // MKT-132 / MKT-135: Combined multi-room group search when guests exceed single-room capacity (uses server quotes only)
  useEffect(() => {
    const requestedGuests = cardStay.guests ?? 0;
    if (requestedGuests < 2 || items.length < 2) {
      setWave20GroupMatches((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    const candidates = items
      .filter((it) => typeof it.propertyId === 'number' && it.propertyId > 0)
      .map((it) => {
        const quoted = cardPrices.get(it.id);
        const quoteInr =
          quoted?.status === 'ready'
            ? quoted.display.total
            : typeof it.matchedTotalPrice === 'number' && it.matchedTotalPrice > 0
              ? it.matchedTotalPrice
              : it.pricePerNight;
        return {
          propertyId: it.propertyId!,
          propertyName: it.propertyName || it.tenantName || it.title,
          listingId: it.id,
          listingName: it.title,
          maxGuests: it.maxGuests,
          allInQuoteInr: quoteInr,
          clusterRole: it.clusterRole ?? null,
          parentListingId: it.parentListingId ?? null,
        };
      })
      .filter((c) => c.allInQuoteInr > 0);

    if (candidates.length < 2) {
      setWave20GroupMatches((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    const ac = new AbortController();
    let cancelled = false;
    void fetchCombinedGroupSearchApi(requestedGuests, candidates, ac.signal).then((matches) => {
      if (!cancelled) setWave20GroupMatches(matches);
    });
    return () => {
      cancelled = true;
      ac.abort();
    };
  }, [items, cardStay.guests, cardPrices]);

  const visibleItems = useMemo(() => {
    let result = items;

    // TASK-1040503 / TASK-1040510: Defense-in-depth tenant isolation when marketplace root is opened with ?tenant=<slug>.
    if (scopedTenantSlug) {
      const targetSlug = scopedTenantSlug.toLowerCase();
      result = result.filter((item) => item.tenantSlug?.trim().toLowerCase() === targetSlug);
    }

    // TASK-1039952 / TASK-1039951: get calculated display/quoted price for listing
    const getItemPrice = (item: MarketplaceItem): number => {
      const cardPrice = cardPrices.get(item.id);
      if (cardPrice && cardPrice.status === 'ready' && cardPrice.display.realNightly != null) {
        return cardPrice.display.realNightly;
      }
      return item.pricePerNight;
    };

    // TASK-1040277: Server-side GET /marketplace/listings?category=... already filters on authoritative
    // Listing.Type / Property.Type (RankingScoreService). Do not re-filter with client-side badge heuristics
    // that drop valid server-matched rooms/suites/hotels.

    if (onlyWithGuestPhotos && wave20VerifiedPhotos.length > 0) {
      const verifiedReviewIds = new Set(wave20VerifiedPhotos.map((p) => p.reviewId));
      result = result.filter(
        (item) =>
          Array.isArray(item.reviewPhotos) &&
          item.reviewPhotos.some((rp) => verifiedReviewIds.has(rp.reviewId)),
      );
    }

    if (topHostFeatureEnabled && topHostFilter) {
      result = result.filter((item) => item.topHost === true);
    }

    if (selfCheckIn) {
      result = result.filter((item) => hasListingSelfCheckIn(item));
    }

    if (minBedrooms != null) {
      result = result.filter((item) => typeof item.bedrooms === 'number' && item.bedrooms >= minBedrooms);
    }
    if (minBeds != null) {
      result = result.filter((item) => typeof item.beds === 'number' && item.beds >= minBeds);
    }
    if (minBathrooms != null) {
      result = result.filter((item) => typeof item.bathrooms === 'number' && item.bathrooms >= minBathrooms);
    }
    if (minRating != null) {
      result = result.filter(
        (item) =>
          item.rating != null &&
          item.rating >= 4 &&
          item.rating >= minRating &&
          (item.reviewCount == null || item.reviewCount > 0),
      );
    }
    if (instantBook) {
      result = result.filter((item) => item.isInstantBookable === true);
    }
    if (eventsAllowed) {
      result = result.filter((item) => item.eventsAllowed === true);
    }
    if (smokingAllowed) {
      result = result.filter((item) => item.smokingAllowed === true);
    }
    if (workation) {
      result = result.filter((item) => hasListingWorkation(item));
    }
    if (couplesWelcome) {
      result = result.filter((item) => item.couplesWelcome === true);
    }
    if (localIdAccepted) {
      result = result.filter((item) => item.localIdAccepted === true);
    }
    if (paymentTiming) {
      result = result.filter((item) => {
        if (paymentTiming === 'pay_at_property') return item.paymentTiming === 'pay_at_property';
        if (paymentTiming === 'partial_advance') return item.paymentTiming === 'partial_advance';
        return (
          item.paymentTiming === 'pay_at_property' || item.paymentTiming === 'partial_advance'
        );
      });
    }

    if (gstInvoiceAssured) {
      result = result.filter((item) => item.isGstRegistered === true);
    }
    if (ecoCertified) {
      result = result.filter((item) => item.isEcoCertified === true);
    }

    if (freeCancellation) {
      result = result.filter((item) => item.hasFreeCancellation !== false);
    }

    if (selectedMealPlan) {
      result = result.filter((item) => {
        const badges = buildMarketplaceMealBadges(item);
        if (selectedMealPlan === 'breakfast') {
          return (
            item.hasBreakfastIncluded === true ||
            item.hasBreakfastOptional === true ||
            Boolean(item.mealPlanCodes?.some((c) => ['CP', 'MAP', 'AP'].includes(c.toUpperCase())))
          );
        }
        if (selectedMealPlan === 'cp') {
          return badges.some((b) => b.code === 'cp') || item.hasBreakfastIncluded === true;
        }
        return badges.some((b) => b.code === selectedMealPlan);
      });
    }

    if (minPrice != null || maxPrice != null) {
      result = result.filter((item) => {
        // TASK-1039951: Price range filtering qualifies positive rates only and uses calculated display/quoted price
        const price = getItemPrice(item);
        if (typeof price !== 'number' || price <= 0) return false;
        if (minPrice != null && price < minPrice) return false;
        if (maxPrice != null && price > maxPrice) return false;
        return true;
      });
    }

    // MKT-104: the Pet Friendly pill was already filtered by the server (petFriendly=true); a title-text guess would drop real matches.
    if (selectedAmenities.length > 0) {
      // MKT-114: every selected pill must match (AND). Pills the server already filters on as flags stay out of the
      // client match. Pills with master codes match those exact codes (same set the server used) when the item has
      // amenityCodes; otherwise the older text guess applies.
      for (const label of selectedAmenities) {
        if (isPetFriendlyPill(label) || isFamilyFriendlyPill(label) || serverAccessibilityCodeFor(label)) continue;
        const codes = serverAmenityCodesFor(label);
        result = result.filter((item) =>
          codes.length > 0 && Array.isArray(item.amenityCodes)
            ? item.amenityCodes.some((c) => typeof c === 'string' && codes.includes(c.trim().toLowerCase()))
            : matchesAmenityFilter(item, label),
        );
      }
    }

    if (sortBy === 'price_asc') {
      return [...result].sort((a, b) => getItemPrice(a) - getItemPrice(b));
    }
    if (sortBy === 'price_desc') {
      return [...result].sort((a, b) => getItemPrice(b) - getItemPrice(a));
    }
    if (sortBy === 'rating_desc') {
      return [...result].sort((a, b) => {
        const ratingA = a.rating ?? 0;
        const ratingB = b.rating ?? 0;
        if (ratingB !== ratingA) return ratingB - ratingA;
        return (b.reviewCount ?? 0) - (a.reviewCount ?? 0);
      });
    }

    if (sortBy === 'distance_asc' || (nearSearch && sortBy === 'recommended')) {
      const distOf = (it: MarketplaceItem): number => {
        if (typeof it.distanceKm === 'number' && Number.isFinite(it.distanceKm)) return it.distanceKm;
        if (nearSearch && typeof it.latitude === 'number' && typeof it.longitude === 'number') {
          return computeHaversineKm(nearSearch.lat, nearSearch.lng, it.latitude, it.longitude);
        }
        return Number.POSITIVE_INFINITY;
      };
      return [...result].sort((a, b) => distOf(a) - distOf(b));
    }

    // GUEST-033: a 1-2 guest search lists homes sized for them first (stable; no change for 3+ guests).
    return sizedForPartyFirst(result, cardStay.guests);
  }, [items, category, topHostFilter, selfCheckIn, minBedrooms, minBeds, minBathrooms, minRating, instantBook, eventsAllowed, smokingAllowed, workation, couplesWelcome, localIdAccepted, paymentTiming, gstInvoiceAssured, ecoCertified, freeCancellation, selectedMealPlan, minPrice, maxPrice, selectedAmenity, selectedAmenities, serverPetFriendly, serverFamilyFriendly, serverAccessibility, cardStay.guests, sortBy, cardPrices, nearSearch, onlyWithGuestPhotos, wave20VerifiedPhotos]);

  // MKT-072: Paired split stays for >= 4 night searches when exact full-stretch results < 3
  const splitStayPairs = useMemo(() => {
    if (serverSplitStays.length > 0) return serverSplitStays;
    const checkIn = searchParams.get('checkIn');
    const checkOut = searchParams.get('checkOut');
    if (!checkIn || !checkOut) return [];
    if (visibleItems.length >= 3) return [];
    return buildClientSplitStayPairs(items, checkIn, checkOut, cardStay.guests ?? 2, 5);
  }, [serverSplitStays, searchParams, visibleItems.length, items, cardStay.guests]);

  // TASK-4511: honest trust-strip numbers — derived entirely from the real /marketplace/listings
  // response already fetched above. No fabricated/urgency copy.
  const verifiedHomesCount = useMemo(
    () => items.filter((item) => item.hasVerifiedPhotos).length,
    [items],
  );

  // TL-PROP / MKT-020: fetch the canonical marketplace properties endpoint for map pins,
  // forwarding active city/location, checkIn, checkOut, and guests query parameters.
  const propertiesQuery = useMemo(() => {
    const p = new URLSearchParams();
    if (scopedTenantSlug) p.set('tenant', scopedTenantSlug);
    // TASK-1040072: no pageSize here - fetchAllMarketplacePages adds page + pageSize (server max 100).
    const activeCity =
      query.trim() ||
      searchParams.get('city')?.trim() ||
      searchParams.get('destination')?.trim() ||
      '';
    if (activeCity) p.set('city', activeCity);
    const checkIn = searchParams.get('checkIn');
    if (checkIn) p.set('checkIn', checkIn);
    const checkOut = searchParams.get('checkOut');
    if (checkOut) p.set('checkOut', checkOut);
    const flexDays = parseFlexDays(searchParams.get('flexDays'));
    if (flexDays > 0 && checkIn && checkOut) {
      p.set('flexDays', String(flexDays));
    }
    const flexLength = parseFlexLength(searchParams.get('flexLength'));
    if (flexLength && !checkIn && !checkOut) {
      p.set('flexLength', flexLength);
      const flexMonths = parseFlexMonths(searchParams.get('flexMonths'));
      if (flexMonths.length > 0) p.set('flexMonths', flexMonths.join(','));
    }
    const guests = searchParams.get('guests');
    if (guests) p.set('guests', guests);
    if (category !== 'all') p.set('category', category);
    if (serverAmenityGroupsParam) p.set('amenityGroups', serverAmenityGroupsParam);
    if (serverPetFriendly) p.set('petFriendly', 'true');
    if (serverFamilyFriendly) p.set('familyFriendly', 'true');
    if (serverAccessibility) p.set('accessibility', serverAccessibility);
    if (freeCancellation) p.set('freeCancellation', 'true');
    if (selectedMealPlan) p.set('mealPlan', selectedMealPlan);
    if (topHostFilter) p.set('topHost', 'true');
    if (selfCheckIn) p.set('selfCheckIn', 'true');
    if (minBedrooms != null) p.set('minBedrooms', String(minBedrooms));
    if (minBeds != null) p.set('minBeds', String(minBeds));
    if (minBathrooms != null) p.set('minBathrooms', String(minBathrooms));
    if (minRating != null) p.set('minRating', String(minRating));
    if (instantBook) p.set('instantBook', 'true');
    if (eventsAllowed) p.set('eventsAllowed', 'true');
    if (smokingAllowed) p.set('smokingAllowed', 'true');
    if (workation) p.set('workation', 'true');
    if (couplesWelcome) p.set('couplesWelcome', 'true');
    if (localIdAccepted) p.set('localIdAccepted', 'true');
    if (paymentTiming) p.set('paymentTiming', paymentTiming);
    if (mapBounds) {
      p.set('swLat', String(mapBounds.swLat));
      p.set('swLng', String(mapBounds.swLng));
      p.set('neLat', String(mapBounds.neLat));
      p.set('neLng', String(mapBounds.neLng));
    }
    return p.toString();
  }, [query, searchParams, category, serverAmenityGroupsParam, serverPetFriendly, serverFamilyFriendly, serverAccessibility, freeCancellation, selectedMealPlan, topHostFilter, selfCheckIn, minBedrooms, minBeds, minBathrooms, minRating, instantBook, eventsAllowed, smokingAllowed, workation, couplesWelcome, localIdAccepted, paymentTiming, mapBounds]);

  useEffect(() => {
    let cancelled = false;
    fetchAllMarketplacePages<MarketplacePropertyApi>({
      buildUrl: (page, pageSize) =>
        buildApiUrl(`/marketplace/properties?${propertiesQuery}&page=${page}&pageSize=${pageSize}`),
      readPage: (json) => ({ rows: Array.isArray(json) ? (json as MarketplacePropertyApi[]) : [] }),
      rowKey: (row) => `${row.propertyId}:${row.listingId}`,
      shouldStop: () => cancelled,
    })
      .then((rows) => {
        if (cancelled) return;
        setMarketplaceProperties(rows ?? []);
      })
      .catch(() => {
        if (!cancelled) setMarketplaceProperties([]);
      });
    return () => {
      cancelled = true;
    };
  }, [propertiesQuery]);

  // TASK-102058 / MKT-020: pin hrefs carry the active search criteria, and mapPins
  // intersects with active city, price, and category filters so Map (N) matches active filters.
  const mapPins = useMemo(() => {
    const activeCityFilter = (
      query.trim() ||
      searchParams.get('city')?.trim() ||
      searchParams.get('destination')?.trim() ||
      ''
    ).toLowerCase();
    const hasPriceOrCategoryFilter =
      minPrice != null || maxPrice != null || category !== 'all' || Boolean(selectedAmenity);
    const visibleListingIds = new Set(visibleItems.map((item) => item.id));
    const allLoadedListingIds = new Set(items.map((item) => item.id));

    const seen = new Map<number, MapPin>();
    for (const row of marketplaceProperties) {
      if (row.latitude == null || row.longitude == null) continue;
      if (scopedTenantSlug && row.tenantSlug?.trim().toLowerCase() !== scopedTenantSlug.toLowerCase()) continue;
      if (seen.has(row.propertyId)) continue;

      if (activeCityFilter) {
        const rowText = `${row.propertyName ?? ''} ${row.propertyAddress ?? ''} ${row.listingName ?? ''}`.toLowerCase();
        const matchesCityText = rowText.includes(activeCityFilter);
        const matchesVisibleListing = visibleListingIds.has(row.listingId);
        if (allLoadedListingIds.has(row.listingId)) {
          if (!matchesVisibleListing && !matchesCityText) continue;
        } else if (!matchesCityText && !matchesVisibleListing) {
          continue;
        }
      }

      if (hasPriceOrCategoryFilter && !loading) {
        if (!visibleListingIds.has(row.listingId)) continue;
      }

      const matchedListing = items.find((it) => it.id === row.listingId);
      const quoted = cardPrices.get(row.listingId);
      const pinPriceAmount =
        quoted?.status === 'ready'
          ? quoted.display.realNightly
          : matchedListing && matchedListing.pricePerNight > 0
            ? matchedListing.pricePerNight
            : null;
      const priceLabel =
        pinPriceAmount != null && pinPriceAmount > 0
          ? formatCurrency(pinPriceAmount, { maximumFractionDigits: 0 })
          : undefined;

      seen.set(row.propertyId, {
        id: `mp-${row.propertyId}`,
        lat: Number(row.latitude),
        lng: Number(row.longitude),
        title: row.propertyName || row.listingName || t('sweep.property', { propertyId: row.propertyId }),
        subtitle: row.propertyAddress ?? undefined,
        priceLabel,
        coverImageUrl: matchedListing ? (sanitizeGuestImageUrl(matchedListing.coverImageUrl) ?? undefined) : undefined,
        rating: matchedListing?.rating ?? null,
        reviewCount: matchedListing?.reviewCount ?? null,
        propertyType: matchedListing?.accommodationType ?? 'Homestay',
        href: row.tenantSlug
          ? marketplaceListingPath(
              {
                id: row.listingId,
                title: row.listingName || row.propertyName || t('sweep.listing', { listingId: row.listingId }),
                tenantSlug: row.tenantSlug,
              },
              searchSuffix,
            )
          : buildHomeUnitPath(getPropertySlug({ property_name: row.listingName }), row.listingId),
      });
    }
    return Array.from(seen.values());
  }, [
    cardPrices,
    category,
    items,
    loading,
    marketplaceProperties,
    maxPrice,
    minPrice,
    query,
    searchParams,
    searchSuffix,
    visibleItems,
    scopedTenantSlug,
  ]);

  return (
    <>
    <section className="marketplace-homepage" data-testid="marketplace-homepage">
      {/* TASK-1876: SEO meta for marketplace homepage.
          TASK-101960: self-referencing absolute canonical + og:site_name pinned to the
          shipped brand baseline (MARKETPLACE_BRAND_BASELINE), mirroring Home.tsx's
          getPublicSiteOrigin() canonical pattern. */}
      {/* MKT-002: `Listings.PhotosVerifiedAt` is unset on 0 of 136 prod listings — "Verified"
          copy here asserted a verification that has never happened. */}
      <SEO
        title={t('r5.mkt.seoTitle')}
        description={t('r5.mkt.seoDescription')}
        url={`${getPublicSiteOrigin()}/`}
        siteName={MARKETPLACE_BRAND_BASELINE}
      />
      <h1 className="text-2xl sm:text-3xl font-bold text-text-primary">{t('marketplace.title')}</h1>
      {/* TASK-101317 / MKT-002: no verification is required to list here, so never claim "verified hosts".
          Matches the SEO description, which MKT-002 already corrected. */}
      <p className="mt-1 sm:mt-2 text-sm sm:text-base text-text-body marketplace-mobile-hide-chrome">{t('marketplace.subtitle')}</p>

      {/* TASK-4511: trust strip — real computed numbers only, no fabricated stats/urgency. */}
      {!loading && items.length > 0 && (
        <div
          data-testid="marketplace-trust-strip"
          className="mt-2 sm:mt-4 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-sm text-text-muted marketplace-mobile-hide-chrome"
        >
          {/* MKT-002: `Listings.PhotosVerifiedAt` is unset on 0 of 136 prod listings today, so
              this item would always read "0 Verified homes" — an unearned trust claim. Omit it
              entirely rather than show a zero; it reappears the moment any listing is verified. */}
          {verifiedHomesCount > 0 && (
            <>
              <span>{t('marketplace.verifiedHomes', { count: formatNumber(verifiedHomesCount) })}</span>
              <span aria-hidden>·</span>
            </>
          )}
          {/* GUEST-189: clarify mapped property locations vs total listings whenever multiple listings share properties */}
          {mapPins.length > 0 && mapPins.length !== (total || items.length) && (
            <>
              <span data-testid="marketplace-properties-count">
                {t(
                  mapPins.length === 1
                    ? 'marketplace.propertiesCountSingular'
                    : 'marketplace.propertiesCountPlural',
                  { count: formatNumber(mapPins.length) },
                )}
              </span>
              <span aria-hidden>·</span>
            </>
          )}
          {/* TASK-101491: the server's total, not the number loaded so far - this read "20
              listings" while the API reported 27. `verifiedHomesCount` above stays a count of
              LOADED items on purpose: it is a trust signal, and undercounting it is the safe
              direction (never claim verification we have not observed). */}
          <span>{t('marketplace.listingsCount', { count: formatNumber(total || items.length) })}</span>
          <span aria-hidden>·</span>
          <span className="font-medium text-emerald-700">{t('marketplace.bookDirectOwner')}</span>
          {hasOnlinePaymentRail() ? (
            <>
              <span aria-hidden>·</span>
              <span>{t('marketplace.feeShownBeforePayment')}</span>
            </>
          ) : null}
        </div>
      )}

      <div className="mt-3 sm:mt-4">
        <AirbnbSearchBar preserveFlowPointerTargets compactMobile />
        <NaturalLanguageFilterChips />
      </div>

      <div className="marketplace-controls">
        <details
          className="marketplace-secondary"
          data-testid="marketplace-secondary-filters"
          aria-label={t('searchPage.filters')}
          open={filtersOpen}
          onToggle={(event) => {
            setFiltersOpen(event.currentTarget.open);
          }}
        >
          <summary
            ref={filtersSummaryRef}
            data-testid="marketplace-mobile-filters-chip"
            aria-expanded={filtersOpen}
            onClick={(event) => {
              event.preventDefault();
              setFiltersOpen((prev) => !prev);
            }}
          >
            {t('searchPage.filters')}
            {(() => {
              const count = [
                category !== 'all',
                Boolean(selectedAmenity),
                freeCancellation,
                Boolean(selectedMealPlan),
                topHostFilter,
                selfCheckIn,
                minBedrooms != null,
                minBeds != null,
                minBathrooms != null,
                minRating != null,
                instantBook,
                eventsAllowed,
                smokingAllowed,
                workation,
                couplesWelcome,
                localIdAccepted,
                paymentTiming != null,
                Boolean(selectedTheme),
                gstInvoiceAssured,
                ecoCertified,
                dealsOnly,
                Boolean(mapBounds),
                Boolean(query.trim()),
                Boolean(minPriceInput),
                Boolean(maxPriceInput),
              ].filter(Boolean).length;
              return count > 0 ? ` · ${t('marketplace.applied')} (${count})` : '';
            })()}
          </summary>
          {/* GUEST-190: mobile bottom-sheet backdrop + accessible dialog container with sticky Apply/Close footer */}
          <div
            className="marketplace-filters-backdrop"
            data-testid="marketplace-filters-backdrop"
            aria-hidden="true"
            hidden={!filtersOpen}
            onClick={() => setFiltersOpen(false)}
          />
          <div
            ref={filtersSheetRef}
            className="marketplace-secondary-content"
            data-testid="marketplace-filters-sheet"
            role={filtersOpen ? 'dialog' : undefined}
            aria-modal={filtersOpen ? 'true' : undefined}
            aria-label={filtersOpen ? t('searchPage.filters') : undefined}
          >
            <div className="marketplace-filters-sheet-header">
              <span className="text-base font-semibold text-text-primary">{t('searchPage.filters')}</span>
              <button
                type="button"
                data-testid="marketplace-filters-close"
                aria-label={t('common.close')}
                onClick={() => {
                  setFiltersOpen(false);
                  filtersSummaryRef.current?.focus();
                }}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-border-subtle bg-bg-surface text-sm font-semibold text-text-primary hover:bg-bg-muted"
              >
                ✕
              </button>
            </div>
            <div className="marketplace-filters-sheet-body">
            {/* GUEST-190: synced >=44px 16px Sort select inside the mobile Filters sheet so mobile travelers can sort without leaving the drawer */}
            <div className="mb-3 flex flex-col gap-1.5 md:hidden">
              <label htmlFor="marketplace-mobile-sheet-sort" className="text-xs font-semibold text-text-muted">
                {t('marketplace.sortBy')}
              </label>
              <select
                id="marketplace-mobile-sheet-sort"
                data-testid="marketplace-mobile-sheet-sort"
                aria-label={t('marketplace.sortListings')}
                value={sortBy}
                onChange={(e) => handleSortChange(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-3 py-1.5 text-base font-medium text-text-primary shadow-sm focus:outline-none focus:ring-2 focus:ring-[var(--cta-primary)] cursor-pointer"
              >
                <option value="recommended">{t('marketplace.sortRecommended')}</option>
                {nearSearch && <option value="distance_asc">{t('marketplace.sortDistance')}</option>}
                <option value="price_asc">{t('marketplace.sortPriceAsc')}</option>
                <option value="price_desc">{t('marketplace.sortPriceDesc')}</option>
                <option value="rating_desc">{t('marketplace.sortRatingDesc')}</option>
                <option value="newest">{t('w4d3.sortNewest')}</option>
              </select>
            </div>
            {/* MKT-142: "Recommended for you" filter shortcuts inside the filter drawer from recent searches (zero PII) */}
            {recentFilterPrefs.length > 0 && (
              <div
                className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200/80 bg-amber-50/60 p-2.5"
                role="group"
                aria-label={t('marketplace.recommendedForYouAria')}
                data-testid="marketplace-recommended-filters"
              >
                <span className="text-xs font-semibold text-amber-950">
                  {t('marketplace.recommendedForYou')}:
                </span>
                {recentFilterPrefs.map((entry) => {
                  const def = MARKETPLACE_FILTER_PREF_DEFS[entry.id];
                  if (!def) return null;
                  const active = isRecommendedPrefActive(entry.id);
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      data-testid={`marketplace-recommended-chip-${entry.id}`}
                      aria-pressed={active}
                      onClick={() => handleToggleRecommendedPref(entry.id)}
                      className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-black bg-black text-white shadow-sm'
                          : 'border-amber-200 bg-white text-text-primary hover:border-amber-400'
                      }`}
                    >
                      <span aria-hidden="true">{def.icon}</span>
                      <span>{t(def.i18nKey)}</span>
                    </button>
                  );
                })}
              </div>
            )}
            <div className="marketplace-refinements">
        <input
          aria-label={t('marketplace.searchByCity')}
          data-testid="marketplace-search"
          className="min-h-[44px] rounded-xl border border-border px-4 py-2 text-base sm:text-sm"
          placeholder={t('marketplace.searchByCity')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      <AmenityFilterPills
        pills={AMENITY_ROW_PILLS}
        selectedAmenity={selectedAmenity}
        onSelectAmenity={handleAmenityChange}
        freeCancellation={freeCancellation}
        onToggleFreeCancellation={handleToggleFreeCancellation}
        breakfastIncluded={breakfastIncluded}
        onToggleBreakfastIncluded={handleToggleBreakfastIncluded}
        showTopHost={topHostFeatureEnabled}
        topHost={topHostFeatureEnabled && topHostFilter}
        onToggleTopHost={handleToggleTopHost}
        selfCheckIn={selfCheckIn}
        onToggleSelfCheckIn={handleToggleSelfCheckIn}
        minRating={minRating}
        onSelectMinRating={handleMinRatingChange}
        instantBook={instantBook}
        onToggleInstantBook={() => handleToggleBooleanParam('instantBook', instantBook)}
        workation={workation}
        onToggleWorkation={() => handleToggleBooleanParam('workation', workation)}
        couplesWelcome={couplesWelcome}
        onToggleCouplesWelcome={() => handleToggleBooleanParam('couplesWelcome', couplesWelcome)}
        paymentTiming={paymentTiming}
        onSelectPaymentTiming={handlePaymentTimingChange}
        gstInvoiceAssured={gstInvoiceAssured}
        onToggleGstInvoiceAssured={() => handleToggleBooleanParam('gstInvoiceAssured', gstInvoiceAssured)}
        ecoCertified={ecoCertified}
        onToggleEcoCertified={() => handleToggleBooleanParam('ecoCertified', ecoCertified)}
        dealsOnly={dealsOnly}
        onToggleDealsOnly={() => handleToggleBooleanParam('dealsOnly', dealsOnly)}
      />
        {/* MKT-127: Full hospitality meal-plan & dietary filter pills (CP, MAP, AP, Pure Veg, In-Villa Chef) */}
        <div
          className="mt-2 flex flex-wrap items-center gap-2"
          data-testid="marketplace-meal-plan-filters"
        >
          {MARKETPLACE_MEAL_PLAN_FILTERS.map((opt) => {
            const active = selectedMealPlan === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                aria-pressed={active}
                data-testid={`marketplace-meal-filter-${opt.code}`}
                onClick={() => handleSelectMealPlan(opt.code)}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-amber-700 bg-amber-700 text-white'
                    : 'border-border bg-bg-surface text-text-primary hover:bg-bg-muted'
                }`}
              >
                <span aria-hidden="true">{opt.icon}</span>
                <span>{t(opt.i18nKey)}</span>
              </button>
            );
          })}
        </div>
        <AccessibilityFilterCheckboxes selectedAmenity={selectedAmenity} onSelectAmenity={handleAmenityChange} />

        <PriceRangeHistogram
          histogram={effectivePriceHistogram}
          minPriceInput={minPriceInput}
          maxPriceInput={maxPriceInput}
          onMinPriceChange={handleMinPriceInputChange}
          onMaxPriceChange={handleMaxPriceInputChange}
          onClear={handleClearPrice}
        />

        {/* MKT-064: Bedrooms, Beds, and Bathrooms steppers */}
        <div
          className="mt-3 flex flex-wrap items-center gap-4"
          data-testid="marketplace-filter-rooms-steppers"
        >
          {(
            [
              { key: 'minBedrooms', label: t('marketplace.bedrooms'), value: minBedrooms },
              { key: 'minBeds', label: t('marketplace.beds'), value: minBeds },
              { key: 'minBathrooms', label: t('marketplace.bathrooms'), value: minBathrooms },
            ] as const
          ).map(({ key, label, value }) => (
            <div key={key} className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-text-muted">{label}:</span>
              {([null, 1, 2, 3, 4] as const).map((opt) => {
                const active = value === opt;
                return (
                  <button
                    key={opt ?? 'any'}
                    type="button"
                    data-testid={`marketplace-filter-${key}-${opt ?? 'any'}`}
                    aria-pressed={active}
                    onClick={() => handleRoomCountFilterChange(key, opt)}
                    className={`min-h-[44px] min-w-[44px] rounded-full px-3 py-1 text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-black text-white border-black'
                        : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
                    }`}
                  >
                    {opt == null ? t('marketplace.any') : `${formatNumber(opt)}+`}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {/* MKT-065: Guest review score threshold selector (>= 4★ visible review rule) */}
        <div
          className="mt-3 flex flex-wrap items-center gap-1.5"
          data-testid="marketplace-filter-min-rating"
        >
          <span className="text-xs font-semibold text-text-muted">{t('marketplace.guestRating')}:</span>
          {([null, 4.0, 4.5, 4.8] as const).map((opt) => {
            const active = minRating === opt;
            return (
              <button
                key={opt ?? 'any'}
                type="button"
                data-testid={`marketplace-filter-min-rating-option-${opt == null ? 'any' : String(opt).replace('.', '')}`}
                aria-pressed={active}
                onClick={() => handleMinRatingChange(opt)}
                className={`min-h-[44px] rounded-full px-3.5 py-1 text-xs font-medium border transition-colors ${
                  active
                    ? 'bg-black text-white border-black'
                    : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
                }`}
              >
                {opt == null ? t('marketplace.any') : `${opt.toFixed(1)}★+`}
              </button>
            );
          })}
        </div>

        {/* MKT-066: House rules toggles (Events allowed, Smoking allowed) */}
        <div
          className="mt-3 flex flex-wrap items-center gap-2"
          data-testid="marketplace-filter-house-rules"
        >
          <span className="text-xs font-semibold text-text-muted">{t('listingDetail.houseRules')}:</span>
          <button
            type="button"
            data-testid="marketplace-filter-events-allowed"
            aria-pressed={eventsAllowed}
            onClick={() => handleToggleBooleanParam('eventsAllowed', eventsAllowed)}
            className={`min-h-[44px] rounded-full px-3.5 py-1.5 text-xs font-medium border transition-colors ${
              eventsAllowed
                ? 'bg-black text-white border-black'
                : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
            }`}
          >
            {t('marketplace.eventsAllowed')}
          </button>
          <button
            type="button"
            data-testid="marketplace-filter-smoking-allowed"
            aria-pressed={smokingAllowed}
            onClick={() => handleToggleBooleanParam('smokingAllowed', smokingAllowed)}
            className={`min-h-[44px] rounded-full px-3.5 py-1.5 text-xs font-medium border transition-colors ${
              smokingAllowed
                ? 'bg-black text-white border-black'
                : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
            }`}
          >
            {t('marketplace.smokingAllowed')}
          </button>
        </div>

        {/* MKT-094 / MKT-103: Landmark proximity quick-filter */}
        <div
          className="mt-3 flex flex-wrap items-center gap-2"
          data-testid="marketplace-filter-landmarks"
        >
          <span className="text-xs font-semibold text-text-muted">{t('marketplace.nearLandmark')}:</span>
          {(
            [
              { id: 'baga-beach', i18nLabel: 'r5.mkt.landmarkBaga', lat: 15.5553, lng: 73.7517, radiusKm: 15 },
              { id: 'anjuna-beach', i18nLabel: 'r5.mkt.landmarkAnjuna', lat: 15.5736, lng: 73.7407, radiusKm: 15 },
              { id: 'hitec-city-metro', i18nLabel: 'r5.mkt.landmarkHitec', lat: 17.4486, lng: 78.3832, radiusKm: 15 },
              { id: 'hyd-airport', i18nLabel: 'r5.mkt.landmarkHyd', lat: 17.2403, lng: 78.4294, radiusKm: 25 },
              { id: 'blr-airport', i18nLabel: 'r5.mkt.landmarkBlr', lat: 13.1986, lng: 77.7066, radiusKm: 25 },
            ] as const
          ).map((lm) => {
            const lmLabel = t(lm.i18nLabel);
            const active = nearSearch?.label === lmLabel;
            return (
              <button
                key={lm.id}
                type="button"
                data-testid={`marketplace-landmark-${lm.id}`}
                aria-pressed={active}
                onClick={() => {
                  const next = new URLSearchParams(searchParams);
                  if (active) {
                    next.delete('nearLat');
                    next.delete('nearLng');
                    next.delete('nearLabel');
                    next.delete('radiusKm');
                  } else {
                    next.set('nearLat', String(lm.lat));
                    next.set('nearLng', String(lm.lng));
                    next.set('nearLabel', lmLabel);
                    next.set('radiusKm', String(lm.radiusKm));
                  }
                  setSearchParams(next, { replace: true });
                }}
                className={`min-h-[44px] rounded-full px-3.5 py-1.5 text-xs font-medium border transition-colors ${
                  active
                    ? 'bg-black text-white border-black'
                    : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
                }`}
              >
                {lmLabel}
              </button>
            );
          })}
        </div>

        {/* MKT-099 / MKT-103: Host spoken languages & Guest safety filters */}
        <div
          className="mt-3 flex flex-wrap items-center gap-2"
          data-testid="marketplace-filter-languages"
        >
          <span className="text-xs font-semibold text-text-muted">{t('marketplace.hostLanguages')}:</span>
          {(
            [
              { code: 'en', label: t('sweep.english') },
              { code: 'hi', label: t('sweep.hindi') },
              { code: 'te', label: t('sweep.telugu') },
              { code: 'ta', label: t('sweep.tamil') },
              { code: 'kn', label: t('sweep.kannada') },
            ] as const
          ).map((lang) => {
            const selected = (searchParams.get('languages') ?? '')
              .split(',')
              .map((s) => s.trim().toLowerCase())
              .filter(Boolean);
            const active = selected.includes(lang.code);
            return (
              <button
                key={lang.code}
                type="button"
                data-testid={`marketplace-lang-${lang.code}`}
                aria-pressed={active}
                onClick={() => {
                  const nextSet = new Set(selected);
                  if (active) nextSet.delete(lang.code);
                  else nextSet.add(lang.code);
                  const next = new URLSearchParams(searchParams);
                  if (nextSet.size > 0) next.set('languages', Array.from(nextSet).join(','));
                  else next.delete('languages');
                  setSearchParams(next, { replace: true });
                }}
                className={`min-h-[44px] rounded-full px-3.5 py-1.5 text-xs font-medium border transition-colors ${
                  active
                    ? 'bg-black text-white border-black'
                    : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
                }`}
              >
                {lang.label}
              </button>
            );
          })}
        </div>

        <div
          className="mt-3 flex flex-wrap items-center gap-2"
          data-testid="marketplace-filter-safety"
        >
          <span className="text-xs font-semibold text-text-muted">{t('marketplace.guestSafety')}:</span>
          {(
            [
              { code: 'smoke_alarm', label: t('marketplace.smokeAlarm') },
              { code: 'co_alarm', label: t('marketplace.coAlarm') },
              { code: 'fire_extinguisher', label: t('marketplace.fireExtinguisher') },
              { code: 'first_aid_kit', label: t('marketplace.firstAidKit') },
            ] as const
          ).map((item) => {
            const selected = (searchParams.get('safety') ?? '')
              .split(',')
              .map((s) => s.trim().toLowerCase())
              .filter(Boolean);
            const active = selected.includes(item.code);
            return (
              <button
                key={item.code}
                type="button"
                data-testid={`marketplace-safety-${item.code}`}
                aria-pressed={active}
                onClick={() => {
                  const nextSet = new Set(selected);
                  if (active) nextSet.delete(item.code);
                  else nextSet.add(item.code);
                  const next = new URLSearchParams(searchParams);
                  if (nextSet.size > 0) next.set('safety', Array.from(nextSet).join(','));
                  else next.delete('safety');
                  setSearchParams(next, { replace: true });
                }}
                className={`min-h-[44px] rounded-full px-3.5 py-1.5 text-xs font-medium border transition-colors ${
                  active
                    ? 'bg-black text-white border-black'
                    : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

            </div>
            </div>
            <div className="marketplace-filters-sheet-footer" data-testid="marketplace-filters-sheet-footer">
              <button
                type="button"
                data-testid="marketplace-filters-apply"
                onClick={() => {
                  setFiltersOpen(false);
                  filtersSummaryRef.current?.focus();
                }}
                className="min-h-[44px] flex-1 sm:flex-none rounded-xl bg-black px-5 py-2 text-sm font-semibold text-white hover:opacity-90"
              >
                {t('marketplace.applyFilters')}
              </button>
              <button
                type="button"
                data-testid="marketplace-filters-done"
                onClick={() => {
                  setFiltersOpen(false);
                  filtersSummaryRef.current?.focus();
                }}
                className="min-h-[44px] rounded-xl border border-border bg-bg-surface px-4 py-2 text-sm font-semibold text-text-primary hover:bg-bg-muted"
              >
                {t('common.close')}
              </button>
            </div>
          </div>
        </details>
        <div className="marketplace-primary-controls">
        <div className="marketplace-category-pills" data-testid="marketplace-category-pills">
          {MARKETPLACE_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              data-testid={`marketplace-filter-${c.id}`}
              className={`min-h-[44px] rounded-xl px-4 py-2 text-sm font-medium transition-colors border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cta-primary)] focus-visible:ring-offset-1 ${
                category === c.id
                  ? 'bg-black text-white border-black shadow-sm'
                  : 'bg-bg-surface text-text-primary border-border-subtle hover:border-border hover:bg-bg-muted/60'
              }`}
              onClick={() => handleCategoryChange(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>
        {/* MKT-140: One-tap trip-intent discovery pills ("Available tonight" & "Monthly stays (28+ nights)") */}
        <div
          role="group"
          aria-label={t('marketplace.tripIntentPillsAria')}
          data-testid="marketplace-trip-intent-pills"
          className="flex flex-nowrap sm:flex-wrap items-center gap-2 max-w-full overflow-x-auto sm:overflow-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pr-6 sm:pr-0 [mask-image:linear-gradient(to_right,#000_calc(100%-24px),transparent_100%)] sm:[mask-image:none] [&>button]:shrink-0 [&>button]:whitespace-nowrap"
        >
          <button
            type="button"
            data-testid="marketplace-pill-available-tonight"
            aria-pressed={isAvailableTonightActive}
            onClick={handleToggleAvailableTonight}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              isAvailableTonightActive
                ? 'border-black bg-black text-white shadow-sm'
                : 'border-border-subtle bg-bg-surface text-text-primary hover:border-border hover:bg-bg-muted/60'
            }`}
          >
            <span aria-hidden="true">🌙</span>
            <span>{t('marketplace.availableTonight')}</span>
          </button>
          <button
            type="button"
            data-testid="marketplace-pill-monthly-stays"
            aria-pressed={isMonthlyStayActive}
            onClick={handleToggleMonthlyStays}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              isMonthlyStayActive
                ? 'border-emerald-800 bg-emerald-800 text-white shadow-sm'
                : 'border-border-subtle bg-bg-surface text-text-primary hover:border-border hover:bg-bg-muted/60'
            }`}
          >
            <span aria-hidden="true">🗓️</span>
            <span>{t('marketplace.monthlyStaysPill')}</span>
          </button>
          <button
            type="button"
            data-testid="marketplace-pill-new-on-atlastays"
            aria-pressed={newOnly}
            onClick={() => handleToggleBooleanParam('newOnly', newOnly)}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              newOnly
                ? 'border-indigo-700 bg-indigo-700 text-white shadow-sm'
                : 'border-border-subtle bg-bg-surface text-text-primary hover:border-border hover:bg-bg-muted/60'
            }`}
          >
            <span aria-hidden="true">✨</span>
            <span>{t('w4d3.newOnAtlastays')}</span>
          </button>
        </div>
        {/* MKT-138: Search header toggle between per-night price and all-in stay total when dates are chosen */}
        {hasSelectedStayDates && (
          <div
            role="group"
            aria-label={t('marketplace.priceDisplayToggleAria')}
            data-testid="marketplace-price-display-toggle"
            className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-border-subtle bg-bg-surface p-1 shadow-sm"
          >
            <button
              type="button"
              data-testid="marketplace-price-mode-per-night"
              aria-pressed={priceDisplayMode === 'per_night'}
              onClick={() => handlePriceDisplayModeChange('per_night')}
              className={`min-h-[44px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                priceDisplayMode === 'per_night'
                  ? 'bg-black text-white shadow-sm'
                  : 'text-text-primary hover:bg-bg-muted'
              }`}
            >
              {t('marketplace.priceModePerNight')}
            </button>
            <button
              type="button"
              data-testid="marketplace-price-mode-total"
              aria-pressed={priceDisplayMode === 'total'}
              onClick={() => handlePriceDisplayModeChange('total')}
              className={`min-h-[44px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                priceDisplayMode === 'total'
                  ? 'bg-black text-white shadow-sm'
                  : 'text-text-primary hover:bg-bg-muted'
              }`}
            >
              {t('marketplace.priceModeTotal')}
            </button>
          </div>
        )}
        {aboutCurrency.available && (
          <AboutCurrencySelect code={aboutCurrency.code} onChange={aboutCurrency.choose} />
        )}
        {/* MKT-082: Horizontal scrollable thematic stay categories synced to ?theme= */}
        <div
          className="flex items-center gap-2 overflow-x-auto pb-1"
          data-testid="marketplace-theme-strip"
          aria-label={t('marketplace.browseByTheme')}
        >
          {MARKETPLACE_THEMES.map((themeItem) => {
            const isActive = selectedTheme === themeItem.slug;
            return (
              <button
                key={themeItem.slug}
                type="button"
                data-testid={`marketplace-theme-${themeItem.slug}`}
                aria-pressed={isActive}
                onClick={() => {
                  const next = isActive ? null : themeItem.slug;
                  setSelectedTheme(next);
                  const sp = new URLSearchParams(searchParams);
                  if (next) sp.set('theme', next);
                  else sp.delete('theme');
                  setSearchParams(sp, { replace: true });
                }}
                className={`min-h-[44px] whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium border flex items-center gap-1.5 transition-colors ${
                  isActive
                    ? 'bg-black text-white border-black'
                    : 'bg-white text-gray-800 border-gray-200 hover:border-gray-400'
                }`}
              >
                <span aria-hidden="true">{themeItem.icon}</span>
                <span>{t(themeItem.labelKey)}</span>
              </button>
            );
          })}
        </div>
        {/* TL-PROP / GUEST-189: map view toggle clarifies mapped property locations vs total listings. */}
        {mapPins.length > 0 && (
          <button
            data-testid="marketplace-map-toggle"
            className={`ml-auto inline-flex items-center gap-1 min-h-[44px] rounded-xl px-4 py-2 text-sm font-medium transition-colors border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cta-primary)] focus-visible:ring-offset-1 ${
              showMap
                ? 'bg-[var(--cta-primary)] text-[var(--text-on-cta,#fff)] border-[var(--cta-primary)] shadow-sm'
                : 'bg-bg-surface text-text-primary border-border-subtle hover:border-border hover:bg-bg-muted/60'
            }`}
            title={
              !showMap && (total || items.length) > mapPins.length
                ? `${t(
                    mapPins.length === 1
                      ? 'marketplace.propertiesCountSingular'
                      : 'marketplace.propertiesCountPlural',
                    { count: formatNumber(mapPins.length) },
                  )} · ${t('marketplace.listingsCount', { count: formatNumber(total || items.length) })}`
                : undefined
            }
            onClick={() => setShowMap((v) => !v)}
            aria-pressed={showMap}
          >
            {showMap ? (
              t('marketplace.hideMap')
            ) : (
              <>
                {t('marketplace.mapCount', { count: formatNumber(mapPins.length) })}{' '}
                <span className="text-xs font-normal opacity-80" data-testid="marketplace-map-locations-label">
                  {mapPins.length === 1
                    ? t('marketplace.mapLocationSingular')
                    : t('marketplace.mapLocationPlural')}
                </span>
              </>
            )}
          </button>
        )}
        {/* TASK-1039952: Missing sort dropdown on Marketplace Homepage */}
        <div className="flex items-center gap-2" data-testid="marketplace-sort-wrapper">
          <label htmlFor="marketplace-sort" className="text-sm font-medium text-text-muted whitespace-nowrap">
            {t('marketplace.sortBy')}
          </label>
          <select
            id="marketplace-sort"
            data-testid="marketplace-sort-select"
            aria-label={t('marketplace.sortListings')}
            value={sortBy}
            onChange={(e) => handleSortChange(e.target.value)}
            className="min-h-[44px] rounded-xl border border-border-subtle bg-bg-surface px-3 py-1.5 text-base sm:text-sm font-medium text-text-primary shadow-sm focus:outline-none focus:ring-2 focus:ring-[var(--cta-primary)] cursor-pointer"
          >
            <option value="recommended">{t('marketplace.sortRecommended')}</option>
            {nearSearch && <option value="distance_asc">{t('marketplace.sortDistance')}</option>}
            <option value="price_asc">{t('marketplace.sortPriceAsc')}</option>
            <option value="price_desc">{t('marketplace.sortPriceDesc')}</option>
            <option value="rating_desc">{t('marketplace.sortRatingDesc')}</option>
            <option value="newest">{t('w4d3.sortNewest')}</option>
          </select>
        </div>
        </div>
      </div>

      {showMap && mapPins.length > 0 && (
        <div className="mt-6 relative">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            {pendingMapBounds && (
              <button
                type="button"
                data-testid="marketplace-search-this-area"
                onClick={handleSearchThisArea}
                className="min-h-[44px] rounded-full bg-black px-4 py-2 text-xs font-semibold text-white shadow hover:opacity-90"
              >
                {t('marketplace.searchThisArea')}
              </button>
            )}
            {mapBounds && (
              <button
                type="button"
                data-testid="marketplace-clear-map-area"
                onClick={handleClearMapBounds}
                className="min-h-[44px] rounded-full border border-border bg-white px-4 py-2 text-xs font-medium text-text-primary hover:bg-bg-muted"
              >
                {t('marketplace.clearMapArea')}
              </button>
            )}
          </div>
          <MultiPinMap
            pins={mapPins}
            height={400}
            onBoundsChanged={setPendingMapBounds}
            initialBounds={mapBounds}
            onPolygonChange={(pts: MapPolygonPoint[] | null) => {
              const next = new URLSearchParams(searchParams);
              if (pts && pts.length >= 3) {
                next.set('polygon', pts.map((pt) => `${pt.lat},${pt.lng}`).join(';'));
              } else {
                next.delete('polygon');
              }
              setSearchParams(next, { replace: true });
            }}
          />
        </div>
      )}

      {/* TASK-10299142: the header/footer "Stays" link targets #our-homes; on the marketplace that is this grid. */}
      <div className="marketplace-save-search-row mb-3 flex flex-wrap items-center justify-end gap-2">
        {searchParams.get('polygon') && (
          <button
            type="button"
            data-testid="custom-map-area-chip"
            onClick={() => {
              const next = new URLSearchParams(searchParams);
              next.delete('polygon');
              setSearchParams(next, { replace: true });
            }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-neutral-900 bg-neutral-900 px-3 py-1 text-xs font-medium text-white"
          >
            <span>{t('marketplace.customMapArea')}</span>
            <span aria-hidden="true">✕</span>
          </button>
        )}
        {/* MKT-141: One-tap copy link & WhatsApp shortlist share preserving dates, guests, and all active filters */}
        <button
          type="button"
          data-testid="share-shortlist-copy-btn"
          aria-label={t('marketplace.shareShortlistCopyAria')}
          onClick={() => { void handleCopyShortlistLink(); }}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-neutral-900 hover:bg-neutral-50"
        >
          <span aria-hidden="true">🔗</span>
          <span>{t('marketplace.shareShortlist')}</span>
        </button>
        <a
          href={shortlistWhatsAppUrl}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="share-shortlist-whatsapp-btn"
          aria-label={t('marketplace.shareShortlistWhatsAppAria')}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-emerald-700 bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
        >
          <span aria-hidden="true">💬</span>
          <span>{t('marketplace.shareShortlistWhatsApp')}</span>
        </a>
        {shortlistCopied && (
          <span
            role="status"
            data-testid="share-shortlist-copied-feedback"
            className="text-xs font-semibold text-emerald-700"
          >
            {t('marketplace.shortlistLinkCopied')}
          </span>
        )}
        <button
          type="button"
          data-testid="save-this-search-btn"
          onClick={() => setSaveSearchOpen(true)}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-neutral-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-neutral-900 hover:bg-neutral-50"
        >
          {t('marketplace.saveThisSearch')}
        </button>
      </div>
      <SaveSearchModal
        open={saveSearchOpen}
        onClose={() => setSaveSearchOpen(false)}
        searchCriteria={{
          destination: query || undefined,
          checkIn: searchParams.get('checkIn') || undefined,
          checkOut: searchParams.get('checkOut') || undefined,
          guests: searchParams.get('guests') ? Number(searchParams.get('guests')) : undefined,
          maxPrice: maxPrice ?? undefined,
          languages: searchParams.get('languages')?.split(',').filter(Boolean),
          safety: searchParams.get('safety')?.split(',').filter(Boolean),
          polygon: searchParams.get('polygon') || undefined,
        }}
      />
      {/* MKT-130 / MKT-135: Verified traveler photo strip (>= 4★, non-hidden) */}
      {wave20VerifiedPhotos.length > 0 && (
        <div className="mb-3" data-testid="marketplace-verified-photos-section">
          <VerifiedTravelerPhotoStrip
            photos={wave20VerifiedPhotos}
            onToggleFilter={setOnlyWithGuestPhotos}
          />
        </div>
      )}

      {/* MKT-132 / MKT-135: Combined multi-room group search summary */}
      {wave20GroupMatches.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2" data-testid="marketplace-group-search-matches">
          {wave20GroupMatches.map((m) => (
            <div key={m.propertyId} className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2">
              <div className="text-xs font-semibold text-indigo-950">{m.propertyName}</div>
              <MarketplaceWave20Badges groupMatchLabel={m.summaryLabel} />
            </div>
          ))}
        </div>
      )}

      <div id={OUR_HOMES_ANCHOR_ID} className="marketplace-results-grid scroll-mt-28" data-testid="marketplace-grid">
        {/* TASK-1875: skeleton cards while loading */}
        {loading && Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)}

        {!loading &&
          visibleItems.map((item) => {
            const isFav = favIds.has(item.id);
            const cardTitle = resolveMarketplaceListingDisplayName(item);
            const activeFlexLength = !searchParams.get('checkIn') && !searchParams.get('checkOut')
              ? parseFlexLength(searchParams.get('flexLength'))
              : null;
            // MKT-075: Only show matched dates/totals verified by the API; never fabricate
            // fallback dates or multiply nightly price * 28 client-side.
            const effectiveMatchedCheckIn = item.matchedCheckIn ?? null;
            const effectiveMatchedCheckOut = item.matchedCheckOut ?? null;
            const matchedWindowBadge =
              effectiveMatchedCheckIn && effectiveMatchedCheckOut
                ? formatMatchedWindowBadge(
                    effectiveMatchedCheckIn,
                    effectiveMatchedCheckOut,
                    item.matchedDateDeltaDays,
                  )
                : null;
            const effectiveSearchSuffix = (() => {
              if (!effectiveMatchedCheckIn || !effectiveMatchedCheckOut) return searchSuffix;
              const p = new URLSearchParams(searchSuffix);
              p.set('checkIn', effectiveMatchedCheckIn);
              p.set('checkOut', effectiveMatchedCheckOut);
              return p.toString();
            })();
            const canonicalUrl = marketplaceListingPath(item, effectiveSearchSuffix);

            return (
              <article
                key={item.id}
                className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-border-subtle bg-bg-surface shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-border hover:shadow-md focus-within:ring-2 focus-within:ring-[var(--cta-primary)] focus-within:ring-offset-2 cursor-pointer"
                data-testid="marketplace-card"
                onClick={() => navigate(canonicalUrl)}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
                    e.preventDefault();
                    navigate(canonicalUrl);
                  }
                }}
              >
                {/* TASK-1874 / GUEST-189: OptimizedImage proxies muscache/blob + falls back to secondary photos on ORB/load error */}
                <div className="h-48 w-full overflow-hidden bg-bg-muted">
                  <OptimizedImage
                    src={sanitizeGuestImageUrl(item.coverImageUrl) ?? ''}
                    fallbackSrcs={item.photoUrls ?? undefined}
                    alt={cardTitle || t('r5.mkt.listingPhoto')}
                    className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                    wrapperClassName="h-full"
                    sizes="(max-width: 639px) 100vw, (max-width: 959px) 50vw, (max-width: 1279px) 33vw, (max-width: 1599px) 25vw, (max-width: 2099px) 20vw, 330px"
                  />
                </div>

                {/* MKT-062: Compare toggle */}
                {(() => {
                  const isCompared = compareIds.includes(item.id);
                  const atCap = !isCompared && compareIds.length >= MAX_COMPARE_STAYS;
                  return (
                    <button
                      type="button"
                      data-testid={`marketplace-compare-toggle-${item.id}`}
                      aria-pressed={isCompared}
                      disabled={atCap}
                      title={atCap ? t('r5.mkt.compareCap', { max: MAX_COMPARE_STAYS }) : undefined}
                      className={`absolute left-2 top-2 z-10 inline-flex min-h-[44px] items-center rounded-full px-3.5 py-1.5 text-xs font-semibold shadow border transition ${
                        isCompared
                          ? 'bg-black text-white border-black'
                          : 'bg-bg-surface/95 text-text-primary border-border-subtle hover:bg-bg-surface'
                      } disabled:cursor-not-allowed disabled:opacity-50`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCompareStay(item.id);
                      }}
                    >
                      {isCompared ? t('marketplace.comparing') : t('marketplace.compare')}
                    </button>
                  );
                })()}

                {/* TASK-1873 / MKT-069: save heart + named trip wishlist picker */}
                <button
                  type="button"
                  aria-label={isFav ? t('marketplace.removeFromSaved') : t('marketplace.saveListing')}
                  className="absolute right-2 top-2 z-10 flex min-h-11 min-w-11 items-center justify-center rounded-full bg-bg-surface/95 p-2 shadow border border-border-subtle hover:opacity-90 transition-opacity"
                  onClick={(e) => {
                    e.stopPropagation();
                    const added = toggleFavorite(item.id);
                    setFavEpoch((prev) => prev + 1);
                    if (added) {
                      setWishlistPickerItem({ id: item.id, tenantSlug: item.tenantSlug, title: cardTitle });
                    }
                  }}
                >
                  {isFav
                    ? <FaHeart className="h-4 w-4 text-red-500" aria-hidden />
                    : <FaRegHeart className="h-4 w-4 text-text-muted" aria-hidden />}
                </button>

                <div className="flex flex-1 flex-col gap-1.5 p-3.5 sm:p-4">
                  {(() => {
                    const propertyTypeBadge = resolvePropertyTypeBadge(item);
                    const isHostel = isHostelDormType(item.accommodationType);
                    const hasWorkationWorkspace = hasListingWorkspace(item);
                    const hasWorkationWifi = hasListingWifi(item);
                    const hasSelfCheckIn = hasListingSelfCheckIn(item);
                    const mealBadges = buildMarketplaceMealBadges(item);
                    const hasFamilyBadge = Boolean(
                      item.amenityCodes?.some((c) =>
                        ['crib', 'high_chair', 'kids_play_area', 'child_safe_space'].includes(String(c).toLowerCase()),
                      ),
                    );
                    const declaredAccessibilityEntries = Object.entries(ACCESSIBILITY_BADGE_LABELS).filter(([code]) =>
                      item.amenityCodes?.some((c) => String(c).toLowerCase() === code),
                    );

                    const alreadyRenderedKeys = new Set<string>();
                    if (hasWorkationWifi) alreadyRenderedKeys.add('wifi');
                    if (hasWorkationWorkspace) alreadyRenderedKeys.add('workspace');
                    if (hasSelfCheckIn) alreadyRenderedKeys.add('self_checkin');
                    if (item.petsAllowed === true) alreadyRenderedKeys.add('pets');
                    if (hasFamilyBadge) alreadyRenderedKeys.add('family');
                    if (mealBadges.some((b) => b.code === 'cp' || b.code === 'breakfast_option')) {
                      alreadyRenderedKeys.add('breakfast');
                    }
                    for (const [code, label] of declaredAccessibilityEntries) {
                      alreadyRenderedKeys.add(normalizeCardBadgeKey(code));
                      alreadyRenderedKeys.add(normalizeCardBadgeKey(label));
                    }

                    const rawAmenities: string[] = [
                      ...(Array.isArray(item.amenityCodes) ? item.amenityCodes : []),
                      ...(Array.isArray(item.amenities)
                        ? item.amenities.map((a) => (typeof a === 'string' ? a : a.title || a.name || a.code || ''))
                        : []),
                    ].filter(Boolean);
                    const amenityChips = dedupeCardAmenityChips(
                      rawAmenities,
                      resolveAmenityLabel,
                      alreadyRenderedKeys,
                    );

                    const quotedCard = cardPrices.get(item.id);
                    const realMonthlyDiscountPct =
                      isMonthlyStayActive
                        ? typeof item.monthlyDiscountPercent === 'number' && item.monthlyDiscountPercent > 0
                          ? Math.round(item.monthlyDiscountPercent)
                          : quotedCard?.status === 'ready' && quotedCard.display.savingsPercent > 0
                            ? quotedCard.display.savingsPercent
                            : null
                        : null;

                    const replySpeedBadge = wave20ReplyBadgeByTenant[item.tenantSlug?.trim().toLowerCase() ?? ''] ?? null;
                    const includedPerks = wave20PerksById[item.id] ?? [];
                    const groupMatchLabel =
                      wave20GroupMatches.find((m) => m.listingIds.includes(item.id))?.summaryLabel ?? null;
                    const hasWave20 = Boolean(replySpeedBadge) || includedPerks.length > 0 || Boolean(groupMatchLabel);

                    const featureBadges: Array<{ id: string; node: React.ReactNode }> = [];

                    if (hasSelectedStayDates && (item.openUnitsForDates === 1 || item.openUnitsForDates === 2)) {
                      featureBadges.push({
                        id: 'scarcity',
                        node: (
                          <span
                            data-testid={`marketplace-honest-scarcity-badge-${item.id}`}
                            className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900"
                          >
                            {item.openUnitsForDates === 1
                              ? t('w4d3.onlyOneRoomLeft', { count: 1 })
                              : t('w4d3.onlyFewRoomsLeft', { count: item.openUnitsForDates })}
                          </span>
                        ),
                      });
                    }

                    if (item.dealLabel) {
                      featureBadges.push({
                        id: 'deal',
                        node: (
                          <span
                            data-testid={`marketplace-deal-badge-${item.id}`}
                            className="inline-block rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-800"
                          >
                            {item.dealLabel}
                          </span>
                        ),
                      });
                    }

                    if (realMonthlyDiscountPct != null && realMonthlyDiscountPct > 0) {
                      featureBadges.push({
                        id: 'monthly-discount',
                        node: (
                          <span
                            data-testid="marketplace-monthly-stay-discount-highlight"
                            className="inline-flex items-center rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-900"
                          >
                            {t('marketplace.monthlyLongStaySaving', { percent: formatNumber(realMonthlyDiscountPct) })}
                          </span>
                        ),
                      });
                    }

                    if (isHostel) {
                      featureBadges.push({
                        id: 'hostel-per-bed',
                        node: (
                          <span
                            className="inline-flex items-center rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-xs font-semibold text-indigo-700"
                            data-testid="hostel-per-bed-indicator"
                          >
                            {t('marketplace.startingPerBed')}
                          </span>
                        ),
                      });
                    }

                    if (isMonthlyStayActive && (hasWorkationWorkspace || hasWorkationWifi)) {
                      featureBadges.push({
                        id: 'monthly-workation',
                        node: (
                          <span
                            className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-emerald-50/70 p-1 ring-1 ring-emerald-200"
                            data-testid="marketplace-workation-badges"
                            data-monthly-highlighted="true"
                          >
                            {hasWorkationWorkspace && hasWorkationWifi && (
                              <span
                                data-testid="marketplace-monthly-workation-highlight"
                                className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900"
                              >
                                {t('marketplace.monthlyWorkationReady')}
                              </span>
                            )}
                            {hasWorkationWorkspace && (
                              <span
                                data-testid="marketplace-workspace-badge"
                                className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2 py-0.5 text-xs font-semibold text-emerald-900"
                              >
                                💻 {t('marketplace.dedicatedWorkspace')}
                              </span>
                            )}
                            {hasWorkationWifi && (
                              <span
                                data-testid="marketplace-wifi-badge"
                                className="inline-flex items-center gap-1 rounded-md border border-sky-300 bg-white px-2 py-0.5 text-xs font-semibold text-sky-900"
                              >
                                {typeof item.wifiSpeedMbps === 'number' && item.wifiSpeedMbps >= 100
                                  ? `${item.wifiSpeedMbps} Mbps Wi-Fi`
                                  : t('companion.wifi')}
                              </span>
                            )}
                          </span>
                        ),
                      });
                    }

                    if (item.hasFreeCancellation) {
                      featureBadges.push({
                        id: 'free-cancellation',
                        node: (
                          <span
                            data-testid="marketplace-free-cancellation-badge"
                            className="inline-flex items-center rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-xs font-medium text-emerald-800"
                          >
                            {item.freeCancellationDeadlineUtc
                              ? t('marketplace.freeCancellationUntil', {
                                  date: new Date(item.freeCancellationDeadlineUtc).toLocaleDateString(intlLocale, { day: 'numeric', month: 'short' }),
                                })
                              : t('marketplace.freeCancellationAvailable')}
                          </span>
                        ),
                      });
                    }

                    for (const badge of mealBadges) {
                      featureBadges.push({
                        id: `meal-${badge.code}`,
                        node: (
                          <span
                            data-testid={badge.testId}
                            className="inline-flex items-center rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-xs font-medium text-amber-900"
                          >
                            {`${badge.icon} ${t(badge.i18nKey)}`}
                          </span>
                        ),
                      });
                    }

                    if (item.isInstantBookable === true && !isMessageHostOnly(item.messageHostOnly)) {
                      featureBadges.push({
                        id: 'instant-book',
                        node: (
                          <span
                            data-testid="marketplace-instant-book-chip"
                            title={t('r5.mkt.instantBookTitle')}
                            className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800"
                          >
                            <span aria-hidden>⚡</span>
                            {t('marketplace.instantBook')}
                          </span>
                        ),
                      });
                    }

                    if (item.topHost === true) {
                      featureBadges.push({
                        id: 'top-host',
                        node: <TopHostBadge stats={item.topHostStats} compact />,
                      });
                    }

                    if (!isMonthlyStayActive && hasWorkationWifi) {
                      featureBadges.push({
                        id: 'wifi',
                        node: (
                          <span
                            data-testid="marketplace-wifi-badge"
                            className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800"
                          >
                            {typeof item.wifiSpeedMbps === 'number' && item.wifiSpeedMbps >= 100
                              ? `${item.wifiSpeedMbps} Mbps Wi-Fi`
                              : t('companion.wifi')}
                          </span>
                        ),
                      });
                    }

                    if (!isMonthlyStayActive && hasWorkationWorkspace) {
                      featureBadges.push({
                        id: 'workspace',
                        node: (
                          <span
                            data-testid="marketplace-workspace-badge"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700"
                          >
                            💻 {t('marketplace.dedicatedWorkspace')}
                          </span>
                        ),
                      });
                    }

                    if (hasSelfCheckIn) {
                      featureBadges.push({
                        id: 'self-checkin',
                        node: (
                          <span
                            data-testid="marketplace-self-checkin-badge"
                            className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800"
                          >
                            <span aria-hidden>🔑</span>
                            {t('marketplace.selfCheckIn')}
                          </span>
                        ),
                      });
                    }

                    if (
                      item.paymentTiming === 'pay_at_property' ||
                      (item.paymentTiming === 'partial_advance' &&
                        typeof item.advanceDepositPercent === 'number' &&
                        item.advanceDepositPercent > 0 &&
                        item.advanceDepositPercent < 100)
                    ) {
                      featureBadges.push({
                        id: 'payment-timing',
                        node: (
                          <span
                            data-testid="marketplace-payment-timing-badge"
                            className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800"
                          >
                            {item.paymentTiming === 'pay_at_property'
                              ? t('marketplace.payAtProperty')
                              : `Reserve with ${item.advanceDepositPercent}% advance`}
                          </span>
                        ),
                      });
                    }

                    if (item.couplesWelcome === true) {
                      featureBadges.push({
                        id: 'couples-welcome',
                        node: (
                          <span
                            data-testid="marketplace-couples-welcome-badge"
                            className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-800"
                          >
                            <span aria-hidden>♥</span>
                            {t('marketplace.couplesWelcome')}
                          </span>
                        ),
                      });
                    }

                    if (item.localIdAccepted === true) {
                      featureBadges.push({
                        id: 'local-id',
                        node: (
                          <span
                            data-testid="marketplace-local-id-badge"
                            className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-800"
                          >
                            {t('marketplace.localIdAccepted')}
                          </span>
                        ),
                      });
                    }

                    if (item.isNewListing === true) {
                      featureBadges.push({
                        id: 'new-listing',
                        node: (
                          <span
                            data-testid={`marketplace-new-listing-badge-${item.id}`}
                            className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-800"
                          >
                            <span aria-hidden="true">✨</span>
                            {t('w4d3.newOnAtlastays')}
                          </span>
                        ),
                      });
                    }

                    if (hasWave20) {
                      featureBadges.push({
                        id: 'wave20',
                        node: (
                          <MarketplaceWave20Badges
                            replySpeedBadge={replySpeedBadge}
                            includedPerks={includedPerks}
                            groupMatchLabel={groupMatchLabel}
                          />
                        ),
                      });
                    }

                    if (item.petsAllowed === true) {
                      featureBadges.push({
                        id: 'pets',
                        node: (
                          <span
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-xs font-medium text-emerald-700"
                            data-testid="marketplace-pets-badge"
                            title={item.petRuleSummary ?? undefined}
                          >
                            🐾 {item.petRuleSummary ?? t('marketplace.petsWelcome')}
                          </span>
                        ),
                      });
                    }

                    if (hasFamilyBadge) {
                      featureBadges.push({
                        id: 'family',
                        node: (
                          <span
                            className="inline-flex items-center gap-1 rounded-md bg-sky-50 border border-sky-200 px-2 py-0.5 text-xs font-medium text-sky-700"
                            data-testid="marketplace-family-badge"
                          >
                            👶 {t('marketplace.familyAndKids')}
                          </span>
                        ),
                      });
                    }

                    for (const [code, label] of declaredAccessibilityEntries) {
                      featureBadges.push({
                        id: `access-${code}`,
                        node: (
                          <span
                            className="inline-flex items-center gap-1 rounded-md bg-violet-50 border border-violet-200 px-2 py-0.5 text-xs font-medium text-violet-700"
                            data-testid={code === 'step_free_entrance' ? 'marketplace-stepfree-badge' : `marketplace-access-badge-${code}`}
                          >
                            ♿ {label}
                          </span>
                        ),
                      });
                    }

                    if (item.isLocationVerified === true) {
                      featureBadges.push({
                        id: 'verified-location',
                        node: <VerifiedLocationBadge verified={item.isLocationVerified} />,
                      });
                    }

                    if (item.hasVerifiedPhotos) {
                      featureBadges.push({
                        id: 'verified-photos',
                        node: (
                          <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full" title={t('marketplace.verifiedPhotos')}>
                            ✓ {t('marketplace.verifiedPhotos')}
                          </span>
                        ),
                      });
                    }

                    if (item.isGstRegistered) {
                      featureBadges.push({
                        id: 'gst-registered',
                        node: (
                          <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 bg-green-100 text-green-700 rounded-full" title={t('marketplace.gstRegistered')}>
                            ✓ {t('marketplace.gstRegistered')}
                          </span>
                        ),
                      });
                    }

                    if (item.isEcoCertified) {
                      featureBadges.push({
                        id: 'eco-certified',
                        node: (
                          <span
                            data-testid={`marketplace-eco-badge-${item.id}`}
                            className="inline-flex items-center gap-1 text-xs px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-full"
                            title={t('marketplace.ecoCertified')}
                          >
                            🌿 {t('marketplace.ecoCertified')}
                          </span>
                        ),
                      });
                    }

                    for (const chip of amenityChips) {
                      featureBadges.push({
                        id: `amenity-${normalizeCardBadgeKey(chip)}`,
                        node: (
                          <span
                            className="inline-flex items-center gap-1 rounded-md bg-neutral-50 border border-neutral-200/80 px-2 py-0.5 text-xs text-neutral-600"
                            data-testid="marketplace-amenity-chip"
                          >
                            {chip}
                          </span>
                        ),
                      });
                    }

                    const visibleFeatureBadges = featureBadges.slice(0, MAX_VISIBLE_CARD_BADGES);
                    const overflowFeatureBadges = featureBadges.slice(MAX_VISIBLE_CARD_BADGES);

                    return (
                      <>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-text-muted">
                          <span className="uppercase tracking-wide truncate max-w-[55%]">{item.tenantName}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-neutral-100 text-neutral-800 border border-neutral-200"
                            data-testid="property-type-badge"
                          >
                            {propertyTypeBadge}
                          </span>
                          {item.city && (
                            <span
                              className="w-fit rounded-full bg-bg-muted px-2 py-0.5 text-[11px] font-medium text-text-secondary"
                              data-testid="marketplace-city-badge"
                            >
                              {item.city}
                            </span>
                          )}
                        </div>

                        <div className="flex items-start justify-between gap-2">
                          <h2 className="text-base font-semibold text-text-primary leading-snug">
                            <Link
                              to={canonicalUrl}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex min-h-[44px] sm:min-h-0 items-center py-1 sm:py-0 hover:underline focus:outline-none"
                            >
                              {cardTitle}
                            </Link>
                          </h2>
                          {/* TASK-1873 / TASK-10298776: rating row — enforce >= 4★ suppression guard */}
                          {item.rating != null && item.rating >= 4 && (item.reviewCount == null || item.reviewCount > 0) && (
                            <p className="shrink-0 whitespace-nowrap text-xs sm:text-sm font-medium text-[var(--accent-text)]">
                              {'★'.repeat(Math.round(item.rating))}
                              <span className="ml-1 text-text-muted">{item.rating.toFixed(1)}</span>
                              {item.reviewCount != null && item.reviewCount > 0 && (
                                <span className="ml-1 text-text-muted">({item.reviewCount})</span>
                              )}
                            </p>
                          )}
                        </div>

                        <HostIdentityLabel marketplace verified={item.hostIdentityVerified} />

                        <p className="text-xs sm:text-sm text-text-body" data-testid="marketplace-card-capacity">
                          {formatRoomCapacitySummary(item)}
                        </p>

                        {/* GUEST-189: Single compact inline badge strip capped at 3 visible badges + "+N more" overflow */}
                        {(visibleFeatureBadges.length > 0 || overflowFeatureBadges.length > 0) && (
                          <div className="flex flex-wrap items-center gap-1" data-testid="marketplace-card-tags">
                            {visibleFeatureBadges.map((b) => (
                              <span key={b.id} className="inline-flex" data-testid="marketplace-card-visible-badge">
                                {b.node}
                              </span>
                            ))}
                            {overflowFeatureBadges.length > 0 && (
                              <>
                                <span
                                  data-testid="marketplace-card-badges-overflow"
                                  className="inline-flex items-center rounded-md border border-border-subtle bg-bg-muted px-2 py-0.5 text-xs font-medium text-text-secondary"
                                >
                                  {`+${formatNumber(overflowFeatureBadges.length)} `}{t('marketplace.moreBadges')}
                                </span>
                                <div
                                  data-testid="marketplace-card-badges-overflow-list"
                                  hidden
                                  aria-hidden="true"
                                >
                                  {overflowFeatureBadges.map((b) => (
                                    <span key={b.id}>{b.node}</span>
                                  ))}
                                </div>
                              </>
                            )}
                          </div>
                        )}
                      </>
                    );
                  })()}

                  {/* MKT-060: landmark proximity distance badge */}
                  {(() => {
                    const label =
                      item.distanceLabel?.trim() ||
                      (typeof item.distanceKm === 'number' && nearSearch
                        ? formatDistanceLabel(item.distanceKm, nearSearch.label)
                        : nearSearch && typeof item.latitude === 'number' && typeof item.longitude === 'number'
                          ? formatDistanceLabel(
                              computeHaversineKm(nearSearch.lat, nearSearch.lng, item.latitude, item.longitude),
                              nearSearch.label,
                            )
                          : null);
                    if (!label) return null;
                    return (
                      <p
                        className="text-xs font-medium text-indigo-700"
                        data-testid="marketplace-distance-label"
                      >
                        📍 {label}
                      </p>
                    );
                  })()}

                  {/* MKT-058 / MKT-059 / MKT-075: API-verified matched date window + total */}
                  {matchedWindowBadge && (
                    <div
                      className="flex flex-wrap items-center gap-1.5"
                      data-testid="marketplace-matched-window"
                    >
                      <span className="inline-flex items-center rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-900">
                        {matchedWindowBadge}
                      </span>
                      {typeof item.matchedTotalPrice === 'number' && item.matchedTotalPrice > 0 && (
                        <span
                          className="text-xs font-semibold text-text-primary"
                          data-testid="marketplace-matched-total"
                        >
                          {formatCurrency(item.matchedTotalPrice, { locale: intlLocale })}{' '}
                          {activeFlexLength === 'month' ? t('marketplace.monthlyTotal') : t('bookingWidget.total').toLowerCase()}
                        </span>
                      )}
                      {typeof item.monthlyDiscountPercent === 'number' && item.monthlyDiscountPercent > 0 && (
                        <span
                          className="inline-flex items-center rounded-md bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800"
                          data-testid="marketplace-monthly-discount"
                        >
                          {t('marketplace.monthlyOff', { percent: formatNumber(Math.round(item.monthlyDiscountPercent)) })}
                        </span>
                      )}
                    </div>
                  )}

                  {/* TASK-10089 / MKT-012 / MKT-015: review provenance — verified stays and external reviews are
                      distinct labels from distinct counts. External-only cards (no
                      verifiedStayCount) never claim a verified stay. Renders as an outbound link
                      when externalReviewSourceUrl is present, and as plain text when null/empty. */}
                  {(() => {
                    const verifiedLabel = formatVerifiedStaysLabel(item.verifiedStayCount);
                    const externalLabel = formatExternalReviewsLabel(
                      item.externalReviewCount,
                      item.externalReviewSource,
                      item.externalReviewSourceUrl,
                    );
                    if (!verifiedLabel && !externalLabel) return null;
                    const trimmedSourceUrl = item.externalReviewSourceUrl?.trim() ?? '';
                    const hasValidExternalUrl = /^https?:\/\//i.test(trimmedSourceUrl);
                    return (
                      <p className="text-xs text-text-muted" data-testid="marketplace-review-provenance">
                        {verifiedLabel && (
                          <span data-testid="marketplace-verified-stays">{verifiedLabel}</span>
                        )}
                        {verifiedLabel && externalLabel && <span aria-hidden> · </span>}
                        {externalLabel && (
                          hasValidExternalUrl ? (
                            <a
                              href={trimmedSourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="underline hover:text-text-primary"
                              data-testid="marketplace-external-reviews"
                            >
                              {externalLabel}
                            </a>
                          ) : (
                            <span data-testid="marketplace-external-reviews">{externalLabel}</span>
                          )
                        )}
                      </p>
                    );
                  })()}

                  {/* TASK-4511: keyword-bucketed sentiment chip — matches SearchPage.tsx card treatment.
                      TASK-10089: gated on provenance agreement — the chip (native reviews only)
                      renders only when the summary's verified-stay count agrees with the card. */}
                  <ReviewSummary listingId={item.id} verifiedStayCount={item.verifiedStayCount} lazy />

                  {/* TASK-10298999 (founder ruling 2026-10-21: price shown = price charged): the card reads the
                      same checkout quote as the listing page and the booking box — never the listing's
                      standard rate plus a client-side fee estimate. */}
                  <MarketplaceCardPriceBlock
                    price={cardPrices.get(item.id)}
                    priceDisplayMode={hasSelectedStayDates ? priceDisplayMode : 'per_night'}
                    about={aboutCurrency.about}
                  />

                  {/* TASK-4511: Owner-share trust badge — no nightlyPrice prop (matches SearchPage.tsx's
                      BUG-7 fix; avoids leaking a fabricated host payout figure). */}
                  <OwnerShareBadge className="self-start" processingFeePercent={item.chargesOnlinePaymentFee === false || isMessageHostOnly(item.messageHostOnly) ? 0 : feePercent(item.convenienceFeePercent)} />

                  <Link
                    className="mt-auto inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--cta-primary)] px-4 py-2 text-sm font-semibold text-[var(--text-on-cta,#fff)] hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cta-primary)] focus-visible:ring-offset-2 transition-all"
                    to={canonicalUrl}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {t('marketplace.viewHome')}
                  </Link>
                </div>
              </article>
            );
          })}
      </div>

      {/* MKT-072: Paired split stays when exact full-stretch results are sparse on >= 4 night trips */}
      {!loading && splitStayPairs.length > 0 && (
        <section
          data-testid="marketplace-split-stays-section"
          className="mt-8 rounded-2xl border border-border bg-bg-muted/40 p-4 sm:p-6"
          aria-labelledby="split-stays-heading"
        >
          <div className="mb-4">
            <h2 id="split-stays-heading" className="text-lg font-bold text-text-primary">
              {t('marketplace.splitStayHeading')}
            </h2>
            <p className="mt-1 text-sm text-text-secondary">
              {t('marketplace.splitStaySub')}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {splitStayPairs.map((pair) => (
              <SplitStayPairCard key={pair.id} pair={pair} guests={cardStay.guests ?? 2} />
            ))}
          </div>
        </section>
      )}

      {/* TASK-101491: progressive loading. An explicit control rather than infinite scroll -
          the portal targets WCAG-AA, and an auto-appending grid strands keyboard and screen-reader
          users and makes the footer unreachable. */}
      {hasMore && (
        <div className="mt-8 flex flex-col items-center gap-2">
          <button
            type="button"
            data-testid="marketplace-load-more"
            onClick={loadMore}
            disabled={loadingMore}
            className="min-h-[44px] rounded-xl bg-[var(--cta-primary)] px-6 py-2.5 text-sm font-semibold text-[var(--text-on-cta,#fff)] shadow-sm transition-all hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cta-primary)] focus-visible:ring-offset-2 disabled:opacity-60"
          >
            {loadingMore ? t('common.loading') : t('marketplace.showMoreHomes')}
          </button>
          <p className="text-sm text-text-muted" data-testid="marketplace-load-more-count" aria-live="polite">
            {t('marketplace.showingOf', { shown: formatNumber(items.length), total: formatNumber(total) })}
          </p>
        </div>
      )}

      {/* TASK-4309: explicit empty state so a filter/search with no matches shows a
          message instead of a blank gap between the filter bar and the footer.
          TASK-4413: also covers a price filter that narrows the grid to zero results. */}
      {!loading && loadError && (
        <div
          role="alert"
          data-testid="marketplace-load-error"
          className="mt-8 rounded-2xl border border-border bg-bg-surface p-10 text-center"
        >
          <p className="text-base font-semibold text-text-primary">{t('marketplace.loadErrorTitle')}</p>
          <p className="mt-1 text-sm text-text-muted">{t('marketplace.loadErrorSub')}</p>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="mt-4 min-h-[44px] rounded-lg border border-border px-4 py-2 text-sm font-medium text-text-primary hover:bg-bg-muted"
          >
            {t('yourBooking.tryAgain')}
          </button>
        </div>
      )}

      {!loading && !loadError && visibleItems.length === 0 && (
        <div
          data-testid="marketplace-empty"
          className="mt-8 rounded-2xl border border-dashed border-border-subtle bg-bg-surface p-8 sm:p-12 text-center shadow-sm"
        >
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-bg-muted text-xl" aria-hidden="true">
            🏡
          </div>
          <p className="text-lg font-semibold text-text-primary">{t('marketplace.noMatchTitle')}</p>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-text-muted">
            {t('marketplace.noMatchSub')}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            {searchParams.get('checkIn') && searchParams.get('checkOut') && parseFlexDays(searchParams.get('flexDays')) < 3 && (
              <button
                type="button"
                data-testid="marketplace-empty-try-flex-dates"
                onClick={() => {
                  setSearchParams((prev) => {
                    const next = new URLSearchParams(prev);
                    next.set('flexDays', '3');
                    return next;
                  }, { replace: true });
                }}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border-subtle bg-bg-surface px-5 py-2.5 text-sm font-semibold text-text-primary shadow-sm hover:bg-bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cta-primary)] focus-visible:ring-offset-2 transition-colors"
              >
                {t('marketplace.tryFlexibleDates')}
              </button>
            )}
            <button
              type="button"
              data-testid="marketplace-empty-clear-filters"
              onClick={() => {
                setQuery('');
                setCategory('all');
                setMinPriceInput('');
                setMaxPriceInput('');
                setSelectedAmenity(null);
                setPendingMapBounds(null);
                setSortBy('recommended');
                setSearchParams((prev) => {
                  const next = new URLSearchParams();
                  for (const [k, v] of prev.entries()) {
                    if (k === 'brand' || k.startsWith('utm_')) next.set(k, v);
                  }
                  return next;
                });
              }}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--cta-primary)] px-6 py-2.5 text-sm font-semibold text-[var(--text-on-cta,#fff)] shadow-sm hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cta-primary)] focus-visible:ring-offset-2 transition-all"
            >
              {t('marketplace.clearAllFilters')}
            </button>
          </div>
        </div>
      )}
      {/* GUEST-189 / MKT-034: keep Explore Top Destinations visible below the grid so stays sit above the 768px fold while city guides stay reachable without opening Filters */}
      <ExploreDestinationsStrip listings={items} />
      {/* MKT-069: 1-tap Save to named collaborative trip wishlist dialog */}
      {wishlistPickerItem && (
        <div
          className="fixed inset-0 z-[var(--z-modal-scrim,90)] flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4"
          role="presentation"
          onClick={() => setWishlistPickerItem(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('marketplace.saveToWishlistTitle')}
            data-testid="marketplace-wishlist-picker"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-neutral-900">{t('marketplace.saveToWishlistTitle')}</h3>
              <button
                type="button"
                aria-label={t('common.close')}
                onClick={() => setWishlistPickerItem(null)}
                className="min-h-[44px] min-w-[44px] rounded-full text-sm text-neutral-500 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-neutral-600 truncate">{t('nav.saved')}: {wishlistPickerItem.title}</p>
            <div className="space-y-2 max-h-44 overflow-y-auto">
              {getTripWishlists().map((wl) => {
                const inList = wl.items.some((i) => i.listingId === wishlistPickerItem.id);
                return (
                  <button
                    key={wl.id}
                    type="button"
                    data-testid={`wishlist-pick-${wl.id}`}
                    onClick={() => {
                      toggleListingInTripWishlist(wl.id, {
                        listingId: wishlistPickerItem.id,
                        tenantSlug: wishlistPickerItem.tenantSlug,
                        title: wishlistPickerItem.title,
                      });
                      setWishlistPickerItem(null);
                    }}
                    className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-neutral-200 px-3 py-2 text-left text-sm font-medium text-neutral-900 hover:bg-neutral-50"
                  >
                    <span>{wl.title}</span>
                    <span className="text-xs text-neutral-500">{inList ? `${t('extras.added')} ✓` : `+ ${t('extras.add')}`}</span>
                  </button>
                );
              })}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newWishlistName.trim()) return;
                const wl = createTripWishlist(newWishlistName.trim(), {
                  checkIn: searchParams.get('checkIn') || undefined,
                  checkOut: searchParams.get('checkOut') || undefined,
                  guests: Number(searchParams.get('guests')) || 2,
                });
                toggleListingInTripWishlist(wl.id, {
                  listingId: wishlistPickerItem.id,
                  tenantSlug: wishlistPickerItem.tenantSlug,
                  title: wishlistPickerItem.title,
                });
                setNewWishlistName('');
                setWishlistPickerItem(null);
              }}
              className="flex gap-2 border-t border-neutral-100 pt-3"
            >
              <input
                type="text"
                aria-label={t('r5.mkt.newWishlistAria')}
                data-testid="marketplace-new-wishlist-name"
                value={newWishlistName}
                onChange={(e) => setNewWishlistName(e.target.value)}
                placeholder={t('marketplace.newWishlistPlaceholder')}
                maxLength={80}
                className="min-h-[44px] flex-1 rounded-xl border border-neutral-300 px-3 py-2 text-base sm:text-sm"
              />
              <button
                type="submit"
                data-testid="marketplace-create-wishlist-btn"
                className="min-h-[44px] rounded-xl bg-black px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90"
              >
                {t('marketplace.create')}
              </button>
            </form>
          </div>
        </div>
      )}

      <CompareStaysDrawer
        items={compareIds
          .map((id) => items.find((it) => it.id === id))
          .filter((it): it is MarketplaceItem => Boolean(it))
          .map((it): CompareStayItem => {
            const quoted = cardPrices.get(it.id);
            const totalLabel =
              quoted?.status === 'ready'
                ? allInTotalLabel(formatCurrency(quoted.display.total, { maximumFractionDigits: 0 }), quoted.display.nights)
                : it.pricePerNight > 0
                  ? `${formatCurrency(it.pricePerNight, { maximumFractionDigits: 0 })} / night`
                  : 'Choose dates for price';
            const nightlyRateLabel =
              quoted?.status === 'ready'
                ? `${formatCurrency(quoted.display.realNightly, { maximumFractionDigits: 0 })} / night`
                : undefined;
            const amenities = (it.amenityCodes ?? [])
              .map((code: string) => resolveAmenityLabel(code))
              .filter((x: string | null): x is string => Boolean(x))
              .slice(0, 5);
            return {
              id: it.id,
              title: resolveMarketplaceListingDisplayName(it),
              location: it.city || undefined,
              imageUrl: sanitizeGuestImageUrl(it.coverImageUrl) ?? '',
              allInTotalLabel: totalLabel,
              nightlyRateLabel,
              rating: it.rating,
              reviewCount: it.reviewCount,
              maxGuests: it.maxGuests,
              amenities,
              breakfastIncluded: it.hasBreakfastIncluded === true,
              cancellationLabel: it.hasFreeCancellation ? 'Free cancellation' : 'Standard',
              href: marketplaceListingPath(it, searchSuffix),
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
    </section>
    </>
  );
}

/**
 * TASK-10298999: the marketplace card price, in the same words as the tenant homepage card —
 * struck standard rate, real nightly price, the direct-booking saving and the all-in total.
 * Without a quote it shows no number: a guessed price is exactly what this task removed.
 */
function MarketplaceCardPriceBlock({
  price,
  priceDisplayMode = 'per_night',
  about,
}: {
  price: MarketplaceCardPrice | undefined;
  priceDisplayMode?: 'per_night' | 'total';
  about?: About | null;
}) {
  const { t, intlLocale } = useTranslation();
  if (!price || price.status === 'loading') {
    return (
      <div
        className="space-y-1.5 py-0.5 tabular-nums"
        data-testid="marketplace-card-price-loading"
        aria-busy="true"
      >
        <span className="sr-only">{t('marketplace.loadingPrice')}</span>
        <div className="atlas-shimmer motion-reduce:animate-none h-5 w-28 rounded-md" aria-hidden="true" />
        <div className="atlas-shimmer motion-reduce:animate-none h-3 w-20 rounded" aria-hidden="true" />
      </div>
    );
  }
  if (price.status === 'unavailable') {
    return (
      <p className="text-sm text-text-muted" data-testid="marketplace-card-price-unavailable">
        {t('marketplace.chooseDatesForPrice')}
      </p>
    );
  }
  const { display } = price;
  const allInPerNight = Math.round(display.total / Math.max(1, display.nights));
  return (
    <div data-testid="marketplace-card-price">
      {display.appliedPromotionLabel && display.savingsPercent > 0 && promoBadgeLabel(display.appliedPromotionLabel, display.standardNightly ?? 0, display.realNightly) && (
        <span
          className="mb-1 inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800"
          data-testid="marketplace-card-deal-badge"
        >
          {promoBadgeLabel(display.appliedPromotionLabel, display.standardNightly ?? 0, display.realNightly)}
        </span>
      )}
      {priceDisplayMode === 'total' ? (
        <>
          <p className="text-xl font-bold text-text-primary">
            <span data-testid="marketplace-card-total-primary">
              {formatCurrency(display.total, { locale: intlLocale, maximumFractionDigits: 0 })}
            </span>
            <span className="ml-1 text-sm font-normal text-text-muted">
              {t('marketplace.totalStayInclTaxes')}
            </span>
          </p>
          {mayShowStruckPrice() && display.savingsPercent > 0 && (
            <p className="text-xs font-semibold text-green-700" data-testid="marketplace-card-saving">
              {directSavingsLabel(display.savingsPercent)}
            </p>
          )}
          <p className="text-xs text-text-muted" data-testid="marketplace-card-total">
            {display.nights === 1
              ? t('marketplace.perNightAllInAvgOne', {
                  amount: formatCurrency(allInPerNight, { locale: intlLocale, maximumFractionDigits: 0 }),
                })
              : t('marketplace.perNightAllInAvgMany', {
                  amount: formatCurrency(allInPerNight, { locale: intlLocale, maximumFractionDigits: 0 }),
                  nights: display.nights,
                })}
          </p>
        </>
      ) : (
        <>
          <p className="text-xl font-bold text-text-primary">
            {mayShowStruckPrice() && display.standardNightly != null && (
              <span
                className="mr-2 text-base font-normal text-text-muted line-through"
                data-testid="marketplace-card-standard-price"
              >
                <span className="sr-only">{t('marketplace.standardPrice')} </span>
                {formatCurrency(display.standardNightly, { locale: intlLocale, maximumFractionDigits: 0 })}
              </span>
            )}
            <span data-testid="marketplace-card-real-price">
              {formatCurrency(display.realNightly, { locale: intlLocale, maximumFractionDigits: 0 })}
            </span>
            <span className="ml-1 text-sm font-normal text-text-muted">{t('marketplace.perNightSlash')}</span>
          </p>
          {mayShowStruckPrice() && display.savingsPercent > 0 && (
            <p className="text-xs font-semibold text-green-700" data-testid="marketplace-card-saving">
              {directSavingsLabel(display.savingsPercent)}
            </p>
          )}
          <p className="text-xs text-text-muted" data-testid="marketplace-card-total">
            {allInTotalLabel(formatCurrency(display.total, { locale: intlLocale, maximumFractionDigits: 0 }), display.nights)}
          </p>
        </>
      )}
      <AboutPrice inr={priceDisplayMode === 'total' ? display.total : display.realNightly} about={about} />
    </div>
  );
}
