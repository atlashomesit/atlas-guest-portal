/**
 * TASK-1040085 & GUEST-051: Shared helpers for Property Details navigation and Similar Stays cards
 * across default (`Homepage_PropertyDetails.tsx`) and heritage (`themes/heritage/PropertyDetails.tsx`) surfaces.
 */
import { getPropertySlug } from './navigation';

const SEARCH_FILTER_KEYS = [
  'city',
  'destination',
  'checkIn',
  'checkOut',
  'guests',
  'adults',
  'children',
  'minPrice',
  'maxPrice',
  'category',
  'amenity',
  'amenities',
  'sort',
  'sortBy',
  'freeCancellation',
  'mealPlan',
  'swLat',
  'swLng',
  'neLat',
  'neLng',
] as const;

export function hasPropertyDetailSearchFilters(searchParams: URLSearchParams): boolean {
  return SEARCH_FILTER_KEYS.some((k) => searchParams.has(k));
}

/**
 * TASK-1040085: Preserves `?brand=atlastays` and `utm_*` attribution query parameters
 * when navigating back to marketplace home (`/`) or `/search`, even when the guest
 * arrived directly on a property detail page without search filter parameters.
 */
export function buildPropertyDetailBackHref(
  searchParams: URLSearchParams,
  isMarketplace: boolean,
): string {
  const hasFilters = hasPropertyDetailSearchFilters(searchParams);

  if (isMarketplace) {
    const isTenantScoped = searchParams.get('scope')?.trim().toLowerCase() === 'tenant' && Boolean(searchParams.get('tenant')?.trim());
    if (hasFilters) {
      const cleanParams = new URLSearchParams(searchParams);
      if (!isTenantScoped) {
        cleanParams.delete('tenant');
      }
      const qs = cleanParams.toString();
      return qs ? `/?${qs}` : '/';
    }

    const preserved = new URLSearchParams();
    if (isTenantScoped) {
      preserved.set('tenant', searchParams.get('tenant')!.trim());
      preserved.set('scope', 'tenant');
    }
    const brand = searchParams.get('brand');
    if (brand && brand.trim() !== '') {
      preserved.set('brand', brand.trim());
    }
    searchParams.forEach((value, key) => {
      if (key.toLowerCase().startsWith('utm_') && value.trim() !== '') {
        preserved.append(key, value);
      }
    });
    const qs = preserved.toString();
    return qs ? `/?${qs}` : '/';
  }

  if (hasFilters) {
    return `/search?${searchParams.toString()}`;
  }

  const preservedUtm = new URLSearchParams();
  searchParams.forEach((value, key) => {
    if (key.toLowerCase().startsWith('utm_') && value.trim() !== '') {
      preservedUtm.append(key, value);
    }
  });
  const utmQs = preservedUtm.toString();
  return utmQs ? `/search?${utmQs}` : '/search';
}

/**
 * Resolves the canonical URL slug segment for a Similar stays card.
 * Prefers the listing's explicit slug (`slug` / `propertySlug` / `property_slug` / `unitSlug`),
 * then the listing's own `name` / `title` (matching HomePage_Locations & SearchPage canonical URLs
 * like `/homes/atlas201/2`), falling back to `propertyName` only when listing name is absent.
 */
export function resolveSimilarStaySlug(it: Record<string, unknown>): string {
  const explicitSlug =
    (typeof it.slug === 'string' && it.slug.trim()) ||
    (typeof it.propertySlug === 'string' && it.propertySlug.trim()) ||
    (typeof it.property_slug === 'string' && it.property_slug.trim()) ||
    (typeof it.unitSlug === 'string' && it.unitSlug.trim()) ||
    (typeof it.unit_slug === 'string' && it.unit_slug.trim()) ||
    '';
  if (explicitSlug) {
    return getPropertySlug({ property_slug: explicitSlug });
  }
  const listingName = typeof it.name === 'string' && it.name.trim() ? it.name.trim() : undefined;
  const title = typeof it.title === 'string' && it.title.trim() ? it.title.trim() : undefined;
  const propertyName = typeof it.propertyName === 'string' && it.propertyName.trim() ? it.propertyName.trim() : undefined;
  return getPropertySlug({
    name: listingName ?? title ?? propertyName,
    property_name: listingName ?? title ?? propertyName,
  });
}

/**
 * TASK-1040085 / GUEST-051: Builds query string for similar-stay links preserving
 * `tenant`, `brand`, and `utm_*` context.
 */
