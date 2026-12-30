import { buildApiUrl, getApiHeaders } from '@/api/client';
import { messageFromApiResponse } from '@/utils/serverErrorFromResponse';
import { dedupedJsonFetch } from '@/api/dedupedJsonFetch';
import { getAccessibilityDeclarations } from '@/utils/amenityCodes';
import { getTenantContext } from '@/tenant/tenantContext';
import { getTenantOverrides, getTenantListingAddress } from '@/tenant/tenantOverrides';
import { resolveEffectiveListingAddress } from '@/utils/listingAddress';
import { readCanonicalIsDorm, readDormListingFields } from '@/utils/dormListing';
import { sanitizeGuestImageUrl } from '@/utils/guestImageUrl';
import { serverReason } from '@/utils/serverReason';

/**
 * GCP-138: Parse canonical guest limit from listing JSON (camelCase or PascalCase).
 * Prefers server-computed `effectiveMaxGuests` / `roomCapacity`; falls back to `maxGuests`
 * (folding quantity when legacy `Hostel` dorm payload omits `effectiveMaxGuests`).
 */
export function parseMaxGuestsFromPayload(payload: Record<string, unknown>): number | undefined {
  const canonicalRaw =
    payload.effectiveMaxGuests ??
    payload.EffectiveMaxGuests ??
    payload.roomCapacity ??
    payload.RoomCapacity;
  const canonicalNum = Number(canonicalRaw);
  if (canonicalRaw != null && canonicalRaw !== '' && Number.isFinite(canonicalNum) && canonicalNum >= 1) {
    return Math.min(100, Math.floor(canonicalNum));
  }
  const raw = payload.maxGuests ?? payload.MaxGuests;
  const n = Number(raw);
  const base = Number.isFinite(n) && n >= 1 ? Math.min(100, Math.floor(n)) : undefined;
  if (readCanonicalIsDorm(payload)) {
    const qty = Number(payload.quantity ?? payload.Quantity);
    if (Number.isFinite(qty) && qty >= 1) {
      return Math.min(100, Math.max(base ?? 0, Math.floor(qty)));
    }
  }
  return base;
}

/** Static catalog rows: prefer API-shaped maxGuests, else numeric maxCapacity (capped at 100). */
export function resolveStaticMaxGuests(source: Record<string, unknown>): number | undefined {
  const fromApi = parseMaxGuestsFromPayload(source);
  if (fromApi != null) return fromApi;
  const cap = Number(source.maxCapacity);
  return Number.isFinite(cap) && cap >= 1 ? Math.min(100, Math.floor(cap)) : undefined;
}

export type PublicListingPhoto = {
  url: string;
  altText?: string | null;
  roomTag?: string | null;
  roomBedSummary?: string | null;
  sortOrder?: number | null;
};

function isValidPublicPhotoUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (/^https?:\/\//i.test(trimmed)) {
    return sanitizeGuestImageUrl(trimmed) != null;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return true;
  }
  return false;
}

/**
 * CLU-135: Normalize `PublicListingDto.photos` preserving roomTag, roomBedSummary, altText, and sortOrder.
 * Filters out invalid/blank URLs safely and never invents fake room tags when roomTag is null/empty.
 */
export function normalizePublicListingPhotos(raw: unknown): PublicListingPhoto[] {
  if (!Array.isArray(raw)) return [];
  const out: PublicListingPhoto[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const o = entry as Record<string, unknown>;
    const rawUrl = o.url ?? o.Url;
    if (typeof rawUrl !== 'string' || !isValidPublicPhotoUrl(rawUrl)) continue;
    const url = rawUrl.trim();
    const rawAlt = o.altText ?? o.AltText;
    const rawRoomTag = o.roomTag ?? o.RoomTag;
    const rawBedSummary = o.roomBedSummary ?? o.RoomBedSummary;
    const rawSort = o.sortOrder ?? o.SortOrder;
    const sortNum = rawSort == null || rawSort === '' ? NaN : Number(rawSort);
    out.push({
      url,
      altText: typeof rawAlt === 'string' && rawAlt.trim() ? rawAlt.trim() : null,
      roomTag: typeof rawRoomTag === 'string' && rawRoomTag.trim() ? rawRoomTag.trim() : null,
      roomBedSummary:
        typeof rawBedSummary === 'string' && rawBedSummary.trim() ? rawBedSummary.trim() : null,
      sortOrder: Number.isFinite(sortNum) ? sortNum : null,
    });
  }
  return out;
}

export type ListingDetail = {
  id: string | number;
  propertyId?: string | number;
  name?: string;
  /** TASK-101640: server-resolved display name when the detail payload carries it. */
  displayName?: string | null;
  coverPhotoUrl?: string;
  photoUrls?: string[];
  photos?: PublicListingPhoto[];
  [key: string]: unknown;
};

const LISTING_ENDPOINT = '/listings';
const PUBLIC_LISTINGS_ENDPOINT = '/listings/public';

/**
 * Matches Atlas API `ListingPhotoDto` from `GET /listings/{propertyId}/photos`
 * (feat: aggregate all units on a property — each row includes `listingId`).
 */
export type ListingPhoto = {
  id: number;
  listingId: number;
  url: string;
  originalFileName: string | null;
  sortOrder: number;
  caption: string | null;
  isCover: boolean;
};

