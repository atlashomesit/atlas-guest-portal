import { useTenantProcessingFee } from "../hooks/useTenantProcessingFee";
import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { FaHeart } from "react-icons/fa";
import SEO from "../components/SEO";
import { fetchPublicListings, type PublicListing } from "../api/listingClient";
import { getFavoriteIds, getRecentlyViewed, toggleFavorite } from "../utils/guestHistory";
import { appendQuerySuffix, buildHomeUnitPath, getPropertySlug } from "../utils/navigation";
import { buildApiUrl, getApiHeaders } from "../api/client";
import { fetchAllMarketplacePages } from "../api/marketplacePaging"; // TASK-1040071
import { getTenantBrandName } from "../tenant/displayBrand";
import { getTenantContext } from "../tenant/tenantContext";
import { isMarketplaceMode } from "../tenant/tenantResolver";
import { LoadingState } from "../components/LoadingState";
import { useCurrency } from "../contexts/CurrencyContext";
import { useDailyPricingSummary } from "../hooks/useDailyPricingSummary";
import { estimateStayNights, formatEstTotalInclGst } from "../utils/guestPriceEstimate";
import SavedHomeCover from "../components/SavedHomeCover";
import SavedHomesReminder from "../components/SavedHomesReminder";
import { PriceDropAlertControl } from "../components/PriceDropAlertModal";
import { useGuestAuth } from "../contexts/GuestAuthContext";
import { getCachedGuestAuthState } from "../storage/guestAuthStorage";
import {
  CompareStaysDrawer,
  MAX_COMPARE_STAYS,
  type CompareStayItem,
} from "../components/marketplace/CompareStaysDrawer";
import {
  CollaborativeTripWishlistBoard,
  type WishlistListingMeta,
} from "../components/marketplace/CollaborativeTripWishlistBoard";
import SharedWishlistBoard from "../components/favorites/SharedWishlistBoard"; // GUEST-091
import { createTripWishlist, toggleListingInTripWishlist } from "../utils/tripWishlists";
import { resolveAmenityLabel } from "@/utils/amenityCodes";
import { useTranslation } from "@/hooks/useTranslation";
import { translate } from "@/i18n/i18n";

type FavoriteListing = PublicListing & { tenantSlug?: string } & MarketplaceCompareFacts;

interface MarketplaceFavoriteItem {
  id: number;
  tenantSlug?: string;
  title?: string;
  displayName?: string | null;
  city?: string;
  pricePerNight?: number;
  maxGuests?: number;
  coverImageUrl?: string | null;
  // MKT-112: the facts the compare drawer shows for each saved home.
  rating?: number | null;
  reviewCount?: number | null;
  amenityCodes?: string[];
  hasBreakfastIncluded?: boolean;
  hasFreeCancellation?: boolean;
  freeCancellationWindowHours?: number | null;
  cancellationPolicyTier?: string | null;
}

type MarketplaceCompareFacts = Partial<
  Pick<
    MarketplaceFavoriteItem,
    | "rating"
    | "reviewCount"
    | "amenityCodes"
    | "hasBreakfastIncluded"
    | "hasFreeCancellation"
    | "freeCancellationWindowHours"
    | "cancellationPolicyTier"
  >
>;

function marketplaceCompareFacts(item: MarketplaceFavoriteItem): MarketplaceCompareFacts {
  return {
    rating: item.rating,
    reviewCount: item.reviewCount,
    amenityCodes: Array.isArray(item.amenityCodes) ? item.amenityCodes : undefined,
    hasBreakfastIncluded: item.hasBreakfastIncluded,
    hasFreeCancellation: item.hasFreeCancellation,
    freeCancellationWindowHours: item.freeCancellationWindowHours,
    cancellationPolicyTier: item.cancellationPolicyTier,
  };
}

function compareCancellationLabel(f: FavoriteListing): string | undefined {
  if (f.hasFreeCancellation) {
    const hours = f.freeCancellationWindowHours;
    return typeof hours === "number" && hours > 0 ? `Free cancellation up to ${hours} hours before` : "Free cancellation";
  }
  return f.cancellationPolicyTier || undefined;
}

