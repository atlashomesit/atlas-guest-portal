import type { PublicListing } from "@/api/listingClient";
import { CITY_LANDING_SLUGS, type CityLandingSlug } from "@/content/cities/cityLandingSlugs";
import { textMatchesCityKeywords } from "../../functions/_lib/cityKeywordMatch";

/**
 * TASK-1479 / GUEST-217: `GET /listings/public` does not yet support `?city=` — match listings
 * client-side using canonical `city`, addresses, and titles against curated keywords for each
 * destination.
 */
export function listingMatchesCityKeywords(
  listing: PublicListing,
  keywords: readonly string[],
): boolean {
  const address = [listing.propertyAddress, listing.locationAddress, listing.address]
    .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
    .join(" ");
  const title = [listing.propertyName, listing.name, listing.displayName]
    .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
    .join(" ");
  return textMatchesCityKeywords(
    {
      city: listing.city,
      address,
      title,
    },
    keywords,
  );
}

/**
 * MKT-004: cross-tenant `GET /marketplace/listings` row shape (`MarketplaceListingDto`) — no
 * per-listing address field, only `city` and `title`. Same matching rule, applied to what this
 * DTO actually returns.
 */
export type MarketplaceCityMatchCandidate = {
  city?: string | null;
  title?: string | null;
};

export function marketplaceListingMatchesCityKeywords(
  item: MarketplaceCityMatchCandidate,
  keywords: readonly string[],
): boolean {
  return textMatchesCityKeywords({ city: item.city, title: item.title }, keywords);
}

export type AvailableTenantCity = {
  city: string;
  count: number;
  /** Non-null when this city has a dedicated `/homestays-in-{slug}` route. */
  citySlug: CityLandingSlug | null;
  /** Navigation destination: `/homestays-in-{slug}` when registered, else `/search?city=...`. */
  href: string;
};

const CITY_NAME_TO_SLUG: Record<string, CityLandingSlug> = {
  goa: "goa",
  coorg: "coorg",
  kodagu: "coorg",
  hyderabad: "hyderabad",
  manali: "manali",
  bengaluru: "bengaluru",
  bangalore: "bengaluru",
  gurugram: "gurugram",
  gurgaon: "gurugram",
  nashik: "nashik",
  guwahati: "guwahati",
  jalandhar: "jalandhar",
};

const KNOWN_CITY_PATTERNS: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: "Hyderabad", pattern: /\bhyderabad\b/i },
  { label: "Goa", pattern: /\bgoa\b/i },
  { label: "Coorg", pattern: /\b(coorg|kodagu)\b/i },
  { label: "Manali", pattern: /\bmanali\b/i },
  { label: "Bengaluru", pattern: /\b(bengaluru|bangalore)\b/i },
  { label: "Gurugram", pattern: /\b(gurugram|gurgaon)\b/i },
  { label: "Nashik", pattern: /\bnashik\b/i },
  { label: "Guwahati", pattern: /\bguwahati\b/i },
  { label: "Jalandhar", pattern: /\bjalandhar\b/i },
];

function resolveRegisteredCitySlug(cityLabel: string): CityLandingSlug | null {
  const normalized = cityLabel.trim().toLowerCase();
  if (normalized in CITY_NAME_TO_SLUG) {
    return CITY_NAME_TO_SLUG[normalized];
  }
  const direct = CITY_LANDING_SLUGS.find((slug) => slug === normalized);
  return direct ?? null;
}

function inferCityFromListing(listing: PublicListing): string | null {
  if (typeof listing.city === "string" && listing.city.trim().length > 0) {
    return listing.city.trim();
  }
  const addr = [listing.propertyAddress, listing.locationAddress, listing.address]
    .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
    .join(", ");
  if (!addr) return null;

  for (const candidate of KNOWN_CITY_PATTERNS) {
    if (candidate.pattern.test(addr)) return candidate.label;
  }

  // Fallback: extract the most likely city segment from comma-separated addresses
  // (ignoring "India", pure numbers / 6-digit PINs, and state-only segments with trailing PIN).
  const segments = addr
    .split(",")
    .map((s) => s.replace(/\b\d{5,6}\b/g, "").trim())
    .filter((s) => s.length >= 3 && !/^india$/i.test(s) && !/^\d+$/.test(s));
  if (segments.length >= 2) {
    return segments[segments.length - 2];
  }
  return segments[0] ?? null;
}

/**
 * GUEST-217: Collect distinct cities from a tenant's live listings so an empty city landing
 * page can offer honest, clickable navigation to locations where the tenant actually has homes.
 */
export function collectAvailableTenantCities(
  listings: readonly PublicListing[],
  excludeSlug?: CityLandingSlug,
): AvailableTenantCity[] {
  const counts = new Map<string, { city: string; count: number; order: number }>();
  let order = 0;

  for (const listing of listings) {
    const city = inferCityFromListing(listing);
    if (!city) continue;
    const key = city.toLowerCase();
    const existing = counts.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(key, { city, count: 1, order: order++ });
    }
  }

  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.order - b.order)
    .map(({ city, count }) => {
      const citySlug = resolveRegisteredCitySlug(city);
      const href = citySlug
        ? `/homestays-in-${citySlug}`
        : `/search?city=${encodeURIComponent(city)}`;
      return { city, count, citySlug, href };
    })
    .filter((entry) => !excludeSlug || entry.citySlug !== excludeSlug);
}
