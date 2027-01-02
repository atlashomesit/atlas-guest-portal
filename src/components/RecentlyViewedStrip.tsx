/**
 * TASK-1459: Horizontal strip of recently viewed listings (localStorage).
 */

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getRecentlyViewed, removeRecentlyViewed, type GuestListingHistoryItem } from "../utils/guestHistory";
import { sanitizeGuestImageUrl } from "../utils/guestImageUrl";
import { appendQuerySuffix } from "../utils/navigation";
import { getPropertyDesignImage } from "../config/branding";
import OptimizedImage from "./ui/OptimizedImage";
import { useTranslation } from '@/hooks/useTranslation';

const DISPLAY_CAP = 8;

function readItems(): GuestListingHistoryItem[] {
  return getRecentlyViewed().slice(0, DISPLAY_CAP);
}

export interface RecentlyViewedStripProps {
  /**
   * When active search dates have confirmed availability, restrict the strip to
   * listings present in this available ID set so already-booked units are omitted.
   */
  availableListingIds?: ReadonlySet<number> | null;
  /**
   * True only when live availability for the active search dates has been
   * confirmed. Prevents misleading availability claims during browse-all or
   * unconfirmed states.
   */
  availabilityConfirmed?: boolean;
  /** Optional query string (e.g. "?checkIn=...&checkOut=...") preserved on card links. */
  querySuffix?: string;
}

export default function RecentlyViewedStrip({
  availableListingIds = null,
  availabilityConfirmed = false,
  querySuffix = "",
}: RecentlyViewedStripProps = {}) {
  const { t } = useTranslation();
  const [items, setItems] = useState(readItems);

  useEffect(() => {
    const refresh = () => setItems(readItems());
    window.addEventListener("storage", refresh);
    window.addEventListener("atlas-recently-viewed-changed", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("atlas-recently-viewed-changed", refresh);
    };
  }, []);

  const visibleItems = availableListingIds
    ? items.filter((it) => availableListingIds.has(it.listingId))
    : items;

  if (visibleItems.length === 0) return null;

  return (
    <section
      className="rounded-2xl border border-border-subtle bg-bg-surface px-4 py-4 shadow-sm"
      data-testid="recently-viewed-strip"
      aria-label={t('sweep.recentlyViewed2')}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-text-muted">{t('sweep.recentlyViewed2')}</h2>
        <Link to="/recent" className="inline-flex min-h-[44px] min-w-[44px] items-center justify-end px-1 -my-2 text-xs font-medium text-cta-primary hover:underline">
          {t('sweep.seeAll')}
        </Link>
      </div>
      <div
        className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:thin] snap-x snap-mandatory"
        role="list"
      >
        {visibleItems.map((it) => {
          // Only render a real <img> for sanitized canonical URLs (TASK-4289).
          // Blocked/empty covers get a CSS design wash — never a broken img src.
          const cover = sanitizeGuestImageUrl(it.coverPhotoUrl);
          const designWash = getPropertyDesignImage(it.listingId);
          const isConfirmedAvailable =
            availabilityConfirmed &&
            (availableListingIds === null || availableListingIds.has(it.listingId));
          const cardCtaLabel = isConfirmedAvailable
            ? `${t('bookingWidget.available')} · ${t('bookingWidget.book')} →`
            : `${t('sweep.viewDetails')} →`;
          return (
          <div
            key={`${it.listingId}-${it.viewedAtUtc}`}
            role="listitem"
            className="relative w-[152px] shrink-0 snap-start"
          >
            <Link
              to={appendQuerySuffix(it.path, querySuffix)}
              className="flex h-full flex-col overflow-hidden rounded-xl border border-border-subtle bg-bg-muted transition hover:border-cta-primary"
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-bg-muted">
                {cover ? (
                  <OptimizedImage
                    src={cover}
                    alt={it.name ?? t('sweep.listing', { listingId: it.listingId })}
                    className="h-full w-full object-cover"
                    wrapperClassName="h-full"
                    sizes="160px"
                  />
                ) : (
                  <div
                    className="h-full w-full"
                    style={{
                      backgroundImage: `url("${designWash}")`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }}
                    aria-hidden
                  />
                )}
              </div>
              <div className="line-clamp-2 p-2 pb-0 text-xs font-medium text-text-primary">
                {it.name ?? `Listing ${it.listingId}`}
              </div>
              <div className="mt-auto px-2 pb-2 pt-1">
                <span className="block text-[10px] text-text-muted leading-tight">{cardCtaLabel}</span>
              </div>
            </Link>
            <button
              type="button"
              onClick={() => removeRecentlyViewed(it.listingId)}
              className="absolute right-0 top-0 sm:right-1.5 sm:top-1.5 z-10 flex h-11 w-11 sm:h-6 sm:w-6 items-center justify-center rounded-full"
              aria-label={t('sweep.removeFromRecentlyViewed', { value1: it.name ?? "this listing" })}
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black/45 text-white text-xs leading-none hover:bg-black/60">
                ×
              </span>
            </button>
          </div>
          );
        })}
      </div>
    </section>
  );
}
