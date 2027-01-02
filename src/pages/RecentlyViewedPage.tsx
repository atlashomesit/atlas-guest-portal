import { useTenantProcessingFee } from "../hooks/useTenantProcessingFee";
import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { Link } from "react-router-dom";
import { FaHeart, FaRegHeart } from "react-icons/fa";
import SEO from "../components/SEO";
import { LoadingState } from "../components/LoadingState";
import { fetchPublicListings } from "../api/listingClient";
import { clearRecentlyViewed, getRecentlyViewed, isFavorite, toggleFavorite } from "../utils/guestHistory";
import { getTenantBrandName } from "../tenant/displayBrand";
import { useCurrency } from "../contexts/CurrencyContext";
import { estimateStayNights, formatEstTotalInclGst } from "../utils/guestPriceEstimate";
import SavedHomeCover from "../components/SavedHomeCover";
import { useTranslation } from '@/hooks/useTranslation';

type LiveListingPrice = {
  rate: number;
  isGstRegistered: boolean;
};

export default function RecentlyViewedPage() {
  const { t } = useTranslation();
  const brandName = getTenantBrandName();
  const { format: formatDisplayCurrency } = useCurrency();
  const processingFeePercent = useTenantProcessingFee();
  const estimateNights = estimateStayNights(null, null);
  const [items, setItems] = useState(() => getRecentlyViewed());
  const [favEpoch, setFavEpoch] = useState(0);
  const [liveByListingId, setLiveByListingId] = useState<Record<number, LiveListingPrice>>({});
  const [livePricesLoading, setLivePricesLoading] = useState(() => getRecentlyViewed().length > 0);

  useEffect(() => {
    if (items.length === 0) {
      setLiveByListingId({});
      setLivePricesLoading(false);
      return;
    }
    const ac = new AbortController();
    setLivePricesLoading(true);
    fetchPublicListings(ac.signal)
      .then((list) => {
        const next: Record<number, LiveListingPrice> = {};
        for (const row of list) {
          const rate = row.baseNightlyRate;
          if (rate != null && Number.isFinite(rate) && rate > 0) {
            next[row.id] = {
              rate,
              isGstRegistered: Boolean(row.isGstRegistered),
            };
          }
        }
        setLiveByListingId(next);
      })
      .catch(() => {
        /* keep cards; fall back to stored viewed prices */
      })
      .finally(() => {
        if (!ac.signal.aborted) setLivePricesLoading(false);
      });
    return () => ac.abort();
  }, [items]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10 pb-28 sm:pb-16 space-y-6">
      <SEO title={t('sweep.recentlyViewed', { brandName })} description={`Homes you viewed recently on ${brandName}.`} />
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-2xl font-bold text-text-primary">{t('sweep.recentlyViewed2')}</h1>
          {items.length > 0 ? (
            <button
              type="button"
              data-testid="recently-viewed-clear-history"
              className="inline-flex min-h-[44px] items-center px-1 text-sm text-text-muted hover:text-text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 rounded"
              onClick={() => {
                clearRecentlyViewed();
                setItems([]);
                setLiveByListingId({});
                setLivePricesLoading(false);
              }}
            >
              {t('sweep.clearHistory')}
            </button>
          ) : null}
        </div>
        <Link
          to="/"
          data-testid="recently-viewed-back-home"
          className="inline-flex min-h-[44px] items-center justify-center rounded-lg px-2 -mr-2 text-sm font-medium text-brand-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40"
        >
          {t('favorites.backToHome')}
        </Link>
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-8 sm:p-10 text-center space-y-4 shadow-level1">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-brand-primary/10 text-brand-primary" aria-hidden="true">
            <FaRegHeart className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-text-primary">{t('sweep.noRecentHomesYet')}</h2>
            <p className="text-sm text-text-secondary">{t('sweep.homesYouExploreWillAppearHere')}</p>
          </div>
          <Link
            to="/search"
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-primary text-white text-sm font-semibold px-6 py-3 hover:opacity-95 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/50 focus-visible:ring-offset-2"
          >{t('sweep.browse', { brandName })}</Link>
        </div>
      ) : (
        <>
          {livePricesLoading && (
            <LoadingState kind="spinner" message="Updating live prices…" />
          )}
          <div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
            aria-busy={livePricesLoading}
          >
            {items.map((it) => {
              const stored = it.pricePerNight;
              const live = liveByListingId[it.listingId];
              const current = live?.rate;
              const headlinePrice = current ?? stored;
              const hasCompare =
                stored != null &&
                stored > 0 &&
                current != null &&
                current > 0 &&
                Number.isFinite(stored) &&
                Number.isFinite(current);
              const delta = hasCompare ? current - stored : null;
              const roundedDelta = delta != null ? Math.round(delta) : null;
              const showWasPrice =
                !livePricesLoading &&
                current != null &&
                stored != null &&
                stored > 0 &&
                roundedDelta != null &&
                roundedDelta !== 0;
              const viewedDate = (() => {
                const parsed = new Date(it.viewedAtUtc);
                if (Number.isNaN(parsed.getTime())) return null;
                return parsed.toLocaleDateString("en-IN", {
                  timeZone: "Asia/Kolkata",
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                });
              })();

              const saved = isFavorite(it.listingId);
              return (
                <div
                  key={`${it.listingId}-${it.viewedAtUtc}-${favEpoch}`}
                  className="flex flex-col rounded-2xl border border-border-subtle bg-bg-surface overflow-hidden shadow-level1 hover:shadow-level2 transition-shadow"
                >
                  <div className="relative">
                    <Link to={it.path} className="block">
                      <SavedHomeCover src={it.coverPhotoUrl} alt={it.name ?? t('nav.home')} />
                    </Link>
                    <button
                      type="button"
                      data-testid={`recently-viewed-save-${it.listingId}`}
                      className="absolute top-2 right-2 z-10 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-bg-surface/95 p-2 shadow-level1 border border-border-subtle hover:opacity-95 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40"
                      aria-label={saved ? t('marketplace.removeFromSaved') : t('sweep.saveToFavorites')}
                      onClick={() => {
                        toggleFavorite(it.listingId);
                        setFavEpoch((e) => e + 1);
                        toast(saved ? t('sweep.removedFromSaved') : t('sweep.saved'), { position: "bottom-center" });
                      }}
                    >
                      {saved ? (
                        <FaHeart className="h-5 w-5 text-red-500" aria-hidden />
                      ) : (
                        <FaRegHeart className="h-5 w-5 text-text-muted" aria-hidden />
                      )}
                    </button>
                  </div>
                  <Link to={it.path} className="block flex-1 min-w-0">
                    <div className="p-4 pb-2 min-w-0">
                      <p className="font-semibold text-text-primary break-words">{it.name ?? `Listing ${it.listingId}`}</p>
                      <p className="text-sm text-text-secondary break-words">{it.location ?? ""}</p>
                      {livePricesLoading && current == null && stored != null && stored > 0 ? (
                        <div className="mt-1.5 space-y-1.5" aria-hidden>
                          <div className="h-5 w-28 rounded bg-bg-muted animate-pulse motion-reduce:animate-none" />
                          <div className="h-4 w-40 rounded bg-bg-muted animate-pulse motion-reduce:animate-none" />
                        </div>
                      ) : headlinePrice != null && headlinePrice > 0 ? (
                        <div className="mt-1 space-y-0.5">
                          <p className="text-sm text-text-primary">
                            <span className="font-semibold">{formatDisplayCurrency(headlinePrice)}</span>
                            <span className="text-text-secondary">
                              {current == null && !livePricesLoading ? " / night (viewed price)" : " / night"}
                            </span>
                          </p>
                          <p className="text-xs text-text-muted">
                            {formatEstTotalInclGst(
                              headlinePrice,
                              estimateNights,
                              formatDisplayCurrency,
                              processingFeePercent,
                              live?.isGstRegistered ?? false,
                              hasCompare && stored != null && stored > headlinePrice ? stored : headlinePrice,
                            )}
                          </p>
                          {showWasPrice ? (
                            <p
                              className="text-xs text-text-muted mt-0.5"
                              data-testid={`recently-viewed-price-was-${it.listingId}`}
                            >
                              {t('sweep.wasPrice', { amount: formatDisplayCurrency(stored!) })}
                              {roundedDelta != null && roundedDelta < 0
                                ? ` · ↓ ${t('sweep.amountLower', { amount: formatDisplayCurrency(Math.abs(roundedDelta)) })}`
                                : roundedDelta != null && roundedDelta > 0
                                  ? ` · ↑ ${t('sweep.amountHigher', { amount: formatDisplayCurrency(roundedDelta) })}`
                                  : ""}
                            </p>
                          ) : (
                            <div className="mt-0.5 h-4" aria-hidden />
                          )}
                        </div>
                      ) : null}
                      {viewedDate && (
                        <p className="text-xs text-text-muted mt-1">{t('sweep.viewed', { viewedDate })}</p>
                      )}
                    </div>
                  </Link>
                  <div className="mt-auto px-4 pb-4">
                    <Link
                      to={it.path}
                      className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-brand-primary text-white text-sm font-semibold px-4 py-2.5 hover:opacity-95 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/50"
                    >
                      {roundedDelta != null && roundedDelta < 0 ? 'Book at new lower price' : 'Book now'}
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