/** Parse JSON array from GET /listings/{propertyId}/photos into typed rows (ignores invalid entries). */
export function parseListingPhotosResponse(payload: unknown): ListingPhoto[] {
  if (!Array.isArray(payload)) return [];
  const out: ListingPhoto[] = [];
  for (const raw of payload) {
    if (!raw || typeof raw !== 'object' || typeof (raw as { url?: unknown }).url !== 'string') continue;
    const o = raw as Record<string, unknown>;
    const listingId = Number(o.listingId ?? o.ListingId);
    const url = (o.url as string).trim();
    if (!Number.isFinite(listingId) || listingId <= 0 || !url) continue;
    const id = Number(o.id ?? o.Id);
    const sortOrder = Number(o.sortOrder ?? o.SortOrder);
    const ofn = o.originalFileName ?? o.OriginalFileName;
    const cap = o.caption ?? o.Caption;
    out.push({
      id: Number.isFinite(id) ? id : 0,
      listingId,
      url,
      originalFileName: typeof ofn === 'string' ? ofn : null,
      sortOrder: Number.isFinite(sortOrder) ? sortOrder : 0,
      caption: typeof cap === 'string' ? cap : null,
      isCover: Boolean(o.isCover ?? o.IsCover),
    });
  }
  return out;
}

/** Ordered URL list from typed photo rows (optional filter to one `listingId`). */
export function listingPhotosToSortedUrls(photos: ListingPhoto[], listingId?: number): string[] {
  let rows =
    listingId != null && listingId > 0 ? photos.filter((p) => p.listingId === listingId) : [...photos];
  rows = rows.sort(
    (a, b) =>
      (listingId != null && listingId > 0
        ? a.sortOrder - b.sortOrder
        : a.listingId - b.listingId || a.sortOrder - b.sortOrder),
  );
  return rows.map((p) => p.url).filter(Boolean);
}

