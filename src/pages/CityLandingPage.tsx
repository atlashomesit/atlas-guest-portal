import { useMarketplaceCardPrices, type MarketplaceCardPriceItem } from '../hooks/useMarketplaceCardPrices';
import { hasRazorpayRail } from '../tenant/paymentRail';
import { isPaidOnAtlastays } from '../tenant/paymentCollector';
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import ListingCard from "@/components/apartments/ListingCard";
import SEO from "@/components/SEO";
import { fetchPublicListings, type PublicListing } from "@/api/listingClient";
import { buildApiUrl } from "@/api/client";
import { filterGuestImageUrls, sanitizeGuestImageUrl } from "@/utils/guestImageUrl";
import { getListingDisplayName } from "@/lib/listingDisplayName";
import { buildHomeUnitPath, getPropertySlug } from "@/utils/navigation";
import {
  collectAvailableTenantCities,
  listingMatchesCityKeywords,
  marketplaceListingMatchesCityKeywords,
  type AvailableTenantCity,
} from "@/utils/cityListingFilter";
import { getTenantBrandName, withTenantBrandInCopy } from "@/tenant/displayBrand";
import { getInternalTenantRobots, getTenantContext } from "@/tenant/tenantContext";
import {
  getTenantOverrides,
  getTenantPublicListingIdAllowlist,
  shouldHideAtlasBranding,
} from "@/tenant/tenantOverrides";
import { isAtlastaysMarketplaceSurface, isMarketplaceMode } from "@/tenant/tenantResolver";
import { CITY_DIRECTORY } from "@/content/cities/cityDirectory";

import coorgContent from "@/content/cities/coorg.json";
import goaContent from "@/content/cities/goa.json";
import hyderabadContent from "@/content/cities/hyderabad.json";
import manaliContent from "@/content/cities/manali.json";
import bengaluruContent from "@/content/cities/bengaluru.json";
import gurugramContent from "@/content/cities/gurugram.json";
import nashikContent from "@/content/cities/nashik.json";
import guwahatiContent from "@/content/cities/guwahati.json";
import jalandharContent from "@/content/cities/jalandhar.json";
import { type CityLandingSlug } from "@/content/cities/cityLandingSlugs";
import { useTranslation } from '@/hooks/useTranslation';
import { translate } from '@/i18n/i18n';
import {
  MarketplaceWave20Badges,
  VerifiedTravelerPhotoStrip,
  type PublicReviewPhoto,
} from "@/components/booking/GuestPortalWave20Cards";
import {
  computeHostResponsivenessApi,
  deriveIncludedPerksApi,
  filterVerifiedReviewPhotosApi,
  type IncludedPerkItem,
  type VerifiedReviewPhotoCandidate,
} from "@/api/marketplaceWave20Client";

export type CityLandingPageProps = {
  citySlug: CityLandingSlug;
};

type CityFaqItem = { question: string; answer: string };

export type CityLandingJson = {
  slug: string;
  cityName: string;
  h1: string;
  metaTitle: string;
  metaDescription: string;
  listingKeywords: string[];
  introParagraphs: string[];
  areasTitle: string;
  areas: { title: string; body: string }[];
  seasonTitle: string;
  seasonParagraphs: string[];
  faq: CityFaqItem[];
};

const CITY_CONTENT: Record<CityLandingSlug, CityLandingJson> = {
  goa: goaContent as CityLandingJson,
  coorg: coorgContent as CityLandingJson,
  hyderabad: hyderabadContent as CityLandingJson,
  manali: manaliContent as CityLandingJson,
  // MKT-014 / MKT-017: city guides for live marketplace supply. Content follows the existing shape and
  // keywords match the stored city values — see each JSON file's `listingKeywords`.
  bengaluru: bengaluruContent as CityLandingJson,
  gurugram: gurugramContent as CityLandingJson,
  nashik: nashikContent as CityLandingJson,
  guwahati: guwahatiContent as CityLandingJson,
  jalandhar: jalandharContent as CityLandingJson,
};

