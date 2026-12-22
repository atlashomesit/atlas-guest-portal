/**
 * MKT-034 / GUEST-202: which cities have homes, counted one way for `/destinations` and the homepage strip.
 * Imports the nine city-guide JSON bundles, so the homepage loads this module lazily.
 */
import { buildApiUrl } from "@/api/client";
import { CITY_DIRECTORY } from "@/content/cities/cityDirectory";
import type { CityLandingSlug } from "@/content/cities/cityLandingSlugs";
import { marketplaceListingMatchesCityKeywords, type MarketplaceCityMatchCandidate } from "@/utils/cityListingFilter";

import coorgContent from "@/content/cities/coorg.json";
import goaContent from "@/content/cities/goa.json";
import hyderabadContent from "@/content/cities/hyderabad.json";
import manaliContent from "@/content/cities/manali.json";
import bengaluruContent from "@/content/cities/bengaluru.json";
import gurugramContent from "@/content/cities/gurugram.json";
import nashikContent from "@/content/cities/nashik.json";
import guwahatiContent from "@/content/cities/guwahati.json";
import jalandharContent from "@/content/cities/jalandhar.json";

/** The same keyword lists each city guide uses to decide which listings belong to it. */
const CITY_KEYWORDS: Record<CityLandingSlug, readonly string[]> = {
  goa: goaContent.listingKeywords,
  coorg: coorgContent.listingKeywords,
  hyderabad: hyderabadContent.listingKeywords,
  manali: manaliContent.listingKeywords,
  bengaluru: bengaluruContent.listingKeywords,
  gurugram: gurugramContent.listingKeywords,
  nashik: nashikContent.listingKeywords,
  guwahati: guwahatiContent.listingKeywords,
  jalandhar: jalandharContent.listingKeywords,
};

const MARKETPLACE_PAGE_SIZE = 50;
/** Hard stop so a misbehaving `total` can never loop: 20 pages x 50 = 1,000 listings. */
const MAX_PAGES = 20;

type MarketplaceListingsPage = { items?: MarketplaceCityMatchCandidate[]; total?: number };

/** MKT-034: pages the existing cross-tenant `GET /marketplace/listings` (no new endpoint), as CityLandingPage does. */
export async function fetchAllMarketplaceStays(signal: AbortSignal): Promise<MarketplaceCityMatchCandidate[]> {
  const out: MarketplaceCityMatchCandidate[] = [];
  let total = Infinity;
  for (let page = 1; page <= MAX_PAGES && out.length < total; page += 1) {
    const params = new URLSearchParams({ page: String(page), pageSize: String(MARKETPLACE_PAGE_SIZE) });
    const res = await fetch(buildApiUrl(`/marketplace/listings?${params.toString()}`), { signal });
    if (!res.ok) throw new Error(`marketplace listings ${res.status}`);
    const data = (await res.json()) as MarketplaceListingsPage;
    const items = Array.isArray(data.items) ? data.items : [];
    out.push(...items);
    total = typeof data.total === "number" ? data.total : out.length;
    if (items.length === 0) break;
  }
  return out;
}

/** Stays per city guide, counted with the guide's own keyword rule. A city with none is simply absent from the map. */
export function countStaysByCity(rows: readonly MarketplaceCityMatchCandidate[]): Partial<Record<CityLandingSlug, number>> {
  const counts: Partial<Record<CityLandingSlug, number>> = {};
  for (const city of CITY_DIRECTORY) {
    const n = rows.filter((row) => marketplaceListingMatchesCityKeywords(row, CITY_KEYWORDS[city.slug])).length;
    if (n > 0) counts[city.slug] = n;
  }
  return counts;
}

/** Cities that have homes but no city guide (for example Varanasi), by name, most homes first. */
export function citiesWithoutGuide(rows: readonly MarketplaceCityMatchCandidate[]): string[] {
  const found = new Map<string, { name: string; count: number }>();
  for (const row of rows) {
    const name = row.city?.trim();
    if (!name) continue;
    if (CITY_DIRECTORY.some((city) => marketplaceListingMatchesCityKeywords(row, CITY_KEYWORDS[city.slug]))) continue;
    const key = name.toLowerCase();
    const entry = found.get(key) ?? { name, count: 0 };
    entry.count += 1;
    found.set(key, entry);
  }
  return [...found.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).map((c) => c.name);
}
