import { useCallback, useEffect, useRef, useState } from "react";

import {
  fetchPublicListings,
  type PublicListing,
  type PublicListingPhoto,
} from "@/api/listingClient";
import { LISTINGS, type Listing } from "@/data/listings";
import { propertyData } from "@/data/propertyData";
import { getTenantContext } from "@/tenant/tenantContext";
import {
  getTenantListingAddress,
  getTenantOverrides,
  getTenantPublicListingIdAllowlist,
} from "@/tenant/tenantOverrides";
import { resolveEffectiveListingAddress } from "@/utils/listingAddress";
import type { DormGenderPolicy } from "@/utils/dormListing";
import type { HostReadinessBadgeDto } from "@/components/property/GuestReadyHostBadge";
import { useTranslation } from '@/hooks/useTranslation';
import { guestErrorText } from "@/utils/serverReason";

type LocalProperty = (typeof propertyData)[number];

export type TenantPropertyRecord = {
  id: number | string;
  listingId?: number;
  maxGuests?: number;
  unitType?: string;
  /**
   * TASK-7448: the CANONICAL property name (`dto.propertyName`), e.g. "Stay by City Focus".
   * Distinct from `property_name` below, which — despite its name — holds the UNIT name
   * (`dto.name`, e.g. "Aurelia Loft - 623"). The `/homes/:propertySlug/...` segment is built from
   * THIS field by every link builder, so the route guard must match against it. Dropping it here
   * is what made the TASK-7430 slug guard 404 every listing page on every tenant.
   */
  propertyName?: string | null;
  /** Unit/listing name (`dto.name`). Historically misnamed — NOT the property name. */
  property_name?: string;
  property_description?: string;
  property_price?: number;
  property_location?: string;
  propertyAddress?: string | null;
  property_neighborhoods?: string[];
  property_reviews?: number;
  property_rating?: number;
  property_img?: string[];
  /** CLU-135: Structured photo metadata with roomTag / roomBedSummary / sortOrder for PhotoTourSection & GalleryPage. */
  photos?: PublicListingPhoto[];
  property_amenities?: { amenities_icon: string; name: string }[];
  /** AMN-001: amenity codes from the public listing DTO for detail-page rendering. */
  amenityCodes?: string[];
  property_policy_details?: { type: string; value: string }[];
  /** TASK-1360: ISO date of most recent checkout within 30 days (for social proof badge). */
  lastBookedAt?: string | null;
  /** TASK-1695: LOS auto-discount tiers from public listings API. */
  losDiscountMinNights?: number | null;
  losDiscountPercent?: number | null;
  losDiscount2MinNights?: number | null;
  losDiscount2Percent?: number | null;
  lastMinuteDiscountPercent?: number | null;
  /** TL-GUEST: property pin from GET /listings/public — same source as Location page multi-pin. */
  latitude?: number | null;
  longitude?: number | null;
  /** DESIGN-028: listing cancellation tier for card trust chips. */
  cancellationTier?: "Flexible" | "Moderate" | "Strict" | null;
  /** GUEST-070: minimum nights a guest can book direct (null = no minimum above one night). */
  minStay?: number | null;
  /** GUEST-069: the host's rules and map link from the public listing. */
  houseRulesText?: string | null;
  houseRulesPdfUrl?: string | null;
  houseRulesStructured?: string | null;
  googleMapsUrl?: string | null;
  /** TASK-102020: listing check-in/out times for property page display. */
  checkInTime?: string | null;
  checkOutTime?: string | null;
  /** HSL-011: dorm facts from the public listing DTO (API only; null for every non-dorm listing). */
  accommodationType?: string | null;
  dormGenderPolicy?: DormGenderPolicy | null;
  /** HSL-109: bunk preference toggle and lower-bunk surcharge per night (INR). */
  allowGuestBunkSelection?: boolean;
  /** NEW-GCP-114: optional per-room adult and child ceilings (maxChildren === 0 means adults-only). */
  maxAdults?: number | null;
  maxChildren?: number | null;
  /** GCP-079 (F4): When true, infants count toward this room's maximum guest limit (off by default). */
  infantsCountTowardGuestLimit?: boolean;
  /** NEW-GCP-117: Baby cot/crib availability from PublicListingDto. */
  cotAvailable?: boolean;
  cotTotalOwned?: number;
  cotOptionalFeeInr?: number | null;
  lowerBunkSurchargePerNight?: number | null;
  /** HSL-117: night-by-night flexible Mixed / Female-Only dorm mode enabled. */
  flexibleGenderEnabled?: boolean;
  /** CLU-011: cluster role and id from public listing DTO (API only). */
  clusterRole?: string | null;
  clusterId?: number | null;
  isParentCluster?: boolean | null;
  /** GUEST-061: the listing's city when the public listing payload names one. */
  city?: string | null;
  /** HENG-012-FIX / HENG-015: server-backed white-label-safe Guest-Ready Host badge. */
  isGuestReadyHost?: boolean;
  engagementBadge?: HostReadinessBadgeDto | null;
};