function toListingCardModel(listing: PublicListing) {
  const propertySlug = getPropertySlug({ name: listing.propertyName || listing.name });
  const image =
    filterGuestImageUrls(listing.photoUrls ?? [])[0] ?? sanitizeGuestImageUrl(listing.coverPhotoUrl) ?? "";
  const rating = listing.propertyRating ?? 0;
  const reviews = listing.reviewCount ?? 0;
  const hasVerifiedReviews = reviews > 0 && rating > 0;
  return {
    propertySlug,
    listingId: listing.id,
    id: String(listing.id),
    name: listing.name || listing.propertyName || "Homestay",
    displayName: listing.displayName ?? listing.name,
    location: listing.propertyAddress || listing.propertyName || "",
    neighborhoods: [] as string[],
    image,
    price: listing.baseNightlyRate ?? 0,
    pricingBreakdown: null as null,
    rating: hasVerifiedReviews ? rating : 0,
    reviews: hasVerifiedReviews ? reviews : 0,
    propertyType: "Homestay",
    // HSL-011: dorm facts straight from the API payload (undefined for every non-dorm listing).
    accommodationType: listing.accommodationType ?? undefined,
    dormGenderPolicy: listing.dormGenderPolicy ?? null,
    guests: listing.maxGuests > 0 ? listing.maxGuests : 2,
    bedrooms: null as number | null,
    hasWifi: (listing.wifiSpeedMbps ?? 0) > 0,
    hasParking: false,
    petFriendly: false,
    amenityCodes: listing.amenityCodes ?? [],
    lastBookedAt: listing.lastBookedAt ?? undefined,
    losDiscountMinNights: listing.losDiscountMinNights ?? undefined,
    losDiscountPercent: listing.losDiscountPercent ?? undefined,
    losDiscount2MinNights: listing.losDiscount2MinNights ?? undefined,
    losDiscount2Percent: listing.losDiscount2Percent ?? undefined,
    cancellationTier: listing.cancellationTier ?? null,
    // MKT-004: undefined on tenant-scoped sites — same-tenant navigation needs no ?tenant= hint.
    tenantSlug: undefined as string | undefined,
    hostIdentityVerified: false,
    marketplace: false,
    isGstRegistered: true as boolean | undefined,
    chargesOnlinePaymentFee: undefined as boolean | undefined,
    messageHostOnly: undefined as boolean | undefined,
    paymentCollectedBy: undefined as string | undefined,
    convenienceFeePercent: undefined as number | null | undefined,
    tenantId: undefined as number | null | undefined,
    mealPlanCode: undefined as string | null | undefined,
    packageInclusions: undefined as string[] | null | undefined,
    replyMinutesSamples: undefined as number[] | null | undefined,
    confirmedBookingsCount: undefined as number | null | undefined,
    totalBookingRequestsCount: undefined as number | null | undefined,
    reviewPhotos: undefined as VerifiedReviewPhotoCandidate[] | null | undefined,
    isGuestReadyHost: listing.isGuestReadyHost === true,
    engagementBadge: listing.engagementBadge ?? null,
  };
}

type CityLandingCard = ReturnType<typeof toListingCardModel>;

/** MKT-004: subset of `MarketplaceListingDto` (`GET /marketplace/listings`) this page needs. */
type MarketplaceCityListingRow = {
  hostIdentityVerified?: unknown;
  id: number;
  tenantSlug: string;
  title: string;
  displayName?: string | null;
  nameFormatted?: string | null;
  name?: string | null;
  city?: string | null;
  pricePerNight: number;
  maxGuests: number;
  coverImageUrl?: string | null;
  rating?: number | null;
  reviewCount?: number | null;
  accommodationType?: string | null;
  amenityCodes?: string[] | null;
  isGstRegistered?: boolean | null;
  chargesOnlinePaymentFee?: boolean | null;
  messageHostOnly?: boolean | null;
  convenienceFeePercent?: number | null;
  tenantId?: number | null;
  mealPlanCode?: string | null;
  mealPlanCodes?: string[] | null;
  packageInclusions?: string[] | null;
  replyMinutesSamples?: number[] | null;
  confirmedBookingsCount?: number | null;
  totalBookingRequestsCount?: number | null;
  reviewPhotos?: VerifiedReviewPhotoCandidate[] | null;
  isGuestReadyHost?: boolean | null;
  engagementBadge?: { code?: string; label?: string; description?: string } | null;
};

type MarketplaceListingsResponse = {
  items: MarketplaceCityListingRow[];
  total: number;
};

const MARKETPLACE_PAGE_SIZE = 50;
// MKT-136 / MKT-149: Bounded city-page load timeout so /homestays-in-<city> never hangs on "Loading listings…".
export const CITY_LISTINGS_TIMEOUT_MS = 12_000;
export const CITY_PROPERTIES_FALLBACK_TIMEOUT_MS = 6_000;

type MarketplacePropertyFallbackRow = {
  propertyId: number;
  listingId: number;
  tenantSlug?: string | null;
  propertyName?: string | null;
  propertyAddress?: string | null;
  listingName?: string | null;
};

/**
 * MKT-004 / MKT-136 / MKT-149: on the marketplace host, fetch city-filtered `/marketplace/listings` first
 * (bounded to 2 pages so slow QA never spins forever), falling back to bounded `/marketplace/properties`
 * if `/marketplace/listings` fails or times out, and surfacing a retryable error when both fail.
 */