/** Shape aligned with API `PublicListingDto` (camelCase JSON). */
export type PublicListing = {
  id: number;
  propertyId?: number;
  propertyName?: string;
  propertyAddress?: string | null;
  /** Optional unit-level street address override (from Listing.Address). */
  address?: string | null;
  /** Location address of the property (from Property.Address). */
  locationAddress?: string | null;
  name?: string;
  /**
   * TASK-101640: server-resolved guest-facing unit name from `PublicListingDto.displayName`
   * (friendly for known Atlas SKUs, else the listing name). Undefined/null on legacy
   * payloads that predate the field — callers fall back to the local display-name map.
   */
  displayName?: string | null;
  floor?: number;
  type?: string;
  checkInTime?: string | null;
  checkOutTime?: string | null;
  status?: string;
  maxGuests: number;
  /** GCP-138: canonical maximum guests served by the API (dorm = max(maxGuests, quantity)). */
  effectiveMaxGuests?: number;
  /** GCP-138: canonical single-room guest capacity matching `effectiveMaxGuests`. */
  roomCapacity?: number;
  /** GCP-138: canonical quantity-aware dorm flag (HostelDorm, or legacy Hostel with quantity > 1). */
  isDorm?: boolean;
  /** Total sellable rooms/beds on this listing (`Listing.Quantity`). */
  quantity?: number | null;
  /** NEW-GCP-113/114: Optional per-room maximum adults (null = no separate cap beyond maxGuests). */
  maxAdults?: number | null;
  /** NEW-GCP-113/114: Optional per-room maximum children (0 = adults-only; null = no separate cap). */
  maxChildren?: number | null;
  /** GCP-079 (F4): When true, infants count toward this room's maximum guest limit (off by default). */
  infantsCountTowardGuestLimit?: boolean;
  /** NEW-GCP-117: True when the property owns at least one baby cot/crib pool item. */
  cotAvailable?: boolean;
  /** NEW-GCP-117: Total baby cots/cribs owned by the property (0 when none configured). */
  cotTotalOwned?: number;
  /** NEW-GCP-117: Optional baby cot fee in INR (0 = free, null = no cot configured). */
  cotOptionalFeeInr?: number | null;
  baseNightlyRate?: number | null;
  currency?: string;
  coverPhotoUrl?: string | null;
  photoUrls?: string[];
  /** CLU-135: Structured photo metadata with roomTag / roomBedSummary / sortOrder for room-grouped photo tours. */
  photos?: PublicListingPhoto[];
  timezoneId?: string;
  /** Pre-booking: not returned by API (TASK-1466). Filled from `fetchListingContact` when `bookingId`+`t` are known. */
  hostPhone?: string | null;
  /** TASK-543: Property-level aggregate rating shown on search cards. */
  propertyRating?: number | null;
  /** TASK-577: WiFi speed in Mbps for digital nomad filtering. */
  wifiSpeedMbps?: number | null;
  /** TASK-577: Whether co-working desk is available. */
  hasCoworkingDesk?: boolean;
  /** TASK-1025: Minimum stay requirement in nights. */
  minStay?: number | null;
  /** GUEST-069: the host's own house rules, rules PDF and Google Maps link (null when none). */
  houseRulesText?: string | null;
  houseRulesPdfUrl?: string | null;
  houseRulesStructured?: string | null;
  googleMapsUrl?: string | null;
  /** TASK-1695: LOS auto-discount tier 1 — minimum nights threshold (null = disabled). */
  losDiscountMinNights?: number | null;
  /** TASK-1695: LOS auto-discount tier 1 — discount percent (null = disabled). */
  losDiscountPercent?: number | null;
  /** TASK-1695: LOS auto-discount tier 2 — minimum nights threshold (null = disabled). */
  losDiscount2MinNights?: number | null;
  /** TASK-1695: LOS auto-discount tier 2 — discount percent (null = disabled). */
  losDiscount2Percent?: number | null;
  /** Optional last-minute discount percent when API exposes it (TASK-1649). */
  lastMinuteDiscountPercent?: number | null;
  /** TASK-1725: UTC ISO string when Atlas team verified listing photos. Null = not verified. */
  photosVerifiedAt?: string | null;
  /** TASK-1727: True when the tenant has a registered GSTIN — shown as trust badge on listing cards. */
  isGstRegistered?: boolean;
  /** HENG-015 (Row 12): Server-backed guest-visible host readiness badge (white-label safe). */
  isGuestReadyHost?: boolean;
  engagementBadge?: { code?: string; label?: string; description?: string } | null;
  /** TASK-1360: ISO date string of most recent checkout within 30 days, or null. */
  lastBookedAt?: string | null;
  /** TASK-1457: Property coordinates from API (null when unset). */
  latitude?: number | null;
  longitude?: number | null;
  /** TASK-2076: Total number of verified reviews. Null when no reviews yet. */
  reviewCount?: number | null;
  /** TASK-1385: Cancellation policy tier — "Flexible", "Moderate", or "Strict". Null when host hasn't set one. */
  cancellationTier?: 'Flexible' | 'Moderate' | 'Strict' | null;
  /**
   * TASK-4356: free-cancellation window in hours before check-in, resolved server-side (defaults to
   * 168 = 7 days when cancellationTier is null). Source of truth for the trust-strip deadline —
   * prefer this over re-deriving hours from cancellationTier client-side.
   */
  cancellationWindowHours?: number;
  /**
   * TASK-4405: effective universal "book with confidence" free-cancellation grace window in hours
   * after booking creation, resolved server-side (Listing → TenantProfile → platform default,
   * floor-clamped). Undefined/null when `Cancellation:UniversalGraceEnabled` is off — do not show the
   * grace-window copy or hardcode a fallback hour count client-side in that case.
   */
  graceHours?: number | null;
  /** TASK-2552: amenity code strings (e.g. "AC", "Pool", "WiFi") returned by PublicListingDto. */
  amenityCodes?: string[];
  /**
   * TASK-10086: canonical v1 accessibility features explicitly declared by the host
   * (step_free_entrance, elevator, accessible_parking). Empty when undeclared —
   * never inferred. Prefer the server field when present, else derived from amenityCodes.
   */
  accessibilityFeatures?: string[];
  /** TASK-10086: true when no v1 accessibility feature is declared ("Not specified — ask host"). */
  accessibilityUnknown?: boolean;
  /** TASK-7193: admin-editable SEO description for share previews. */
  seoDescription?: string | null;
  /** TASK-1936: SEO meta description fallback. */
  metaDescription?: string | null;
  /**
   * TASK-2739-v1: publish state ("Draft" | "Published"). Discovery lists only ever contain
   * "Published" rows; on a detail fetch a "Draft" value drives noindex + the "not yet available
   * for booking" notice. Undefined on legacy payloads (treated as published/live).
   */
  publishStatus?: string;
  /** HSL-011: `Listing.AccommodationType` ("HostelDorm" sells a bed, not a room). Absent for non-dorm payloads. */
  accommodationType?: string | null;
  /** HSL-011: `Listing.DormGenderPolicy` - FemaleOnly / MaleOnly / Mixed. Null when the API states none. */
  dormGenderPolicy?: 'FemaleOnly' | 'MaleOnly' | 'Mixed' | null;
  /** HSL-034: `Listing.DormMinAge` - optional minimum age for shared dorm guests (e.g. 18). */
  dormMinAge?: number | null;
  /** HSL-109: `Listing.AllowGuestBunkSelection` - host allows guests to pick Lower/Upper bunk. */
  allowGuestBunkSelection?: boolean;
  /** HSL-109: `Listing.LowerBunkSurchargePerNight` - optional INR per bed per night surcharge for lower bunk. */
  lowerBunkSurchargePerNight?: number | null;
  /** HSL-117: whether this HostelDorm uses night-by-night flexible Mixed / Female-Only gender locking. */
  flexibleGenderEnabled?: boolean;
  /** TASK-1039977 / PAY-006: refundable security deposit configured on listing (null/0 = none). */
  securityDepositAmount?: number | null;
  /** TASK-10299183: online payment / checkout gateway available for listing. */
  onlinePaymentsAvailable?: boolean;
  /** TASK-10299183: whether small-party discount pricing is configured. */
  hasSmallPartyPricing?: boolean;
  /** GUEST-061: the city the listing is in, when the public listing payload names one. */
  city?: string | null;
  /** CLU-011: cluster role and id from public listing DTO (API only) */
  clusterRole?: string | null;
  clusterId?: number | null;
  isParentCluster?: boolean | null;
};