export type TenantListingsState = "idle" | "loading" | "error" | "success";

export type UseTenantListings = {
  listings: Listing[];
  properties: TenantPropertyRecord[];
  state: TenantListingsState;
  /** When `state === "error"`, message from API or network (if available). */
  fetchErrorMessage: string | null;
  refetch: () => Promise<void>;
};

const FALLBACK_LISTINGS: Listing[] = LISTINGS;
const FALLBACK_PROPERTIES: TenantPropertyRecord[] = propertyData as unknown as TenantPropertyRecord[];

const localPropertyByListingId = new Map<number, LocalProperty>(
  propertyData
    .filter((p): p is LocalProperty & { listingId: number } => typeof p.listingId === "number")
    .map((p) => [p.listingId as number, p]),
);

const extractPropertyNumberFromName = (name: string | undefined | null): number | null => {
  if (!name) return null;
  const match = name.match(/(\d{2,4})/);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) ? n : null;
};

const inferUnitTypeFromName = (name: string | undefined | null): string => {
  return (name ?? "").toLowerCase().includes("penthouse") ? "penthouse" : "1bhk";
};

export const mapDtoToProperty = (dto: PublicListing): TenantPropertyRecord => {
  const local = localPropertyByListingId.get(dto.id);
  const propertyNumber =
    local?.id ??
    extractPropertyNumberFromName(dto.name ?? dto.propertyName) ??
    dto.id;

  const apiPhotos = dto.photoUrls && dto.photoUrls.length > 0 ? dto.photoUrls : null;
  const fallbackPhotos = local?.property_img ?? [];
  const photoUrls = apiPhotos ?? fallbackPhotos;

  return {
    id: propertyNumber,
    listingId: dto.id,
    maxGuests: dto.maxGuests || local?.maxGuests || 2,
    maxAdults: dto.maxAdults ?? null,
    maxChildren: dto.maxChildren ?? null,
    unitType: local?.unitType ?? inferUnitTypeFromName(dto.name ?? dto.propertyName),
    // TASK-7448: preserve the canonical property name so the route slug guard can match the URL
    // segment that link builders actually emit. Falls back to the local catalog for static data.
    propertyName:
      (dto.propertyName?.trim() ? dto.propertyName : null) ??
      local?.property_name ??
      null,
    property_name:
      (dto.name?.trim() ? dto.name : null) ??
      (dto.propertyName?.trim() ? dto.propertyName : null) ??
      local?.property_name ??
      `Listing ${dto.id}`,
    // DESIGN-031 / TASK-7194: never invent "Comfortable stay…" and never borrow Atlas demo
    // catalog prose/amenities via listingId collision — empty means omit on the listing page.
    property_description:
      dto.seoDescription?.trim() ||
      dto.metaDescription?.trim() ||
      "",
    // TASK-7194 / DESIGN-031: never invent a city and never borrow demo catalog location.
    property_location: (() => {
      const tenantCtx = getTenantContext();
      const overrides = getTenantOverrides(tenantCtx?.slug);
      const overrideAddr = getTenantListingAddress(overrides, dto.id);
      const resolved = resolveEffectiveListingAddress(dto, overrideAddr);
      return (resolved ?? "").trim();
    })(),
    propertyAddress: (() => {
      const tenantCtx = getTenantContext();
      const overrides = getTenantOverrides(tenantCtx?.slug);
      const overrideAddr = getTenantListingAddress(overrides, dto.id);
      const resolved = resolveEffectiveListingAddress(dto, overrideAddr);
      return resolved ? resolved.trim() : null;
    })(),
    property_neighborhoods: [],
    property_reviews: dto.reviewCount ?? local?.property_reviews ?? 0,
    property_rating: dto.propertyRating ?? local?.property_rating ?? 0,
    property_img: photoUrls,
    photos: Array.isArray(dto.photos) ? dto.photos : [],
    // DESIGN-031: amenities come from the API only (see listing detail amenityCodes). Do not
    // pad from bundled propertyData when dto.id collides with an Atlas demo unit.
    property_amenities: [],
    amenityCodes: Array.isArray(dto.amenityCodes)
      ? dto.amenityCodes.filter((code): code is string => typeof code === "string")
      : [],
    property_policy_details: [],
    lastBookedAt: dto.lastBookedAt ?? null, // TASK-1360
    losDiscountMinNights: dto.losDiscountMinNights ?? null,
    losDiscountPercent: dto.losDiscountPercent ?? null,
    losDiscount2MinNights: dto.losDiscount2MinNights ?? null,
    losDiscount2Percent: dto.losDiscount2Percent ?? null,
    lastMinuteDiscountPercent: dto.lastMinuteDiscountPercent ?? null,
    latitude: dto.latitude ?? null,
    longitude: dto.longitude ?? null,
    cancellationTier: dto.cancellationTier ?? null,
    // GUEST-070: the direct minimum stay must reach the booking widget; it was dropped here, so a link with fewer nights quoted a price and enabled Reserve.
    minStay: typeof dto.minStay === 'number' && dto.minStay > 1 ? dto.minStay : null,
    houseRulesText: dto.houseRulesText ?? null, // GUEST-069
    houseRulesPdfUrl: dto.houseRulesPdfUrl ?? null,
    houseRulesStructured: dto.houseRulesStructured ?? null,
    googleMapsUrl: dto.googleMapsUrl ?? null,
    checkInTime: dto.checkInTime?.trim() || null,
    checkOutTime: dto.checkOutTime?.trim() || null,
    accommodationType: dto.accommodationType ?? null,
    dormGenderPolicy: dto.dormGenderPolicy ?? null,
    allowGuestBunkSelection: dto.allowGuestBunkSelection ?? false,
    infantsCountTowardGuestLimit: dto.infantsCountTowardGuestLimit ?? false,
    cotAvailable: dto.cotAvailable ?? false,
    cotTotalOwned: dto.cotTotalOwned ?? 0,
    cotOptionalFeeInr: dto.cotOptionalFeeInr ?? null,
    lowerBunkSurchargePerNight: dto.lowerBunkSurchargePerNight ?? null,
    flexibleGenderEnabled: dto.flexibleGenderEnabled ?? false,
    clusterRole: dto.clusterRole ?? null,
    clusterId: dto.clusterId ?? null,
    isParentCluster: dto.isParentCluster ?? (dto.clusterRole ? dto.clusterRole.toUpperCase() === 'PARENT' : null),
    city: dto.city ?? null,
    isGuestReadyHost: dto.isGuestReadyHost === true,
    engagementBadge: dto.engagementBadge ?? null,
  };
};