async function fetchCityMarketplaceListings(
  cityName: string,
  timeoutSignal: AbortSignal,
  outerSignal?: AbortSignal,
): Promise<MarketplaceCityListingRow[]> {
  const out: MarketplaceCityListingRow[] = [];
  let page = 1;
  let total = Infinity;
  const maxPages = 2;
  let primarySucceeded = false;
  let primaryFailure: Error | null = null;

  try {
    while (out.length < total && page <= maxPages) {
      const params = new URLSearchParams({
        city: cityName,
        page: String(page),
        pageSize: String(MARKETPLACE_PAGE_SIZE),
      });
      const res = await fetch(buildApiUrl(`/marketplace/listings?${params.toString()}`), { signal: timeoutSignal });
      if (!res.ok) {
        if (!primarySucceeded) {
          primaryFailure = new Error(`marketplace listings HTTP ${res.status}`);
        }
        break;
      }
      primarySucceeded = true;
      const data = (await res.json()) as MarketplaceListingsResponse;
      const items = Array.isArray(data.items) ? data.items : [];
      out.push(...items);
      total = typeof data.total === "number" ? data.total : out.length;
      if (items.length === 0) break;
      page += 1;
    }
  } catch (err) {
    if (outerSignal?.aborted) throw err;
    // Try bounded /marketplace/properties fallback before surfacing error
    const fallback = await fetchCityMarketplacePropertiesFallback(cityName, outerSignal);
    if (fallback.length > 0) return fallback;
    throw err;
  }

  if (out.length > 0 || primarySucceeded) {
    return out;
  }

  const fallback = await fetchCityMarketplacePropertiesFallback(cityName, outerSignal);
  if (fallback.length > 0) return fallback;
  if (primaryFailure) throw primaryFailure;
  return [];
}

async function fetchCityMarketplacePropertiesFallback(
  cityName: string,
  outerSignal?: AbortSignal,
): Promise<MarketplaceCityListingRow[]> {
  if (outerSignal?.aborted) return [];
  const ac = new AbortController();
  const onOuterAbort = () => ac.abort();
  outerSignal?.addEventListener("abort", onOuterAbort, { once: true });
  const timer = setTimeout(() => ac.abort(), CITY_PROPERTIES_FALLBACK_TIMEOUT_MS);
  try {
    const params = new URLSearchParams({
      city: cityName,
      page: "1",
      pageSize: String(MARKETPLACE_PAGE_SIZE),
    });
    const res = await fetch(buildApiUrl(`/marketplace/properties?${params.toString()}`), { signal: ac.signal });
    if (!res.ok) return [];
    const rows = (await res.json()) as unknown;
    if (!Array.isArray(rows)) return [];
    return (rows as MarketplacePropertyFallbackRow[])
      .filter((r) => Number.isFinite(r.listingId) && r.listingId > 0)
      .map((r) => ({
        id: r.listingId,
        tenantSlug: r.tenantSlug?.trim() || "atlas",
        title: r.listingName?.trim() || r.propertyName?.trim() || translate('sweep.listing', { listingId: r.listingId }),
        city: r.propertyAddress?.trim() || cityName,
        pricePerNight: 0,
        maxGuests: 2,
      }));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
    outerSignal?.removeEventListener("abort", onOuterAbort);
  }
}

function toMarketplaceCardModel(item: MarketplaceCityListingRow): CityLandingCard {
  const displayTitle = getListingDisplayName(
    item.id,
    item.displayName?.trim() || item.title?.trim() || item.nameFormatted?.trim() || item.name?.trim() || "Homestay",
    item.displayName,
  );
  // TASK-10299207: keep the URL slug anchored to the canonical listing title (`item.title` / `item.name`)
  // while showing `displayTitle` on the card.
  const rawSlugSource = item.title?.trim() || item.name?.trim() || displayTitle;
  const propertySlug = getPropertySlug({ name: rawSlugSource });
  const image = sanitizeGuestImageUrl(item.coverImageUrl) ?? "";
  const rating = item.rating ?? 0;
  const reviews = item.reviewCount ?? 0;
  const hasVerifiedReviews = reviews > 0 && rating > 0;
  return {
    propertySlug,
    listingId: item.id,
    id: String(item.id),
    name: displayTitle,
    displayName: item.displayName ?? displayTitle,
    location: item.city || displayTitle || item.title || "",
    neighborhoods: [],
    image,
    price: item.pricePerNight ?? 0,
    pricingBreakdown: null,
    rating: hasVerifiedReviews ? rating : 0,
    reviews: hasVerifiedReviews ? reviews : 0,
    propertyType: "Homestay",
    // MKT-042: forward accommodationType, amenityCodes, and per-tenant fee/GST flags from GET /marketplace/listings.
    accommodationType: item.accommodationType ?? undefined,
    dormGenderPolicy: null,
    guests: item.maxGuests > 0 ? item.maxGuests : 2,
    bedrooms: null,
    hasWifi: false,
    hasParking: false,
    petFriendly: false,
    amenityCodes: Array.isArray(item.amenityCodes) ? item.amenityCodes : [],
    lastBookedAt: undefined,
    losDiscountMinNights: undefined,
    losDiscountPercent: undefined,
    losDiscount2MinNights: undefined,
    losDiscount2Percent: undefined,
    cancellationTier: null,
    // MKT-004: cross-tenant card — navigation must carry the owning tenant so the detail page
    // resolves the right listing instead of defaulting to the marketplace host's own tenant.
    tenantSlug: item.tenantSlug,
    hostIdentityVerified: item.hostIdentityVerified === true,
    marketplace: true,
    isGstRegistered: Boolean(item.isGstRegistered),
    chargesOnlinePaymentFee: typeof item.chargesOnlinePaymentFee === "boolean" ? item.chargesOnlinePaymentFee : undefined,
    messageHostOnly: item.messageHostOnly === true ? true : undefined,
    paymentCollectedBy: (item as { paymentCollectedBy?: string }).paymentCollectedBy,
    convenienceFeePercent: typeof item.convenienceFeePercent === "number" ? item.convenienceFeePercent : undefined,
    tenantId: item.tenantId ?? null,
    mealPlanCode: item.mealPlanCode ?? item.mealPlanCodes?.[0] ?? null,
    packageInclusions: item.packageInclusions ?? null,
    replyMinutesSamples: item.replyMinutesSamples ?? null,
    confirmedBookingsCount: item.confirmedBookingsCount ?? null,
    totalBookingRequestsCount: item.totalBookingRequestsCount ?? null,
    reviewPhotos: item.reviewPhotos ?? null,
    isGuestReadyHost: item.isGuestReadyHost === true,
    engagementBadge: item.engagementBadge ?? null,
  };
}