function normalizePublicListing(payload: Record<string, unknown>): PublicListing {
  const id = Number(payload.id);
  const dormInfo = readDormListingFields(payload);
  const isDorm = readCanonicalIsDorm(payload);
  const canonicalMax = parseMaxGuestsFromPayload(payload);
  const rawMax = Number(payload.maxGuests ?? payload.MaxGuests ?? 0);
  const maxGuests = canonicalMax ?? (Number.isFinite(rawMax) ? rawMax : 0);
  const rawRate = payload.baseNightlyRate;
  const photos = payload.photoUrls;
  const minStay = payload.minStay != null ? Number(payload.minStay) : null;
  const rawLat = payload.latitude ?? payload.Latitude;
  const rawLng = payload.longitude ?? payload.Longitude;
  const latitude =
    rawLat == null || rawLat === '' ? null : Number(rawLat);
  const longitude =
    rawLng == null || rawLng === '' ? null : Number(rawLng);
  return {
    id: Number.isFinite(id) ? id : 0,
    propertyId:
      payload.propertyId != null && payload.propertyId !== ''
        ? Number(payload.propertyId)
        : undefined,
    propertyName: typeof payload.propertyName === 'string' ? payload.propertyName : undefined,
    propertyAddress: (() => {
      const overrides = getTenantOverrides(getTenantContext()?.slug);
      const override = getTenantListingAddress(overrides, Number.isFinite(id) ? id : null);
      return resolveEffectiveListingAddress(payload as Record<string, unknown>, override);
    })(),
    address: typeof payload.address === 'string' && payload.address.trim() ? payload.address.trim() : null,
    locationAddress: typeof payload.locationAddress === 'string' && payload.locationAddress.trim()
      ? payload.locationAddress.trim()
      : typeof payload.propertyLocationAddress === 'string' && payload.propertyLocationAddress.trim()
        ? payload.propertyLocationAddress.trim()
        : null,
    name: typeof payload.name === 'string' ? payload.name : undefined,
    // TASK-101640: thread the server-resolved display name through (camelCase or PascalCase).
    displayName:
      typeof payload.displayName === 'string'
        ? payload.displayName
        : typeof payload.DisplayName === 'string'
          ? (payload.DisplayName as string)
          : undefined,
    floor: payload.floor != null ? Number(payload.floor) : undefined,
    type: typeof payload.type === 'string' ? payload.type : undefined,
    checkInTime:
      payload.checkInTime === null || typeof payload.checkInTime === 'string'
        ? (payload.checkInTime as string | null)
        : undefined,
    checkOutTime:
      payload.checkOutTime === null || typeof payload.checkOutTime === 'string'
        ? (payload.checkOutTime as string | null)
        : undefined,
    status: typeof payload.status === 'string' ? payload.status : undefined,
    maxGuests: Number.isFinite(maxGuests) ? maxGuests : 0,
    effectiveMaxGuests: Number.isFinite(maxGuests) && maxGuests > 0 ? maxGuests : undefined,
    roomCapacity: Number.isFinite(maxGuests) && maxGuests > 0 ? maxGuests : undefined,
    isDorm,
    quantity: dormInfo.bedCount,
    maxAdults: (() => {
      const raw = payload.maxAdults ?? payload.MaxAdults;
      if (raw == null || raw === '') return null;
      const n = Number(raw);
      return Number.isFinite(n) && n >= 1 ? Math.floor(n) : null;
    })(),
    maxChildren: (() => {
      const raw = payload.maxChildren ?? payload.MaxChildren;
      if (raw == null || raw === '') return null;
      const n = Number(raw);
      return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
    })(),
    infantsCountTowardGuestLimit: Boolean(payload.infantsCountTowardGuestLimit ?? payload.InfantsCountTowardGuestLimit),
    cotAvailable: Boolean(payload.cotAvailable ?? payload.CotAvailable),
    cotTotalOwned: (() => {
      const raw = payload.cotTotalOwned ?? payload.CotTotalOwned;
      if (raw == null || raw === '') return 0;
      const n = Number(raw);
      return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
    })(),
    cotOptionalFeeInr: (() => {
      const raw = payload.cotOptionalFeeInr ?? payload.CotOptionalFeeInr;
      if (raw == null || raw === '') return null;
      const n = Number(raw);
      return Number.isFinite(n) && n >= 0 ? n : null;
    })(),
    baseNightlyRate:
      rawRate == null || rawRate === '' ? null : Number(rawRate),
    currency: typeof payload.currency === 'string' ? payload.currency : undefined,
    coverPhotoUrl:
      payload.coverPhotoUrl === null || typeof payload.coverPhotoUrl === 'string'
        ? (payload.coverPhotoUrl as string | null)
        : undefined,
    photoUrls: Array.isArray(photos) ? photos.filter((u): u is string => typeof u === 'string') : [],
    photos: normalizePublicListingPhotos(payload.photos ?? payload.Photos),
    timezoneId: typeof payload.timezoneId === 'string' ? payload.timezoneId : undefined,
    hostPhone:
      payload.hostPhone === null || typeof payload.hostPhone === 'string'
        ? (payload.hostPhone as string | null)
        : undefined,
    propertyRating:
      payload.propertyRating == null || payload.propertyRating === ''
        ? null
        : Number(payload.propertyRating),
    wifiSpeedMbps:
      payload.wifiSpeedMbps == null || payload.wifiSpeedMbps === ''
        ? null
        : Number(payload.wifiSpeedMbps),
    hasCoworkingDesk: Boolean(payload.hasCoworkingDesk),
    minStay: minStay != null && Number.isFinite(minStay) && minStay > 0 ? minStay : null,
    houseRulesText: typeof payload.houseRulesText === 'string' && payload.houseRulesText.trim() ? payload.houseRulesText.trim() : null, // GUEST-069
    houseRulesPdfUrl: typeof payload.houseRulesPdfUrl === 'string' && payload.houseRulesPdfUrl.trim() ? payload.houseRulesPdfUrl.trim() : null,
    houseRulesStructured: typeof payload.houseRulesStructured === 'string' && payload.houseRulesStructured.trim() ? payload.houseRulesStructured : null,
    googleMapsUrl: typeof payload.googleMapsUrl === 'string' && payload.googleMapsUrl.trim() ? payload.googleMapsUrl.trim() : null,
    losDiscountMinNights:
      payload.losDiscountMinNights != null ? Number(payload.losDiscountMinNights) : null,
    losDiscountPercent:
      payload.losDiscountPercent != null ? Number(payload.losDiscountPercent) : null,
    losDiscount2MinNights:
      payload.losDiscount2MinNights != null ? Number(payload.losDiscount2MinNights) : null,
    losDiscount2Percent:
      payload.losDiscount2Percent != null ? Number(payload.losDiscount2Percent) : null,
    lastMinuteDiscountPercent:
      payload.lastMinuteDiscountPercent != null ? Number(payload.lastMinuteDiscountPercent) : null,
    isGstRegistered: Boolean(payload.isGstRegistered), // TASK-1727
    isGuestReadyHost: Boolean(payload.isGuestReadyHost), // HENG-015
    engagementBadge:
      payload.engagementBadge && typeof payload.engagementBadge === 'object'
        ? (payload.engagementBadge as { code?: string; label?: string; description?: string })
        : null,
    lastBookedAt: typeof payload.lastBookedAt === 'string' ? payload.lastBookedAt : null, // TASK-1360
    latitude: Number.isFinite(latitude) ? latitude : null,
    longitude: Number.isFinite(longitude) ? longitude : null,
    reviewCount: payload.reviewCount != null ? Number(payload.reviewCount) : null,
    cancellationTier: (payload.cancellationTier === 'Flexible' || payload.cancellationTier === 'Moderate' || payload.cancellationTier === 'Strict')
      ? payload.cancellationTier
      : null, // TASK-1385
    cancellationWindowHours: typeof payload.cancellationWindowHours === 'number' && payload.cancellationWindowHours > 0
      ? payload.cancellationWindowHours
      : undefined, // TASK-4356
    graceHours: typeof payload.graceHours === 'number' && payload.graceHours > 0
      ? payload.graceHours
      : null, // TASK-4405: null when the flag is off server-side (flag-off parity)
    // TASK-2552: wire amenityCodes from API so nomad/amenity filters and badges work
    amenityCodes: Array.isArray(payload.amenityCodes)
      ? payload.amenityCodes.filter((x): x is string => typeof x === 'string')
      : [],
    // TASK-10086: explicit host declarations only — prefer the server field, else derive.
    ...(() => {
      const server = payload.accessibilityFeatures;
      const fromServer = Array.isArray(server)
        ? server.filter((x): x is string => typeof x === 'string')
        : null;
      const codes = Array.isArray(payload.amenityCodes)
        ? payload.amenityCodes.filter((x): x is string => typeof x === 'string')
        : [];
      const features = getAccessibilityDeclarations(fromServer ?? codes);
      return {
        accessibilityFeatures: features,
        accessibilityUnknown:
          typeof payload.accessibilityUnknown === 'boolean'
            ? (payload.accessibilityUnknown as boolean)
            : features.length === 0,
      };
    })(),
    // TASK-2739-v1: publish state drives noindex + the "not yet available" notice on Draft detail pages.
    publishStatus: typeof payload.publishStatus === 'string' ? payload.publishStatus : undefined,
    // HSL-011 / HSL-034: dorm facts come from the API only (never guessed from the listing name).
    ...(() => {
      const dorm = readDormListingFields(payload);
      return {
        accommodationType: dorm.accommodationType,
        dormGenderPolicy: dorm.dormGenderPolicy,
        dormMinAge: dorm.dormMinAge,
      };
    })(),
    allowGuestBunkSelection: Boolean(payload.allowGuestBunkSelection ?? payload.AllowGuestBunkSelection),
    lowerBunkSurchargePerNight: (() => {
      const raw = payload.lowerBunkSurchargePerNight ?? payload.LowerBunkSurchargePerNight;
      if (raw == null || raw === '') return null;
      const n = Number(raw);
      return Number.isFinite(n) && n >= 0 ? n : null;
    })(),
    securityDepositAmount: (() => {
      const raw = payload.securityDepositAmount ?? payload.SecurityDepositAmount;
      if (raw == null || raw === '') return null;
      const n = Number(raw);
      return Number.isFinite(n) && n > 0 ? n : null;
    })(),
    // GUEST-202: keep "not said" as undefined so no card claims online checkout on a guess.
    onlinePaymentsAvailable: (payload.onlinePaymentsAvailable ?? payload.OnlinePaymentsAvailable) as boolean | undefined,
    city: (() => {
      const raw = payload.city ?? payload.City;
      return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
    })(),
    hasSmallPartyPricing: Boolean(payload.hasSmallPartyPricing || payload.HasSmallPartyPricing || payload.occupancyPricingEnabled || payload.OccupancyPricingEnabled),
    flexibleGenderEnabled: Boolean(payload.flexibleGenderEnabled ?? payload.FlexibleGenderEnabled),
    clusterRole: (() => {
      const raw = payload.clusterRole ?? payload.ClusterRole;
      return typeof raw === 'string' && raw.trim() ? raw.trim().toUpperCase() : null;
    })(),
    clusterId: (() => {
      const raw = payload.clusterId ?? payload.ClusterId;
      const n = Number(raw);
      return Number.isFinite(n) && n > 0 ? n : null;
    })(),
    isParentCluster: (() => {
      if (typeof payload.isParentCluster === 'boolean') return payload.isParentCluster;
      const role = payload.clusterRole ?? payload.ClusterRole;
      return typeof role === 'string' && role.trim().toUpperCase() === 'PARENT';
    })(),
  };
}