/**
 * Guarantees a unique `id` across the property list. `id` is the React key (and the propertyLookup
 * key) on the home grid, but mapDtoToProperty derives it from a friendly propertyNumber
 * (name-extraction / local lookup) which is NOT unique across cross-tenant / marketplace data — two
 * distinct listings can resolve to the same number. That produced duplicate React keys + a
 * duplicate-content card and, in the gate, a "two children with the same key" console error that
 * cascaded across guest specs. Drops any exact-duplicate listing (same listingId), then falls back
 * to the unique listingId (dto.id) for a property whose propertyNumber collides with one already
 * used. No real listing is lost. Exported for unit testing.
 */
export const ensureUniquePropertyIds = (
  properties: TenantPropertyRecord[],
): TenantPropertyRecord[] => {
  const seenListingIds = new Set<number>();
  const seenIds = new Set<number | string>();
  return properties
    .filter((p) => {
      const lid = p.listingId != null ? Number(p.listingId) : NaN;
      if (!Number.isFinite(lid)) return true;
      if (seenListingIds.has(lid)) return false;
      seenListingIds.add(lid);
      return true;
    })
    .map((p) => {
      if (p.id != null && !seenIds.has(p.id)) {
        seenIds.add(p.id);
        return p;
      }
      const uniqueId = p.listingId ?? p.id;
      seenIds.add(uniqueId);
      return { ...p, id: uniqueId };
    });
};