const NO_STAY = { checkIn: null, checkOut: null, guests: null };

const CityLandingPage = ({ citySlug }: CityLandingPageProps) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const forwardedParams = useMemo(() => {
    const winParams = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
    const out = new URLSearchParams();
    for (const key of ["brand", "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"]) {
      const val = searchParams.get(key) ?? winParams.get(key);
      if (val != null && val !== "") {
        out.set(key, val);
      }
    }
    return out;
  }, [searchParams]);
  const content = CITY_CONTENT[citySlug];
  const tenant = getTenantContext();
  const tenantOverrides = getTenantOverrides(tenant?.slug);
  const hideAtlasBranding = shouldHideAtlasBranding(tenant, tenantOverrides);
  const onMarketplaceHost = isMarketplaceMode() && isAtlastaysMarketplaceSurface();
  // MKT-055: on marketplace surfaces, never leak a single host tenant's name into city-guide copy.
  const isMarketplaceSurface =
    onMarketplaceHost ||
    forwardedParams.get("brand") === "atlastays" ||
    (typeof window !== "undefined" &&
      window.location.hostname.toLowerCase().includes("atlastays") &&
      !tenant?.slug);
  // GUEST-217 / TASK-7194: white-label & showcase tenants stay honestly on `/homestays-in-{city}`
  // with their own city-filtered inventory (or honest empty-city view) without leaking Atlas's
  // hardcoded Hyderabad/Goa editorial guide prose (KPHB, HITECity, Jubilee Hills, etc.).
  const isNonAtlasTenant = Boolean(tenant) && hideAtlasBranding && !onMarketplaceHost;
  const showAtlasEditorialGuide = !isNonAtlasTenant;
  const tenantBrandName = getTenantBrandName();
  const copyBrandOverride = isMarketplaceSurface ? "Atlastays" : undefined;
  const pageCopy = useMemo(
    () => ({
      metaTitle: withTenantBrandInCopy(content.metaTitle, copyBrandOverride),
      metaDescription: withTenantBrandInCopy(content.metaDescription, copyBrandOverride),
      introParagraphs: content.introParagraphs.map((p) => withTenantBrandInCopy(p, copyBrandOverride)),
      seasonParagraphs: content.seasonParagraphs.map((p) => withTenantBrandInCopy(p, copyBrandOverride)),
      faq: content.faq.map((item) => ({
        question: withTenantBrandInCopy(item.question, copyBrandOverride),
        answer: withTenantBrandInCopy(item.answer, copyBrandOverride),
      })),
    }),
    [content, copyBrandOverride],
  );
  const [cards, setCards] = useState<CityLandingCard[] | null>(null);
  const [availableCities, setAvailableCities] = useState<AvailableTenantCity[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [cityPerksById, setCityPerksById] = useState<Record<number, IncludedPerkItem[]>>({});
  const [cityReplyBadgeByTenant, setCityReplyBadgeByTenant] = useState<Record<string, string>>({});
  const [cityVerifiedPhotos, setCityVerifiedPhotos] = useState<PublicReviewPhoto[]>([]);
  const [onlyWithGuestPhotos, setOnlyWithGuestPhotos] = useState(false);


  const faqJsonLd = useMemo(
    () => ({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: pageCopy.faq.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: { "@type": "Answer", text: item.answer },
      })),
    }),
    [pageCopy.faq],
  );

  const load = useCallback(
    async (signal: AbortSignal) => {
      setLoading(true);
      setLoadError(null);
      const timeoutAc = new AbortController();
      const onOuterAbort = () => timeoutAc.abort();
      signal.addEventListener("abort", onOuterAbort, { once: true });
      const timer = setTimeout(() => timeoutAc.abort(), CITY_LISTINGS_TIMEOUT_MS);
      try {
        // MKT-004 / MKT-136 / MKT-149: cross-tenant city-scoped listings with bounded timeout + /marketplace/properties fallback.
        if (isMarketplaceMode() && isAtlastaysMarketplaceSurface()) {
          const rows = await fetchCityMarketplaceListings(content.cityName, timeoutAc.signal, signal);
          if (signal.aborted) return;
          const matched = rows.filter((row) => marketplaceListingMatchesCityKeywords(row, content.listingKeywords));
          setCards(matched.map(toMarketplaceCardModel));
          setAvailableCities([]);
        } else {
          const data = await fetchPublicListings(timeoutAc.signal);
          if (signal.aborted) return;
          const activeTenantOverrides = getTenantOverrides(getTenantContext()?.slug);
          const allow = getTenantPublicListingIdAllowlist(activeTenantOverrides);
          const allowedRows = allow.size > 0 ? data.filter((u) => allow.has(u.id)) : data;
          const matchedRows = allowedRows.filter((row) =>
            listingMatchesCityKeywords(row, content.listingKeywords),
          );
          setCards(matchedRows.map(toListingCardModel));
          setAvailableCities(collectAvailableTenantCities(allowedRows, citySlug));
        }
      } catch (e) {
        if (signal.aborted) return;
        setCards([]);
        setAvailableCities([]);
        console.error("City landing listings load failed:", e);
        setLoadError(t('sweep.weCouldnTLoadHomestaysFor'));
      } finally {
        clearTimeout(timer);
        signal.removeEventListener("abort", onOuterAbort);
        if (!signal.aborted) setLoading(false);
      }
    },
    [citySlug, content.cityName, content.listingKeywords, t],
  );

  useEffect(() => {
    const ac = new AbortController();
    void load(ac.signal);
    return () => ac.abort();
  }, [load, reloadKey]);

  const cardList = useMemo(() => cards ?? [], [cards]);

  // GUEST-205: every card shows the same server quote as search, the listing page and checkout (tonight, one night).
  const quoteItems = useMemo<MarketplaceCardPriceItem[]>(() => {
    const own = getTenantContext();
    return cardList.map((c) => ({
      id: c.listingId,
      tenantSlug: c.tenantSlug ?? own?.slug ?? "",
      chargesOnlinePaymentFee: c.marketplace ? c.chargesOnlinePaymentFee : hasRazorpayRail(own),
    }));
  }, [cardList]);
  const cardPrices = useMarketplaceCardPrices(quoteItems, NO_STAY);

  // MKT-135: Wire Wave 20 included perks, host responsiveness, and verified traveler photos on CityLandingPage
  useEffect(() => {
    if (!cardList.length) {
      setCityPerksById((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      setCityReplyBadgeByTenant((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      setCityVerifiedPhotos((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    const ac = new AbortController();
    let cancelled = false;

    const perkCards = cardList.filter(
      (c) => Boolean(c.mealPlanCode?.trim()) || (Array.isArray(c.packageInclusions) && c.packageInclusions.length > 0),
    );
    if (perkCards.length > 0) {
      void Promise.all(
        perkCards.slice(0, 20).map(async (c) => {
          const perks = await deriveIncludedPerksApi(c.mealPlanCode ?? null, c.packageInclusions ?? null, ac.signal);
          return [c.listingId, perks] as const;
        }),
      ).then((entries) => {
        if (cancelled) return;
        const map: Record<number, IncludedPerkItem[]> = {};
        for (const [id, perks] of entries) {
          if (perks.length > 0) map[id] = perks;
        }
        setCityPerksById(map);
      });
    } else {
      setCityPerksById((prev) => (Object.keys(prev).length === 0 ? prev : {}));
    }

    const respByTenant = new Map<string, CityLandingCard>();
    for (const c of cardList) {
      const slug = c.tenantSlug?.trim().toLowerCase();
      if (slug && Array.isArray(c.replyMinutesSamples) && c.replyMinutesSamples.length >= 5 && !respByTenant.has(slug)) {
        respByTenant.set(slug, c);
      }
    }
    if (respByTenant.size > 0) {
      void Promise.all(
        Array.from(respByTenant.entries()).map(async ([slug, c]) => {
          const resp = await computeHostResponsivenessApi(
            {
              hostTenantId: c.tenantId ?? c.listingId,
              replyMinutesSamples: c.replyMinutesSamples ?? [],
              confirmedBookings: c.confirmedBookingsCount ?? 0,
              totalBookingRequests: c.totalBookingRequestsCount ?? 0,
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
        setCityReplyBadgeByTenant(map);
      });
    } else {
      setCityReplyBadgeByTenant((prev) => (Object.keys(prev).length === 0 ? prev : {}));
    }

    const photoCandidates = cardList.flatMap((c) => (Array.isArray(c.reviewPhotos) ? c.reviewPhotos : []));
    if (photoCandidates.length > 0) {
      void filterVerifiedReviewPhotosApi(photoCandidates, ac.signal).then((photos) => {
        if (!cancelled) setCityVerifiedPhotos(photos);
      });
    } else {
      setCityVerifiedPhotos((prev) => (prev.length === 0 ? prev : []));
    }

    return () => {
      cancelled = true;
      ac.abort();
    };
  }, [cardList]);

  const displayedCards = useMemo(() => {
    if (!onlyWithGuestPhotos || cityVerifiedPhotos.length === 0) return cardList;
    const verifiedIds = new Set(cityVerifiedPhotos.map((p) => p.reviewId));
    return cardList.filter(
      (c) => Array.isArray(c.reviewPhotos) && c.reviewPhotos.some((rp) => verifiedIds.has(rp.reviewId)),
    );
  }, [cardList, cityVerifiedPhotos, onlyWithGuestPhotos]);

  const pagePath = `/homestays-in-${citySlug}`;
  const forwardedQuery = forwardedParams.toString();
  const homeHref = forwardedQuery ? `/?${forwardedQuery}` : "/";
  const searchHref = forwardedQuery ? `/search?${forwardedQuery}` : "/search";
  const isEmptyCity = !loading && !loadError && cardList.length === 0;
  // Avoid duplicating `<meta name="robots">` when InternalTenantRobotsMeta already manages it.
  const shouldNoindexEmptyTenantCity = isNonAtlasTenant && isEmptyCity && !getInternalTenantRobots();
  const seoTitle = showAtlasEditorialGuide
    ? pageCopy.metaTitle
    : `Homestays in ${content.cityName} | ${tenantBrandName}`;
  const seoDescription = showAtlasEditorialGuide
    ? pageCopy.metaDescription
    : isEmptyCity
      ? `No homestays listed in ${content.cityName} on ${tenantBrandName} yet. Explore available locations on ${tenantBrandName}.`
      : `Browse ${cardList.length} ${cardList.length === 1 ? "stay" : "stays"} in ${content.cityName} with ${tenantBrandName}. Book direct.`;

  const fallbackCityLinks = useMemo(() => {
    if (!onMarketplaceHost && availableCities.length > 0) {
      return availableCities.map((entry) => ({
        key: entry.city.toLowerCase(),
        label: entry.city,
        count: entry.count,
        href: forwardedQuery
          ? `${entry.href}${entry.href.includes("?") ? "&" : "?"}${forwardedQuery}`
          : entry.href,
      }));
    }
    if (onMarketplaceHost) {
      return CITY_DIRECTORY.filter((entry) => entry.slug !== citySlug).map((entry) => ({
        key: entry.slug,
        label: entry.name,
        count: null as number | null,
        href: forwardedQuery ? `${entry.path}?${forwardedQuery}` : entry.path,
      }));
    }
    return [];
  }, [availableCities, citySlug, forwardedQuery, onMarketplaceHost]);

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 py-4 sm:py-8 text-text-primary">
      <SEO
        title={seoTitle}
        description={seoDescription}
        url={pagePath}
        jsonLd={showAtlasEditorialGuide ? faqJsonLd : undefined}
        noindex={shouldNoindexEmptyTenantCity}
      />

      {/* MKT-056: compact header + stay count so the first stay card renders above the fold on 393px */}
      <header className="mb-4 sm:mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
          {showAtlasEditorialGuide ? t('sweep.destinationGuide') : tenantBrandName}
        </p>
        <h1 className="mt-1 text-2xl sm:text-4xl font-bold text-text-primary">
          {showAtlasEditorialGuide ? content.h1 : `Homestays in ${content.cityName}`}
        </h1>
        <p className="mt-1.5 text-sm text-text-muted max-w-3xl">
          {!loading && !loadError && cardList.length > 0
            ? `${cardList.length} ${cardList.length === 1 ? "stay" : "stays"} in ${content.cityName} · Book direct with ${showAtlasEditorialGuide ? "the owner" : tenantBrandName}.`
            : isEmptyCity
              ? `No stays currently listed in ${content.cityName}.`
              : `Browse available homes in ${content.cityName} and book direct.`}
          {/* TASK-4516: server-side city filter planned (warm backlog item D4) */}
        </p>
      </header>

      <article className="prose prose-neutral max-w-none dark:prose-invert">
        {loading && (
          <p className="text-text-muted not-prose" role="status">
            {t('sweep.loadingListings')}
          </p>
        )}
        {loadError && (
          <div className="rounded-2xl border border-red-200 bg-red-50/70 p-4 not-prose space-y-2" role="alert" data-testid="city-landing-load-error">
            <p className="text-red-700 text-sm">{loadError}</p>
            <button
              type="button"
              data-testid="city-landing-retry-btn"
              onClick={() => setReloadKey((k) => k + 1)}
              className="inline-flex min-h-[44px] items-center rounded-lg border border-red-300 bg-white px-4 py-2 text-xs font-semibold text-red-800 hover:bg-red-50"
            >
              {t('payLink.tryAgain')}
            </button>
          </div>
        )}
        {isEmptyCity && (
          <div
            className="rounded-2xl border border-border-subtle bg-bg-surface p-6 not-prose space-y-5"
            data-testid="city-landing-empty"
          >
            <div className="space-y-1.5">
              <p className="text-base font-semibold text-text-primary">
                {isNonAtlasTenant
                  ? fallbackCityLinks.length > 0
                    ? `No homestays listed in ${content.cityName} on ${tenantBrandName} yet — explore our available locations below.`
                    : `No homestays listed in ${content.cityName} on ${tenantBrandName} yet.`
                  : t('sweep.noPublishedListingsMatchedOurKeywords', { cityName: content.cityName })}
              </p>
              {fallbackCityLinks.length > 0 && (
                <p className="text-sm text-text-muted">
                  {t("marketplace.chooseAvailableLocation")}
                </p>
              )}
            </div>

            {fallbackCityLinks.length > 0 && (
              <div className="space-y-2" data-testid="city-landing-available-locations">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-text-muted">
                  {t("marketplace.availableLocations")}
                </p>
                <ul className="flex flex-wrap gap-2.5 list-none p-0 m-0" role="list">
                  {fallbackCityLinks.map((loc) => (
                    <li key={loc.key}>
                      <Link
                        to={loc.href}
                        data-testid={`city-landing-location-link-${loc.key.replace(/[^a-z0-9]+/g, "-")}`}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border-subtle bg-bg-primary px-4 py-2 text-sm font-semibold text-text-primary hover:border-cta-primary hover:text-cta-primary transition-colors"
                      >
                        <span>{loc.label}</span>
                        {loc.count != null && (
                          <span className="text-xs font-normal text-text-muted">
                            ({loc.count})
                          </span>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to={homeHref}
                data-testid="city-landing-browse-all-homes"
                className="inline-flex min-h-[44px] items-center rounded-xl bg-cta-primary px-5 py-3 text-sm font-semibold text-[var(--text-on-cta)] shadow hover:bg-cta-secondary no-underline"
              >
                {t("marketplace.exploreAllHomes")}
              </Link>
              <button
                type="button"
                data-testid="city-landing-open-search"
                onClick={() => {
                  const cur = new URLSearchParams(window.location.search);
                  const preserved = new URLSearchParams();
                  for (const [k, v] of cur.entries()) {
                    if (k === "brand" || k.startsWith("utm_")) preserved.set(k, v);
                  }
                  const qs = preserved.toString();
                  navigate(onMarketplaceHost ? (qs ? `/?${qs}` : "/") : searchHref);
                }}
                className="inline-flex min-h-[44px] items-center rounded-xl border border-border-subtle bg-bg-primary px-5 py-3 text-sm font-semibold text-text-primary hover:border-cta-primary hover:text-cta-primary"
              >
                {t('sweep.openSearch')}
              </button>
            </div>
          </div>
        )}
        {!loading && cardList.length > 0 && (
          <>
            {cityVerifiedPhotos.length > 0 && (
              <div className="mb-4 not-prose" data-testid="city-verified-photos-section">
                <VerifiedTravelerPhotoStrip
                  photos={cityVerifiedPhotos}
                  onToggleFilter={setOnlyWithGuestPhotos}
                />
              </div>
            )}
            <section
              className="grid grid-cols-1 gap-6 md:grid-cols-2 not-prose"
              aria-label={t('sweep.homestaysIn', { cityName: content.cityName })}
              data-testid="city-landing-listings"
            >
              {displayedCards.map((c) => {
                // MKT-014 / MKT-042: city-page cards carry an `<a href>` so non-JS crawlers can follow a city
                // page to its homes. Mirrors MarketplaceHomepage.tsx's `marketplaceListingPath` and
                // the MKT-004 cross-tenant `?tenant=` carry + active `brand` / `utm_*` params.
                const basePath = buildHomeUnitPath(c.propertySlug, c.listingId);
                const cardParams = new URLSearchParams();
                if (c.tenantSlug) {
                  cardParams.set("tenant", c.tenantSlug);
                }
                if (c.marketplace) {
                  forwardedParams.forEach((val, key) => {
                    cardParams.set(key, val);
                  });
                }
                const queryStr = cardParams.toString();
                const href = queryStr ? `${basePath}?${queryStr}` : basePath;
                const replySpeedBadge = c.tenantSlug
                  ? (cityReplyBadgeByTenant[c.tenantSlug.trim().toLowerCase()] ?? null)
                  : null;
                const includedPerks = cityPerksById[c.listingId] ?? [];
                return (
                  <div key={c.id} className="space-y-2">
                    <ListingCard
                      marketplace={c.marketplace}
                      hostIdentityVerified={c.hostIdentityVerified}
                      id={c.id}
                      name={c.name}
                      displayName={c.displayName}
                      location={c.location}
                      neighborhoods={c.neighborhoods}
                      image={c.image}
                      price={c.price}
                      pricingBreakdown={c.pricingBreakdown}
                      rating={c.rating}
                      reviews={c.reviews}
                      propertyType={c.propertyType}
                      accommodationType={c.accommodationType}
                      dormGenderPolicy={c.dormGenderPolicy}
                      guests={c.guests}
                      bedrooms={c.bedrooms}
                      hasWifi={c.hasWifi}
                      hasParking={c.hasParking}
                      petFriendly={c.petFriendly}
                      amenityCodes={c.amenityCodes}
                      lastBookedAt={c.lastBookedAt}
                      losDiscountMinNights={c.losDiscountMinNights ?? null}
                      losDiscountPercent={c.losDiscountPercent ?? null}
                      losDiscount2MinNights={c.losDiscount2MinNights ?? null}
                      losDiscount2Percent={c.losDiscount2Percent ?? null}
                      cancellationTier={c.cancellationTier ?? null}
                      isGstRegistered={c.isGstRegistered}
                      isGuestReadyHost={c.isGuestReadyHost}
                      engagementBadge={c.engagementBadge}
                      chargesOnlinePaymentFee={c.chargesOnlinePaymentFee}
                      messageHostOnly={c.messageHostOnly}
                      convenienceFeePercent={c.convenienceFeePercent}
                      estimateNights={1}
                      quotedPrice={cardPrices.get(c.listingId) ?? { status: 'loading' }}
                      paidOnAtlastays={isPaidOnAtlastays(c.paymentCollectedBy)}
                      href={href}
                    />
                    <MarketplaceWave20Badges
                      replySpeedBadge={replySpeedBadge}
                      includedPerks={includedPerks}
                    />
                  </div>
                );
              })}
            </section>
          </>
        )}

        {/* MKT-056: editorial guide prose stays in DOM for SEO crawlers & FAQPage JSON-LD, placed below the live stays grid.
            GUEST-217 / TASK-7194: omitted on non-Atlas / white-label tenants so Atlas Hyderabad/Goa prose never leaks. */}
        {showAtlasEditorialGuide && (
          <section className="mt-12 not-prose" data-testid="city-landing-guide">
            <div className="space-y-4 text-base leading-relaxed text-text-primary">
              {pageCopy.introParagraphs.map((p, i) => (
                <p key={`intro-${i}`}>{p}</p>
              ))}
            </div>

            <h2 className="text-2xl font-bold text-text-primary mt-12 mb-4">{content.areasTitle}</h2>
            <ul className="space-y-6 list-none p-0 m-0">
              {content.areas.map((a) => (
                <li key={a.title} className="rounded-2xl border border-border-subtle bg-bg-surface p-5 shadow-sm">
                  <h3 className="text-lg font-semibold text-text-primary">{a.title}</h3>
                  <p className="mt-2 text-sm text-text-muted leading-relaxed">{a.body}</p>
                </li>
              ))}
            </ul>

            <h2 className="text-2xl font-bold text-text-primary mt-12 mb-4">{content.seasonTitle}</h2>
            <div className="space-y-3 text-base leading-relaxed text-text-primary">
              {pageCopy.seasonParagraphs.map((p, i) => (
                <p key={`season-${i}`}>{p}</p>
              ))}
            </div>

            <h2 className="text-2xl font-bold text-text-primary mt-14 mb-4">{t('sweep.frequentlyAskedQuestions')}</h2>
            <dl className="space-y-6">
              {pageCopy.faq.map((item) => (
                <div key={item.question} className="rounded-2xl border border-border-subtle bg-bg-surface p-5">
                  <dt className="font-semibold text-text-primary">{item.question}</dt>
                  <dd className="mt-2 text-sm text-text-muted leading-relaxed">{item.answer}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </article>
    </div>
  );
};

export default CityLandingPage;
