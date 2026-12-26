import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";

import { CITY_DIRECTORY, type CityDirectoryEntry } from "@/content/cities/cityDirectory";
import { sanitizeGuestImageUrl, toTransformedGuestImageUrl } from "@/utils/guestImageUrl";
import { useTranslation } from '@/hooks/useTranslation';

/** The slice of a marketplace card this strip reads, to borrow a real photo for a city's chip. */
export type DestinationStripListing = {
  city?: string | null;
  title?: string | null;
  coverImageUrl?: string | null;
};

type ExploreDestinationsStripProps = {
  /** Listings already loaded on the page. Only used for thumbnails; no counts, no extra request. */
  listings?: readonly DestinationStripListing[];
};

/** Whole-word match of the city's name in the listing's city or title, so "Goa" never matches "Goat Farm Stay". */
function listingIsInCity(listing: DestinationStripListing, cityName: string): boolean {
  const haystack = `${listing.city ?? ""} ${listing.title ?? ""}`;
  const word = new RegExp(`(^|[^a-z0-9])${cityName.toLowerCase()}($|[^a-z0-9])`, "i");
  return word.test(haystack);
}

type Chip = { key: string; name: string; to: string };

/**
 * MKT-034: "Explore Top Destinations" quick-filter strip under the marketplace hero. GUEST-202: only cities that have at
 * least one home, counted as `/destinations` counts them. A city with a guide links to `/homestays-in-{slug}`; a city
 * with homes and no guide links to search for that city. A chip shows a thumbnail only when a listing already loaded on
 * the page is in that city, otherwise a pin. No stay counts here; the directory with counts is `/destinations`.
 */
export default function ExploreDestinationsStrip({ listings = [] }: ExploreDestinationsStripProps) {
  const { t } = useTranslation();
  const { search } = useLocation();
  const carryParams = new URLSearchParams();
  for (const [k, v] of new URLSearchParams(search).entries()) {
    if (k === "brand" || k.startsWith("utm_")) carryParams.set(k, v);
  }
  const carryQs = carryParams.toString();
  const withCarry = (path: string) => (carryQs ? `${path}?${carryQs}` : path);
  const searchFor = (city: string) => `/search?${new URLSearchParams([["city", city], ...carryParams]).toString()}`;

  // Empty until counted, and empty if the count fails: a chip must never lead to a page with no homes.
  const [chips, setChips] = useState<{ guides: CityDirectoryEntry[]; others: string[] }>({ guides: [], others: [] });
  useEffect(() => {
    const ac = new AbortController();
    import("@/utils/cityStayCounts")
      .then(async ({ fetchAllMarketplaceStays, countStaysByCity, citiesWithoutGuide }) => {
        const rows = await fetchAllMarketplaceStays(ac.signal);
        if (ac.signal.aborted) return;
        const counts = countStaysByCity(rows);
        setChips({ guides: CITY_DIRECTORY.filter((c) => counts[c.slug]), others: citiesWithoutGuide(rows) });
      })
      .catch(() => {
        // The "All destinations" link stays; no chip is better than an empty destination.
      });
    return () => ac.abort();
  }, []);

  const entries: Chip[] = [
    ...chips.guides.map((c) => ({ key: c.slug, name: c.name, to: withCarry(c.path) })),
    ...chips.others.map((name) => ({
      key: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      name,
      to: searchFor(name),
    })),
  ];

  return (
    <nav aria-labelledby="marketplace-destinations-heading" className="mt-6" data-testid="marketplace-destinations-strip">
      <div className="flex items-baseline justify-between gap-3">
        {/* A labelled nav landmark, not an <h2>: the card grid below owns the page's level-2 headings (one per listing). */}
        <p id="marketplace-destinations-heading" className="text-base font-semibold text-text-primary">
          {t('sweep.exploreTopDestinations')}
        </p>
        <Link to={withCarry("/destinations")} className="inline-flex min-h-11 items-center text-sm font-medium text-text-body underline hover:text-text-primary" data-testid="marketplace-destinations-all">
          {t('sweep.allDestinations')}
        </Link>
      </div>
      <ul className="mt-3 flex gap-2 overflow-x-auto pb-1" role="list">
        {entries.map((city) => {
          const withPhoto = listings.find(
            (l) => Boolean(sanitizeGuestImageUrl(l.coverImageUrl)) && listingIsInCity(l, city.name),
          );
          const thumb = toTransformedGuestImageUrl(withPhoto?.coverImageUrl, 160);
          return (
            <li key={city.key} className="shrink-0">
              <Link
                to={city.to}
                data-testid={`marketplace-destination-chip-${city.key}`}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-bg-surface py-1 pl-1 pr-4 text-sm font-medium text-text-primary shadow-sm transition-colors hover:border-border-subtle hover:bg-bg-muted"
              >
                {thumb ? (
                  <img
                    src={thumb}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 rounded-full object-cover"
                    data-testid="marketplace-destination-thumb"
                  />
                ) : (
                  <span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-full bg-bg-muted text-base">
                    📍
                  </span>
                )}
                {city.name}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