const coercePublicListingsPayload = (payload: unknown): Record<string, unknown>[] => {
  if (Array.isArray(payload)) {
    return payload.filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === 'object');
  }
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    // Try common wrapper properties: items, data, results, value, values
    const arrayField = obj.items ?? obj.data ?? obj.results ?? obj.value ?? obj.values;
    if (Array.isArray(arrayField)) {
      return arrayField.filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === 'object');
    }
  }
  return [];
};

/** TASK-1466: host contact after booking — requires same `t` nonce as guest booking APIs. */
export type ListingContact = {
  hostPhone?: string | null;
  hostEmail?: string | null;
  hostName?: string;
};

export async function fetchListingContact(
  listingId: number,
  bookingId: number,
  token: string,
  signal?: AbortSignal,
): Promise<ListingContact | null> {
  if (!Number.isFinite(listingId) || listingId <= 0 || !Number.isFinite(bookingId) || bookingId <= 0) return null;
  const t = token.trim();
  if (!t) return null;
  const q = new URLSearchParams({ bookingId: String(bookingId), t });
  const response = await fetch(buildApiUrl(`/api/listings/${listingId}/contact?${q}`), {
    signal,
    headers: getApiHeaders(),
  });
  if (response.status === 401 || response.status === 404) return null;
  if (!response.ok) {
    throw new Error(await messageFromApiResponse(response));
  }
  return (await response.json()) as ListingContact;
}