export default function FavoritesPage() {
  const { t } = useTranslation();
  const brandName = getTenantBrandName();
  const { format: formatDisplayCurrency, formatINR, isConverted } = useCurrency();
  const processingFeePercent = useTenantProcessingFee();
  const { getListingPricing: getDailyListingPricing } = useDailyPricingSummary();
  const estimateNights = estimateStayNights(null, null);
  const [all, setAll] = useState<FavoriteListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [favEpoch, setFavEpoch] = useState(0);
  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  const toggleCompareStay = (id: number) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_COMPARE_STAYS) return prev;
      return [...prev, id];
    });
  };
  // TASK-1299: Wishlist share — copy link to clipboard
  const [shareState, setShareState] = useState<"idle" | "copied">("idle");
  const [searchParams] = useSearchParams();
  const { shareToken } = useParams<{ shareToken?: string }>();
  const boardToken = searchParams.get("board");
  // TASK-4010: Server-side sync status indicator
  const [syncStatus, setSyncStatus] = useState<"idle" | "synced" | "local">("idle");
  const sharedWishlistIds = useMemo(() => {
    const token = searchParams.get("wishlist");
    if (!token) return null;
    try { return atob(token).split(",").map(Number).filter(Boolean); } catch { return null; }
  }, [searchParams]);

  const { auth, isLoading: authLoading } = useGuestAuth();
  const knownEmail = auth.isAuthenticated ? (auth.email?.trim() ?? "") : "";
  const reminderTenant = getApiHeaders()["X-Tenant-Slug"];
  // Reset typed addresses, progress and success immediately at an account/tenant boundary.
  const reminderScope = JSON.stringify([reminderTenant, auth.isAuthenticated, auth.guestId, knownEmail.toLowerCase()]);

  // TASK-4010 / MKT-124: Probe authenticated GET /api/saved-listings/account (never POST-only GET /api/saved-listings).
  const checkApiAvailability = React.useCallback(
    async (isCancelled?: () => boolean) => {
      if (!auth.isAuthenticated) {
        if (!isCancelled?.()) setSyncStatus("local");
        return;
      }
      const token = auth.token?.trim() || getCachedGuestAuthState()?.token?.trim();
      if (!token) {
        if (!isCancelled?.()) setSyncStatus("local");
        return;
      }
      try {
        const res = await fetch(buildApiUrl("/api/saved-listings/account"), {
          method: "GET",
          headers: { ...getApiHeaders(), Authorization: `Bearer ${token}` },
        });
        if (isCancelled?.()) return;
        if (res.ok) {
          setSyncStatus("synced");
          if (typeof res.json === "function") {
            const data = (await res.json().catch(() => null)) as { favoriteListingIds?: unknown } | null;
            if (!isCancelled?.() && Array.isArray(data?.favoriteListingIds)) {
              const serverIds = data.favoriteListingIds.filter(
                (n): n is number => typeof n === "number" && Number.isFinite(n) && n > 0,
              );
              if (serverIds.length > 0) {
                const localIds = getFavoriteIds();
                const merged = Array.from(new Set([...serverIds, ...localIds])).slice(0, 200);
                if (merged.length !== localIds.length || serverIds.some((id) => !localIds.includes(id))) {
                  try {
                    localStorage.setItem("atlas_favorites_v1", JSON.stringify(merged));
                    window.dispatchEvent(new CustomEvent("atlas-favorites-changed"));
                  } catch {
                    /* ignore storage errors */
                  }
                  setFavEpoch((e) => e + 1);
                }
              }
            }
          }
        } else {
          setSyncStatus("local");
        }
      } catch {
        // Network error or endpoint unavailable — fall back to localStorage
        if (!isCancelled?.()) setSyncStatus("local");
      }
    },
    [auth.isAuthenticated, auth.token, auth.guestId],
  );

  useEffect(() => {
    let cancelled = false;
    void checkApiAvailability(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [checkApiAvailability]);

  useEffect(() => {
    const onFavoritesChanged = () => setFavEpoch((e) => e + 1);
    window.addEventListener("atlas-favorites-changed", onFavoritesChanged);
    return () => {
      window.removeEventListener("atlas-favorites-changed", onFavoritesChanged);
    };
  }, []);

  const isBrandAtlastaysParam = searchParams.get("brand")?.trim().toLowerCase() === "atlastays";
  const isMarketplaceContext =
    Boolean(getTenantContext()?.isMarketplaceRoot) || isMarketplaceMode() || isBrandAtlastaysParam;

  const loadListings = React.useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const targetIds = sharedWishlistIds ?? getFavoriteIds();

    const mergeWithMarketplaceIfNeeded = async (baseList: FavoriteListing[]): Promise<FavoriteListing[]> => {
      const hasMissingSavedIds = targetIds.some((id) => !baseList.some((l) => l.id === id));
      if (!isMarketplaceContext && !hasMissingSavedIds) {
        return baseList;
      }
      try {
        // TASK-1040071: page through every marketplace listing (server max 100 per page) so a saved home
        // ranked 101+ is still merged in and keeps its tenantSlug.
        const mktItems = await fetchAllMarketplacePages<MarketplaceFavoriteItem>({
          buildUrl: (page, pageSize) => buildApiUrl(`/marketplace/listings?page=${page}&pageSize=${pageSize}`),
          init: { headers: { Accept: "application/json" } },
          readPage: (json) => {
            const data = json as { items?: MarketplaceFavoriteItem[]; total?: number } | null;
            return {
              rows: Array.isArray(data?.items) ? data.items.filter((i) => typeof i?.id === "number") : [],
              total: typeof data?.total === "number" ? data.total : undefined,
            };
          },
          rowKey: (item) => item.id,
        });
        if (mktItems.length === 0) return baseList;
        const mktById = new Map<number, MarketplaceFavoriteItem>();
        for (const item of mktItems) {
          if (typeof item?.id === "number") mktById.set(item.id, item);
        }
        const merged: FavoriteListing[] = baseList.map((row) => {
          const mkt = mktById.get(row.id);
          const slug = typeof mkt?.tenantSlug === "string" && mkt.tenantSlug.trim() ? mkt.tenantSlug.trim() : row.tenantSlug;
          const facts = mkt ? marketplaceCompareFacts(mkt) : {};
          return slug ? { ...row, ...facts, tenantSlug: slug } : { ...row, ...facts };
        });
        const existingIds = new Set(merged.map((r) => r.id));
        for (const item of mktItems) {
          if (typeof item?.id !== "number" || existingIds.has(item.id)) continue;
          merged.push({
            id: item.id,
            name: item.displayName || item.title,
            propertyName: item.title,
            propertyAddress: item.city,
            baseNightlyRate: typeof item.pricePerNight === "number" ? item.pricePerNight : undefined,
            maxGuests: typeof item.maxGuests === "number" ? item.maxGuests : 0,
            coverPhotoUrl: item.coverImageUrl ?? undefined,
            tenantSlug: typeof item.tenantSlug === "string" && item.tenantSlug.trim() ? item.tenantSlug.trim() : undefined,
            ...marketplaceCompareFacts(item),
          });
          existingIds.add(item.id);
        }
        return merged;
      } catch {
        return baseList;
      }
    };

    (isMarketplaceContext
      ? fetchPublicListings().catch(() => [] as PublicListing[])
      : fetchPublicListings()
    )
      .then((list) => mergeWithMarketplaceIfNeeded(list))
      .then((mergedList) => {
        if (!cancelled) {
          setAll(mergedList);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setAll([]);
          console.error("Favorites listings load failed:", err);
          setError(translate('r5.favorites.loadError'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isMarketplaceContext, sharedWishlistIds]);

  useEffect(() => loadListings(), [loadListings]);

  const favIds = useMemo(() => {
    void favEpoch;
    return new Set(getFavoriteIds());
  }, [favEpoch]);
  const recent = useMemo(() => getRecentlyViewed(), []);

  const favorites = useMemo(() => {
    if (sharedWishlistIds) return all.filter((l) => sharedWishlistIds.includes(l.id));
    return all.filter((l) => favIds.has(l.id));
  }, [all, favIds, sharedWishlistIds]);

  const listingPath = (l: FavoriteListing) => {
    const basePath = buildHomeUnitPath(getPropertySlug({ name: l.name, property_name: l.propertyName }), l.id);
    const params = new URLSearchParams();
    if (l.tenantSlug) params.set("tenant", l.tenantSlug);
    if (isBrandAtlastaysParam) params.set("brand", "atlastays");
    return appendQuerySuffix(basePath, params.toString());
  };

  // GUEST-091: Create a collaborative shared wishlist board (/favorites?board=<token>) via API with local tripWishlists fallback
  const handleShareWishlist = async () => {
    const ids = sharedWishlistIds ?? getFavoriteIds();
    if (!ids.length) return;
    let resolvedBoardToken: string | null = null;
    try {
      const res = await fetch(buildApiUrl("/api/public/wishlists"), {
        method: "POST",
        headers: { ...getApiHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ title: `${brandName} shortlist`, listingIds: ids }),
      });
      if (res.ok) {
        const data = (await res.json().catch(() => null)) as { boardToken?: string; token?: string; shareToken?: string } | null;
        resolvedBoardToken = data?.boardToken || data?.token || data?.shareToken || null;
      }
    } catch {
      // Fall back to local tripWishlists board
    }
    if (!resolvedBoardToken) {
      const created = createTripWishlist(`${brandName} shortlist`);
      for (const id of ids) {
        const match = all.find((l) => l.id === id);
        toggleListingInTripWishlist(created.id, {
          listingId: id,
          tenantSlug: match?.tenantSlug,
          title: match?.name,
        });
      }
      resolvedBoardToken = created.shareToken;
    }
    const shareParams = new URLSearchParams({ board: resolvedBoardToken });
    const tenantSlug = getTenantContext()?.slug ?? getApiHeaders()["X-Tenant-Slug"];
    if (tenantSlug) shareParams.set("tenant", tenantSlug);
    if (isBrandAtlastaysParam) shareParams.set("brand", "atlastays");
    const shareUrl = `${window.location.origin}/favorites?${shareParams}`;
    const waText = `Vote on our ${brandName} shortlist! ${shareUrl}`;
    const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(waText)}`;
    if (navigator.share) {
      navigator.share({ title: t('r5.favorites.shareTitle', { brand: brandName }), url: shareUrl }).catch(() => {});
    } else {
      Promise.resolve().then(() => navigator.clipboard.writeText(shareUrl)).then(() => {
        setShareState("copied");
        setTimeout(() => setShareState("idle"), 2500);
      }).catch(() => {
        window.open(whatsappUrl, "_blank", "noopener");
      });
    }
  };

  // Proposal P31: on phones your own saved homes come straight after the heading; a shared link opens as before.
  const homesFirst = !shareToken && !searchParams.get("data") && !boardToken;
  const headerOrder = homesFirst ? "max-sm:order-[-2]" : "";
  const homesOrder = homesFirst ? "max-sm:order-[-1]" : "";

  return (
    <div className={`max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-10 space-y-4 sm:space-y-6 ${homesFirst ? "max-sm:flex max-sm:flex-col max-sm:gap-4 max-sm:space-y-0" : ""}`}>
      <SEO title={t('r5.favorites.seoTitle', { brand: brandName })} description={t('r5.favorites.seoDescription', { brand: brandName })} />
      {/* TASK-1299: Shared wishlist banner */}
      {sharedWishlistIds && (
        <div className={`rounded-xl border border-brand-primary/30 bg-brand-primary/5 px-4 py-3 text-sm text-text-primary ${headerOrder}`}>
          👥{" "}
          {sharedWishlistIds.length === 1
            ? t("favorites.sharedBannerSingle", { count: sharedWishlistIds.length })
            : t("favorites.sharedBannerPlural", { count: sharedWishlistIds.length })}
          <Link to="/favorites" className="ml-2 inline-flex min-h-[44px] items-center text-brand-primary underline underline-offset-2">{t("favorites.viewOwnWishlist")}</Link>
        </div>
      )}
      <div className={`flex items-center justify-between gap-2 flex-wrap ${headerOrder}`}>
        <h1 className="text-2xl font-bold text-text-primary">{t("favorites.savedHomesHeading")}</h1>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {/* TASK-4010 / MKT-124: Sync status indicator */}
          {syncStatus === "synced" && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-xs text-emerald-700 font-semibold"
              data-testid="favorites-sync-status"
            >
              ✓ {t("favorites.syncedToAccount")}
            </span>
          )}
          {syncStatus === "local" && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-bg-muted border border-border-subtle px-2.5 py-1 text-xs text-text-muted font-medium"
              data-testid="favorites-sync-status"
            >
              {t("favorites.localOnly")}
            </span>
          )}
          {/* TASK-1299: Share wishlist via WhatsApp / native share / clipboard */}
          {favorites.length > 0 && (
            <button
              type="button"
              onClick={handleShareWishlist}
              className="min-h-11 text-sm font-medium text-brand-primary border border-brand-primary rounded-lg px-3 py-1.5 hover:bg-brand-primary/5 transition-colors"
            >
              {shareState === "copied"
                ? `✓ ${t("favorites.linkCopied")}`
                : sharedWishlistIds
                  ? t("favorites.shareThisWishlist")
                  : t("favorites.shareWishlist")}
            </button>
          )}
          <Link
            to="/communication-preferences"
            className="inline-flex min-h-[44px] items-center text-sm text-text-muted underline underline-offset-2 hover:text-text-primary"
            data-testid="favorites-manage-preferences-hint"
          >
            {t("favorites.managePreferences")}
          </Link>
          <Link to={(() => { const p = new URLSearchParams(); for (const [k, v] of new URLSearchParams(window.location.search).entries()) { if (k === "brand" || k.startsWith("utm_")) p.set(k, v); } const q = p.toString(); return q ? `/?${q}` : "/"; })()} className="inline-flex min-h-[44px] items-center text-sm text-brand-primary underline underline-offset-2">
            {t("favorites.backToHome")}
          </Link>
        </div>
      </div>

      {/* GUEST-091: Collaborative shared wishlist board (/favorites?board=<token>) with voting & <=200 char notes */}
      {boardToken && (
        <SharedWishlistBoard
          boardToken={boardToken}
          defaultVisitorName={auth.isAuthenticated ? auth.email?.split("@")[0] : undefined}
          listingsById={
            new Map(
              all.map((l) => [
                l.id,
                {
                  id: l.id,
                  name: l.name ?? "",
                  href: listingPath(l),
                  priceLabel: l.baseNightlyRate ? `${formatDisplayCurrency(l.baseNightlyRate)} / night` : undefined,
                },
              ])
            )
          }
        />
      )}

      {/* MKT-069: Named collaborative trip wishlists with voting, shared notes, and shared dates */}
      <CollaborativeTripWishlistBoard
        shareToken={shareToken}
        encodedData={searchParams.get("data")}
        listingsById={
          new Map<number, WishlistListingMeta>(
            all.map((l) => {
              const slug = getPropertySlug({ property_name: l.name });
              const basePath = buildHomeUnitPath(slug, l.id);
              const href = l.tenantSlug ? appendQuerySuffix(basePath, `tenant=${encodeURIComponent(l.tenantSlug)}`) : basePath;
              return [
                l.id,
                {
                  id: l.id,
                  title: l.name ?? "",
                  city: undefined,
                  tenantSlug: l.tenantSlug,
                  pricePerNight: l.baseNightlyRate ?? undefined,
                  href,
                },
              ];
            }),
          )
        }
        formatMoney={formatDisplayCurrency}
        processingFeePercent={processingFeePercent ?? undefined}
      />

      {loading ? (
        <div className={homesOrder}>
          <LoadingState kind="skeleton-grid" count={6} message={t("favorites.loadingSavedHomes")} />
        </div>
      ) : error ? (
        <div className={`rounded-2xl border border-border-subtle bg-bg-surface p-6 space-y-3 ${homesOrder}`}>
          <p className="text-text-secondary">{error}</p>
          <button
            type="button"
            onClick={() => loadListings()}
            className="inline-flex min-h-[48px] items-center justify-center rounded-lg bg-brand-primary text-white text-base font-medium px-5 py-3 hover:opacity-95 transition-opacity"
          >
            {t("confirmation.retry")}
          </button>
        </div>
      ) : favorites.length === 0 ? (
        <div className={`rounded-2xl border border-border-subtle bg-bg-surface p-6 sm:p-10 text-center space-y-4 shadow-level1 ${homesOrder}`}>
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-brand-primary/10 text-brand-primary" aria-hidden="true">
            <FaHeart className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-text-primary">{t("favorites.shortlistEmptyTitle")}</h2>
            <p className="text-sm text-text-secondary">{t("favorites.shortlistEmptyBody")}</p>
          </div>
          <Link
            to={(() => { const p = new URLSearchParams(); for (const [k, v] of new URLSearchParams(window.location.search).entries()) { if (k === "brand" || k.startsWith("utm_")) p.set(k, v); } const q = p.toString(); const isMkt = p.get("brand") === "atlastays" || window.location.hostname.toLowerCase().includes("atlastays"); return isMkt ? (q ? `/?${q}` : "/") : (q ? `/search?${q}` : "/search"); })()}
            className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-brand-primary text-white text-sm font-semibold px-6 py-3 hover:opacity-95 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/50 focus-visible:ring-offset-2"
          >
            {t("favorites.browseBrand", { brand: brandName })}
          </Link>
          {recent.length > 0 && (
            <p className="text-xs text-text-muted">
              {t("favorites.recentlyViewedTip")}
            </p>
          )}
        </div>
      ) : (
        <>
        {!authLoading && !sharedWishlistIds && (
          <SavedHomesReminder
            key={reminderScope}
            initialEmail={knownEmail}
            tenantSlug={reminderTenant}
            listingIds={favorites.map((listing) => listing.id)}
          />
        )}
        <div data-testid="favorites-grid" className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 ${homesOrder}`}>
          {favorites.map((l) => {
            const path = listingPath(l);
            const dailyBreakdown = getDailyListingPricing(l.id);
            const displayedPrice =
              (dailyBreakdown?.actualPrice ?? 0) > 0
                ? dailyBreakdown!.actualPrice
                : (l.baseNightlyRate ?? 0);
            // TASK-7543: GST slab is selected off the CHARGED (discounted) rate, matching the
            // server — see accommodationGstSlabPercentForChargedRate's doc comment.
            // `displayedPrice` is already that charged value, so the default (no override)
            // banding basis below is correct.
            return (
              <div
                key={l.id}
                className="flex flex-col rounded-2xl border border-border-subtle bg-bg-surface overflow-hidden shadow-level1 hover:shadow-level2 transition-shadow"
              >
                <div className="relative">
                  <Link to={path} className="block" aria-label={t('sweep.view', { value1: l.name || 'saved home' })}>
                    <SavedHomeCover src={l.coverPhotoUrl} alt={l.name ?? t('nav.home')} />
                  </Link>
                  {/* MKT-062: Compare toggle on favorites cards when >= 2 favorites */}
                  {favorites.length >= 2 && (() => {
                    const isCompared = compareIds.includes(l.id);
                    const atCap = !isCompared && compareIds.length >= MAX_COMPARE_STAYS;
                    return (
                      <button
                        type="button"
                        data-testid={`favorites-compare-toggle-${l.id}`}
                        aria-pressed={isCompared}
                        disabled={atCap}
                        onClick={() => toggleCompareStay(l.id)}
                        className={`absolute top-2 left-2 z-10 inline-flex min-h-[44px] items-center rounded-full px-3.5 py-1.5 text-xs font-semibold shadow-level1 border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 ${
                          isCompared
                            ? "bg-brand-primary text-white border-brand-primary"
                            : "bg-bg-surface/95 text-text-primary border-border-subtle hover:bg-bg-surface"
                        } disabled:cursor-not-allowed disabled:opacity-50`}
                      >
                        {isCompared ? "Comparing ✓" : "Compare"}
                      </button>
                    );
                  })()}
                  {/* TASK-4297: in a SHARED wishlist view the listing isn't the viewer's own save —
                      the remove heart would silently mutate the viewer's own favorites and never
                      update this (shared-IDs-driven) card. Only show it on the viewer's own list. */}
                  {!sharedWishlistIds && (
                    <button
                      type="button"
                      data-testid={`favorites-remove-${l.id}`}
                      className="absolute top-2 right-2 z-10 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-bg-surface/95 p-2 shadow-level1 border border-border-subtle hover:opacity-95 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40"
                      aria-label={t('r5.favorites.removeAria')}
                      onClick={() => {
                        toggleFavorite(l.id);
                        setCompareIds((prev) => {
                          const next = prev.filter((id) => id !== l.id);
                          if (next.length < 2) setCompareOpen(false);
                          return next;
                        });
                        setFavEpoch((e) => e + 1);
                      }}
                    >
                      <FaHeart className="h-5 w-5 text-red-500" aria-hidden />
                    </button>
                  )}
                </div>
                <Link to={path} className="block flex-1 p-4 pb-2">
                  <p className="font-semibold text-text-primary">{l.name ?? l.propertyName ?? `Listing ${l.id}`}</p>
                  <p className="text-sm text-text-secondary">{l.propertyAddress ?? ""}</p>
                  {displayedPrice > 0 ? (
                    <div className="mt-1 space-y-0.5">
                      <p className="text-sm text-text-primary">
                        <span className="font-semibold">{formatDisplayCurrency(displayedPrice)}</span>
                        <span className="text-text-secondary"> / night</span>
                      </p>
                      {isConverted && (
                        <p className="text-xs text-text-muted">{t("favorites.amountOnPayment", { amount: formatINR(displayedPrice) })}</p>
                      )}
                      <p className="text-xs text-text-muted">
                        {formatEstTotalInclGst(
                          displayedPrice,
                          estimateNights,
                          formatDisplayCurrency,
                          processingFeePercent,
                          l.isGstRegistered,
                        )}
                      </p>
                    </div>
                  ) : null}
                </Link>
                <div className="mt-auto px-4 pb-4 space-y-2">
                  {/* TASK-2578: re-engagement nudge for saved-but-not-booked listings */}
                  <p className="text-xs text-text-secondary">
                    {t("favorites.stillAvailableNudge")}
                  </p>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Link
                      to={path}
                      className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-primary text-white text-sm font-semibold px-4 py-2.5 hover:opacity-95 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/50"
                    >
                      {t("bookingWidget.book")}
                    </Link>
                    <PriceDropAlertControl
                      listingId={l.id}
                      listingName={l.name ?? l.propertyName ?? `Listing ${l.id}`}
                      nightlyRateInr={displayedPrice}
                      maxGuests={l.effectiveMaxGuests ?? (l.maxGuests > 0 ? l.maxGuests : undefined)}
                      initialEmail={knownEmail}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {favorites.length >= 2 && (
          <CompareStaysDrawer
            items={compareIds
              .map((id) => favorites.find((f) => f.id === id))
              .filter((f): f is FavoriteListing => Boolean(f))
              .map((f): CompareStayItem => {
                const daily = getDailyListingPricing(f.id);
                const price = (daily?.actualPrice ?? 0) > 0 ? daily!.actualPrice : (f.baseNightlyRate ?? 0);
                return {
                  id: f.id,
                  title: f.name || t('r5.favorites.savedHome'),
                  location: f.propertyName || undefined,
                  imageUrl: f.coverPhotoUrl || "",
                  allInTotalLabel:
                    price > 0
                      ? formatEstTotalInclGst(price, estimateNights, formatDisplayCurrency, processingFeePercent, f.isGstRegistered)
                      : "Pick dates for price",
                  nightlyRateLabel: price > 0 ? `${formatDisplayCurrency(price)} / night` : undefined,
                  maxGuests: f.maxGuests,
                  rating: f.rating ?? null,
                  reviewCount: f.reviewCount ?? null,
                  breakfastIncluded: f.hasBreakfastIncluded,
                  amenities: (f.amenityCodes ?? [])
                    .map((code) => resolveAmenityLabel(code))
                    .filter((label): label is string => Boolean(label))
                    .slice(0, 8),
                  cancellationLabel: compareCancellationLabel(f),
                  href: listingPath(f),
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
        )}
        </>
      )}
    </div>
  );
}