const mapDtosToData = (
  dtos: PublicListing[],
): { listings: Listing[]; properties: TenantPropertyRecord[] } => {
  const tenant = getTenantContext();
  const overrides = getTenantOverrides(tenant?.slug);
  const tenantAllowedIds = getTenantPublicListingIdAllowlist(overrides);

  let properties = dtos
    .filter((dto) => dto.id > 0)
    .map((dto) => mapDtoToProperty(dto));

  // Marketplace tenant shows all listings; other tenants apply the allowlist filter
  if (tenantAllowedIds.size > 0 && tenant?.slug !== 'marketplace') {
    properties = properties.filter((p) => {
      const lid = p.listingId != null ? Number(p.listingId) : NaN;
      return Number.isFinite(lid) && tenantAllowedIds.has(lid);
    });
  }

  // Guarantee a unique `id` per property (it is the React key + the propertyLookup key on the home
  // grid) — see ensureUniquePropertyIds.
  properties = ensureUniquePropertyIds(properties);

  const listings: Listing[] = properties.map((p) => ({
    id: p.id,
    title: p.property_name ?? "",
    subtitle: p.property_description
      ? `${p.property_description.slice(0, 100)}...`
      : "",
    unitType: p.unitType,
    featured: p.id === 501,
  }));

  return { listings, properties };
};

let sharedListingsCache: {
  key: string;
  data: { listings: Listing[]; properties: TenantPropertyRecord[] };
  expiresAt: number;
} | null = null;

export function _clearTenantListingsCacheForTests(): void {
  sharedListingsCache = null;
}

export function useTenantListings(): UseTenantListings {
  const { t } = useTranslation();
  const tenant = getTenantContext();
  const overrides = getTenantOverrides(tenant?.slug);
  // TASK-1040186: only the Atlas Homes storefront (no tenant, or slug atlas/marketplace) may show the bundled catalog.
  const slug = tenant?.slug;
  const isAtlasStorefront = !slug || slug === "atlas" || slug === "marketplace";
  const onlyApi = overrides.onlyApiListings === true || !isAtlasStorefront;
  const filteredFallback = onlyApi ? [] : FALLBACK_PROPERTIES;
  const filteredListings = onlyApi ? [] : FALLBACK_LISTINGS;
  const tenantKey = tenant?.slug ?? "";
  const isCacheFresh = Boolean(
    sharedListingsCache && sharedListingsCache.key === tenantKey && sharedListingsCache.expiresAt > Date.now(),
  );

  const [data, setData] = useState<{ listings: Listing[]; properties: TenantPropertyRecord[] }>(() => {
    if (isCacheFresh && sharedListingsCache) {
      return sharedListingsCache.data;
    }
    return {
      listings: filteredListings,
      properties: filteredFallback,
    };
  });
  const [state, setState] = useState<TenantListingsState>(() => (isCacheFresh ? "success" : "idle"));
  const [fetchErrorMessage, setFetchErrorMessage] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const hasFetchedRef = useRef(false);

  const refetch = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setState("loading");
    setFetchErrorMessage(null);

    try {
      const dtos = await fetchPublicListings(controller.signal);
      if (controller.signal.aborted) return;

      // TASK-4444: Trust DTO photos — the public DTO already carries photoUrls/coverPhotoUrl
      // Removed per-property photo fetches that were blocking first paint with N HTTP calls
      const mapped = mapDtosToData(dtos);
      sharedListingsCache = {
        key: tenantKey,
        data: mapped,
        expiresAt: Date.now() + 60_000,
      };
      setData(mapped);
      setState("success");
    } catch (error) {
      if (controller.signal.aborted) return;
      console.warn("[useTenantListings] failed; falling back to bundled data", error);
      setFetchErrorMessage(guestErrorText(error, t('sweep.weReHavingTroubleLoadingApartments')));
      setState("error");
    }
  }, [tenantKey]);

  useEffect(() => {
    if (hasFetchedRef.current) return;
    hasFetchedRef.current = true;
    if (sharedListingsCache && sharedListingsCache.key === tenantKey && sharedListingsCache.expiresAt > Date.now()) {
      return;
    }
    void refetch();
    return () => {
      abortRef.current?.abort();
    };
  }, [refetch, tenantKey]);

  return { listings: data.listings, properties: data.properties, state, fetchErrorMessage, refetch };
}