interface TenantListingsCacheEntry {
  listings: PublicListing[] | null;
  cachedAt: number;
  promise: Promise<PublicListing[]> | null;
}

const listingsCacheByTenant = new Map<string, TenantListingsCacheEntry>();

function getListingsCacheKey(locale?: string): string {
  const headers = getApiHeaders() as Record<string, string | undefined>;
  const slug = headers['X-Tenant-Slug'] ?? headers['x-tenant-slug'] ?? '__default__';
  const tenantPart = slug.trim().toLowerCase() || '__default__';
  const localePart = locale?.trim().toLowerCase() || '__default__';
  return `${tenantPart}|${localePart}`;
}

/**
 * Public listings change rarely, so we cache them for the page session — but bound the
 * staleness so a long-open tab eventually reflects admin edits (e.g. a property's map
 * coordinates). A fresh navigation already re-fetches; this only matters for tabs left open.
 */
export const PUBLIC_LISTINGS_TTL_MS = 60_000;

/** Drop the cached public listings so the next fetch hits the network. */
export function invalidatePublicListingsCache(): void {
  listingsCacheByTenant.clear();
}

/**
 * TASK-8296: freshly published listings were invisible in guest /search for ~60s
 * because search reused the same 60s TTL cache as the home grid. The publish
 * path in atlas-api now invalidates server-side, but the guest portal must not
 * keep serving a stale module-scoped slice after that — the search surface
 * requires instant freshness while still allowing other surfaces to benefit
 * from the TTL. `bypassCache` forces a network fetch irrespective of TTL and
 * updates the shared cache so later TTL reads see the fresh rows. Publish
 * returns 200 immediately; the refresh is async with zero enqueued delay
 * (no 60-90s poll, no 5s+ host latency).
 */
export const fetchPublicListings = async (
  signal?: AbortSignal,
  options?: { locale?: string; bypassCache?: boolean },
): Promise<PublicListing[]> => {
  const bypassCache = options?.bypassCache === true;
  const cacheKey = getListingsCacheKey(options?.locale);
  const entry = listingsCacheByTenant.get(cacheKey);
  // Return cached result if still within the freshness window (unless bypass requested)
  if (!bypassCache && entry?.listings != null && Date.now() - entry.cachedAt < PUBLIC_LISTINGS_TTL_MS) {
    return entry.listings;
  }

  // Return existing promise if already fetching (but bypass must start its own fetch)
  if (!bypassCache && entry?.promise != null) {
    return entry.promise;
  }

  // Create new fetch promise
  const promise = (async () => {
    try {
      const params = new URLSearchParams();
      if (options?.locale) {
        params.append('locale', options.locale);
      }
      const url = buildApiUrl(PUBLIC_LISTINGS_ENDPOINT + (params.toString() ? '?' + params.toString() : ''));
      const response = await fetch(url, {
        signal,
        headers: getApiHeaders(),
      });

      if (!response.ok) {
        throw new Error(await messageFromApiResponse(response));
      }

      const payload = (await response.json()) as unknown;
      const rows = coercePublicListingsPayload(payload);

      const result = rows
        .map((item) => normalizePublicListing(item))
        .filter((row): row is PublicListing => row !== null && row.id > 0);

      listingsCacheByTenant.set(cacheKey, {
        listings: result,
        cachedAt: Date.now(),
        promise: null,
      });
      return result;
    } finally {
      const current = listingsCacheByTenant.get(cacheKey);
      if (current) {
        current.promise = null;
      }
    }
  })();

  listingsCacheByTenant.set(cacheKey, {
    listings: entry?.listings ?? null,
    cachedAt: entry?.cachedAt ?? 0,
    promise,
  });

  return promise;
};