export function buildSimilarStayHref(
  basePath: string,
  tenantSlugFromUrl: string | null | undefined,
  searchParams: URLSearchParams,
): string {
  const qp = new URLSearchParams();
  if (tenantSlugFromUrl && tenantSlugFromUrl.trim() !== '') {
    qp.set('tenant', tenantSlugFromUrl.trim());
  }
  const brand = searchParams.get('brand');
  if (brand && brand.trim() !== '') {
    qp.set('brand', brand.trim());
  }
  searchParams.forEach((value, key) => {
    if (key.toLowerCase().startsWith('utm_') && value.trim() !== '') {
      qp.append(key, value);
    }
  });
  const qs = qp.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

export interface SimilarStayMeta {
  nightlyRate: number | null;
  currency: string;
  maxGuests: number | null;
  rating: number | null;
  reviewCount: number | null;
}

/**
 * GUEST-051: Extracts nightly rate, maxGuests, and verified (>= 4.0) rating/review metadata
 * from a `/listings/{id}/similar` item.
 */
export function extractSimilarStayMeta(it: Record<string, unknown>): SimilarStayMeta {
  const rawRate =
    it.baseNightlyRate ??
    it.BaseNightlyRate ??
    it.pricePerNight ??
    it.property_price ??
    it.nightlyRate;
  const parsedRate = Number(rawRate);
  const nightlyRate = Number.isFinite(parsedRate) && parsedRate > 0 ? Math.round(parsedRate) : null;

  const currency =
    typeof it.currency === 'string' && it.currency.trim() !== ''
      ? it.currency.trim().toUpperCase()
      : 'INR';

  const rawGuests = it.maxGuests ?? it.MaxGuests ?? it.guests;
  const parsedGuests = Number(rawGuests);
  const maxGuests = Number.isFinite(parsedGuests) && parsedGuests > 0 ? Math.floor(parsedGuests) : null;

  const rawRating = it.propertyRating ?? it.rating ?? it.averageRating ?? it.property_rating;
  const parsedRating = Number(rawRating);
  const rawReviews = it.reviewCount ?? it.property_reviews ?? it.reviews;
  const parsedReviews = Number(rawReviews);
  const reviewCount = Number.isFinite(parsedReviews) && parsedReviews > 0 ? Math.floor(parsedReviews) : null;
  // Enforce founder rule: sub-4-star ratings are never surfaced on guest cards
  const rating =
    Number.isFinite(parsedRating) && parsedRating >= 4
      ? parsedRating
      : null;

  return { nightlyRate, currency, maxGuests, rating, reviewCount };
}

/**
 * GUEST-051: Sorts similar stays so listings accommodating `targetGuests` appear first,
 * preserving server relative order within each bucket.
 */
export function selectSimilarStaysForParty<T extends Record<string, unknown>>(
  items: T[],
  targetGuests: number | null | undefined,
  limit = 4,
): T[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const party = Number(targetGuests);
  if (!Number.isFinite(party) || party <= 0) {
    return items.slice(0, limit);
  }
  const fits: T[] = [];
  const smaller: T[] = [];
  for (const item of items) {
    const g = Number(item.maxGuests ?? item.MaxGuests ?? 0);
    if (!Number.isFinite(g) || g <= 0 || g >= party) {
      fits.push(item);
    } else {
      smaller.push(item);
    }
  }
  return [...fits, ...smaller].slice(0, limit);
}

/**
 * GUEST-062: "similar" means the same city. Drops similar-stay items that name a different city than the
 * listing being viewed (a Udaipur suite was offering four Jaipur rooms). An item that names no city is kept
 * (we cannot tell), and so is every item when the viewed listing has no city.
 */
export function keepSimilarStaysInSameCity<T extends Record<string, unknown>>(
  items: T[],
  city: string | null | undefined,
): T[] {
  if (!Array.isArray(items)) return [];
  const want = (city ?? '').trim().toLowerCase();
  if (!want) return items;
  return items.filter((item) => {
    const raw = item.city ?? item.City;
    const have = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    return !have || have === want;
  });
}

/**
 * GUEST-065: what a similar-stay card says about price. It used to print the home's listed base rate
 * ("from ₹3,500 / night"), which is not what the guest pays (the real price takes the direct-booking
 * discount off and depends on the dates), so it disagreed with the price the same home shows on the
 * home page. The card names no number; the home's own page prices the guest's dates.
 */
export const SIMILAR_STAY_PRICE_HINT = 'See the price for your dates';

export function formatSimilarStayPrice(nightlyRate: number, currency = 'INR'): string {
  if (currency === 'INR') {
    return `from ₹${nightlyRate.toLocaleString('en-IN')} / night`;
  }
  try {
    const formatted = new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(nightlyRate);
    return `from ${formatted} / night`;
  } catch {
    return `from ₹${nightlyRate.toLocaleString('en-IN')} / night`;
  }
}