/** Normalize JSON from GET /listings/{propertyId}/photos into ordered URL strings. */
export function normalizeListingPhotoResponse(payload: unknown): string[] {
  if (Array.isArray(payload)) {
    if (payload.length === 0) return [];
    if (payload.every((x): x is string => typeof x === 'string')) {
      return (payload as string[]).map((s) => s.trim()).filter(Boolean);
    }
    return payload
      .map((entry) => {
        if (typeof entry === 'string') return entry.trim();
        if (entry && typeof entry === 'object') {
          const o = entry as Record<string, unknown>;
          const url =
            o.url ??
            o.photoUrl ??
            o.imageUrl ??
            o.src ??
            (typeof o.path === 'string' ? o.path : undefined);
          return typeof url === 'string' ? url.trim() : '';
        }
        return '';
      })
      .filter(Boolean);
  }
  if (payload && typeof payload === 'object') {
    const o = payload as Record<string, unknown>;
    const nested = o.photos ?? o.items ?? o.urls ?? o.photoUrls ?? o.data ?? o.results;
    if (nested !== undefined) return normalizeListingPhotoResponse(nested);
  }
  return [];
}

/**
 * Same as {@link normalizeListingPhotoResponse}, but when the payload is an array of rows
 * with `listingId`, keep only one listing's rows ordered by `sortOrder`.
 */
export function normalizeListingPhotoResponseForListing(
  payload: unknown,
  listingId: number,
): string[] {
  if (!Number.isFinite(listingId) || listingId <= 0) return normalizeListingPhotoResponse(payload);
  const typed = parseListingPhotosResponse(payload);
  if (typed.length > 0) return listingPhotosToSortedUrls(typed, listingId);
  if (!Array.isArray(payload)) return normalizeListingPhotoResponse(payload);
  const rows = payload.filter(
    (e) =>
      e &&
      typeof e === 'object' &&
      Number((e as { listingId?: unknown }).listingId) === listingId,
  ) as Record<string, unknown>[];
  rows.sort(
    (a, b) => Number(a.sortOrder ?? a.SortOrder) - Number(b.sortOrder ?? b.SortOrder),
  );
  return normalizeListingPhotoResponse(rows);
}

/** Raw JSON from GET /listings/{propertyId}/photos (404 → `[]`). Throws on other HTTP errors. */
export async function fetchListingPhotosPayload(
  propertyId: number,
  signal?: AbortSignal,
): Promise<unknown> {
  if (!Number.isFinite(propertyId) || propertyId <= 0) return [];

  const response = await fetch(buildApiUrl(`${LISTING_ENDPOINT}/${propertyId}/photos`), {
    signal,
    headers: getApiHeaders(),
  });

  if (response.status === 404) {
    return [];
  }

  if (!response.ok) {
    throw new Error(await messageFromApiResponse(response));
  }

  return response.json();
}

// Cache for property photos to prevent redundant API calls across hooks
const photosCachePromises = new Map<number, Promise<ListingPhoto[]>>();

/**
 * GET /listings/{propertyId}/photos — all photos for every listing on that property (typed).
 * Aligns with atlas-api: `feat(listings): GET /listings/{propertyId}/photos returns all units photos`.
 * Rows are ordered by `listingId` then `sortOrder` (same as API).
 * Results are cached to prevent redundant calls from multiple hooks.
 */
export async function fetchPropertyListingPhotos(
  propertyId: number,
  signal?: AbortSignal,
): Promise<ListingPhoto[]> {
  // Return cached promise if already fetching
  if (photosCachePromises.has(propertyId)) {
    return photosCachePromises.get(propertyId)!;
  }

  // Create and cache the fetch promise
  const promise = (async () => {
    try {
      const payload = await fetchListingPhotosPayload(propertyId, signal);
      const rows = parseListingPhotosResponse(payload);
      return rows.sort((a, b) => a.listingId - b.listingId || a.sortOrder - b.sortOrder);
    } finally {
      // Clean up cache after fetch completes
      photosCachePromises.delete(propertyId);
    }
  })();

  photosCachePromises.set(propertyId, promise);
  return promise;
}

/**
 * Guest catalog: GET /listings/{propertyId}/photos as URL strings.
 * Pass `listingId` to restrict to one unit when the property has multiple listings.
 * Falls back to {@link normalizeListingPhotoResponse} for legacy non-DTO payloads (e.g. string[]).
 */
export async function fetchListingPhotos(
  propertyId: number,
  signal?: AbortSignal,
  options?: { listingId?: number },
): Promise<string[]> {
  const payload = await fetchListingPhotosPayload(propertyId, signal);
  const typed = parseListingPhotosResponse(payload);
  if (typed.length > 0) {
    return listingPhotosToSortedUrls(typed, options?.listingId);
  }
  if (options?.listingId != null && options.listingId > 0) {
    return normalizeListingPhotoResponseForListing(payload, options.listingId);
  }
  return normalizeListingPhotoResponse(payload);
}

/**
 * TASK-4031: Fetch a listing with optional locale-specific translations.
 * Pass locale code (e.g. "hi" for Hindi, "te" for Telugu) to get translated content.
 */
export const fetchListingById = async (
  listingId: string | number,
  signal?: AbortSignal,
  options?: { locale?: string; tenantSlug?: string | null },
): Promise<ListingDetail> => {
  const params = new URLSearchParams();
  if (options?.locale) {
    params.append('locale', options.locale);
  }
  const url = buildApiUrl(`${LISTING_ENDPOINT}/${listingId}${params.toString() ? '?' + params.toString() : ''}`);
  const result = await dedupedJsonFetch(url, {
    signal,
    headers: getApiHeaders(options?.tenantSlug),
  });

  if (!result.ok) {
    throw new Error(serverReason(result.body) ?? 'We could not load this home. Please try again.');
  }

  const payload = (result.body ?? {}) as Record<string, unknown>;
  const overrides = getTenantOverrides(getTenantContext()?.slug);
  const numId = Number(payload.id ?? payload.listingId ?? listingId);
  const override = getTenantListingAddress(overrides, Number.isFinite(numId) ? numId : null);
  const resolvedAddress = resolveEffectiveListingAddress(payload, override);
  const normalized: ListingDetail = {
    ...payload,
    id: (payload.id ?? payload.listingId ?? listingId) as string | number,
    propertyId: (payload.propertyId ?? payload.property_id ?? payload.propertyID) as
      | string
      | number
      | undefined,
    name: (payload.name ?? payload.property_name ?? payload.title) as string | undefined,
    propertyAddress: resolvedAddress,
    address: typeof payload.address === 'string' && payload.address.trim() ? payload.address.trim() : null,
    locationAddress: typeof payload.locationAddress === 'string' && payload.locationAddress.trim()
      ? payload.locationAddress.trim()
      : typeof payload.propertyLocationAddress === 'string' && payload.propertyLocationAddress.trim()
        ? payload.propertyLocationAddress.trim()
        : null,
    // TASK-101640: keep the server-resolved display name (camelCase or PascalCase).
    displayName: (payload.displayName ?? payload.DisplayName ?? null) as string | null | undefined,
    photos: normalizePublicListingPhotos(payload.photos ?? payload.Photos),
  };

  return normalized;
};

/** NEW-GCP-117: Date-scoped public baby cot/crib availability from GET /api/listings/{listingId}/cot-availability. */
export interface PublicCotAvailability {
  cotAvailable: boolean;
  totalOwned: number;
  freeForDates: number;
  optionalFeeInr: number | null;
}

export async function fetchListingCotAvailability(
  listingId: number | string,
  checkIn?: string | null,
  checkOut?: string | null,
  tenantSlug?: string | null,
  signal?: AbortSignal,
): Promise<PublicCotAvailability | null> {
  const numericId = Number(listingId);
  if (!Number.isFinite(numericId) || numericId <= 0) return null;
  const params = new URLSearchParams();
  if (checkIn && /^\d{4}-\d{2}-\d{2}$/.test(checkIn)) params.set('checkIn', checkIn);
  if (checkOut && /^\d{4}-\d{2}-\d{2}$/.test(checkOut)) params.set('checkOut', checkOut);
  const qs = params.toString() ? `?${params.toString()}` : '';
  try {
    const res = await fetch(buildApiUrl(`/api/listings/${numericId}/cot-availability${qs}`), {
      signal,
      headers: { Accept: 'application/json', ...getApiHeaders(tenantSlug) },
    });
    if (!res.ok) return null;
    const raw = (await res.json()) as Record<string, unknown> | null;
    if (!raw || typeof raw !== 'object') return null;
    const cotAvailable = Boolean(raw.cotAvailable ?? raw.CotAvailable);
    const rawOwned = Number(raw.totalOwned ?? raw.TotalOwned ?? 0);
    const rawFree = Number(raw.freeForDates ?? raw.FreeForDates ?? 0);
    const rawFee = raw.optionalFeeInr ?? raw.OptionalFeeInr;
    const fee = rawFee == null || rawFee === '' ? null : Number(rawFee);
    return {
      cotAvailable,
      totalOwned: Number.isFinite(rawOwned) && rawOwned >= 0 ? Math.floor(rawOwned) : 0,
      freeForDates: Number.isFinite(rawFree) && rawFree >= 0 ? Math.floor(rawFree) : 0,
      optionalFeeInr: fee != null && Number.isFinite(fee) && fee >= 0 ? fee : null,
    };
  } catch {
    return null;
  }
}

/** TASK-7824: similar-listings GET with the same in-flight cache as listing detail. */
export async function fetchSimilarListings(
  listingId: number,
  limit = 6,
  signal?: AbortSignal,
): Promise<unknown[]> {
  if (!Number.isFinite(listingId) || listingId <= 0) return [];
  const url = buildApiUrl(`${LISTING_ENDPOINT}/${listingId}/similar?limit=${limit}`);
  const result = await dedupedJsonFetch(url, {
    signal,
    headers: { Accept: 'application/json', ...getApiHeaders() },
  });
  if (!result.ok) return [];
  return Array.isArray(result.body) ? result.body : [];
}
