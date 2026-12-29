import React from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import Heading from "../../commonComponents/heading/Heading";
import { type Listing } from "../../../data/listings";
import { getPropertyDesignImage } from "../../../config/branding";
import { sanitizeItems, getItemKey } from "../../../utils/sanitizeItems";
import { trackEvent } from "../../../utils/analytics";
import { buildHomeUnitPath, getPropertySlug } from "../../../utils/navigation";
import OptimizedImage from "../../ui/OptimizedImage";
import HostelDormBadge, { isHostelDorm } from "../../hostel/HostelDormBadge";
import GuestReadyHostBadge from "@/components/property/GuestReadyHostBadge";
import { useListingPhotosFromApi } from "../../../contexts/ListingPhotosContext";
import { useTenantListings, type TenantPropertyRecord } from "../../../hooks/useTenantListings";
import { filterGuestImageUrls, sanitizeGuestImageUrl } from "../../../utils/guestImageUrl";
import { compareAtlasHomesBuildingOrder } from "../../../utils/atlasHomesBuildingOrder";
import { getTenantContext } from "../../../tenant/tenantContext";
import { hasRazorpayRail } from "../../../tenant/paymentRail";
import { getTenantBrandName } from "../../../tenant/displayBrand";
import { getTenantOverrides, getUnitNoun, shouldHideAtlasBranding, type TenantOverrides } from "../../../tenant/tenantOverrides";
import { useCurrency } from "../../../contexts/CurrencyContext";
import { getListingDisplayName } from "../../../lib/listingDisplayName";
import { resolveHomeCardDescriptor } from "../../../content/homeDescriptors";
import { fetchAvailabilitySummary, type ListingAvailabilitySummary } from "../../../api/availabilitySummaryClient";
import { allInTotalLabel, directSavingsLabel } from "../../../utils/directBookingPrice";
import {
  useMarketplaceCardPrices,
  type MarketplaceCardPriceItem,
  type MarketplaceStay,
  toMarketplaceDateOnly,
  marketplaceStayNights,
} from "../../../hooks/useMarketplaceCardPrices";
import { useHomeSearchSelections } from "../../../hooks/useHomeSearchSelections";
import { useTranslation } from "@/hooks/useTranslation";

import { resolveHomesPlace } from "../../../utils/listingCities";
import { mayShowStruckPrice } from "../../../tenant/struckPrice";
import "./homepage_location.css";
import "../atlas-home-v2.css";

type HomePageLocationsProps = {
  listings?: unknown;
};

type PropertyRecord = TenantPropertyRecord;

type ListingModel = {
  listing: Listing;
  property?: PropertyRecord;
  images: string[];
};

const formatAmenityName = (value?: string) =>
  (value ?? "")
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim();

const createListingModel = (
  listing: Listing,
  propertyLookup: Record<string, PropertyRecord>,
  getUrlsForListingId: (listingId: number | undefined) => string[] | undefined,
  tenantOverrides: TenantOverrides,
): ListingModel => {
  const property = propertyLookup[listing.id];
  const listingDbId = property?.listingId != null ? Number(property.listingId) : undefined;
  const apiUrls = getUrlsForListingId(Number.isFinite(listingDbId) ? listingDbId : undefined);
  const fromTenant = property?.property_img?.filter((u) => typeof u === "string" && u.trim()) ?? [];
  const raw =
    (apiUrls && apiUrls.length > 0 ? apiUrls : undefined) ??
    (fromTenant.length > 0 ? fromTenant : undefined) ??
    [];
  const filtered = filterGuestImageUrls(Array.isArray(raw) ? raw : []);
  const designFallback = getPropertyDesignImage(listing.id);
  const images =
    filtered.length > 0
      ? filtered
      : tenantOverrides.hideLogo
        ? [designFallback]
        : [sanitizeGuestImageUrl(designFallback) ?? designFallback].filter(Boolean);

  return { listing, property, images };
};

/** GUEST-065: the one line under "Booked tonight": when it is next open, and where to see a price. */
function soldTonightHint(
  t: (key: string, params?: Record<string, string | number>) => string,
  formatDate: (date: Date | string, options?: Intl.DateTimeFormatOptions) => string,
  nextAvailableDate?: string | null,
): string {
  if (nextAvailableDate) {
    const d = new Date(`${nextAvailableDate}T12:00:00`);
    if (!Number.isNaN(d.getTime())) {
      return t("homeLocations.nextOpenNight", {
        date: formatDate(d, { day: "numeric", month: "short" }),
      });
    }
  }
  return t("homeLocations.pickDatesForPrice");
}

const HomePage_Locations: React.FC<HomePageLocationsProps> = ({ listings }) => {
  const { t, formatDate } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const tenant = getTenantContext();
  const tenantOverrides = getTenantOverrides(tenant?.slug);
  const hideAtlasBranding = shouldHideAtlasBranding(tenant, tenantOverrides);
  // TASK-10298998 / TASK-10300106: a host with no Razorpay gateway (UPI_QR / WhatsApp / pay at property) never charges a
  // payment processing fee, so the card's all-in total must match the booking box, which leaves it out.
  const paymentFeeCharged = hasRazorpayRail(tenant);
  const unitNoun = getUnitNoun(tenantOverrides);
  const { format: formatCurrency } = useCurrency();
  const { checkIn, checkOut, guests, searchString } = useHomeSearchSelections(location.search);
  const [activeImageIndex, setActiveImageIndex] = React.useState<Record<string, number>>({});
  const { getUrlsForListingId } = useListingPhotosFromApi();
  const { listings: tenantListings, properties: tenantProperties } = useTenantListings();

  const getListingNavigation = React.useCallback(
    (model: ListingModel | null) => {
      if (!model) return null;

      const listingId = model.property?.listingId ?? model.listing.id;
      const id = typeof listingId === "number" ? listingId : Number(listingId);
      if (!Number.isFinite(id) || id <= 0) return null;

      const propertyName = model.property?.property_name ?? model.listing.title;
      const propertySlug = getPropertySlug(model.property ?? { property_name: propertyName });
      const path = buildHomeUnitPath(propertySlug, id);

      return { path, propertySlug, listingId: id };
    },
    [],
  );

  const propertyLookup = React.useMemo(
    () =>
      tenantProperties.reduce<Record<string, PropertyRecord>>((acc, property) => {
        acc[String(property.id)] = property;
        return acc;
      }, {}),
    [tenantProperties],
  );

  const safeListings = React.useMemo(
    () => sanitizeItems<Listing>(listings ?? tenantListings),
    [listings, tenantListings],
  );

  const sortedListings = React.useMemo(() => {
    return [...safeListings].sort((a, b) => {
      const byFeatured = Number(b.featured) - Number(a.featured);
      if (byFeatured !== 0) return byFeatured;
      return compareAtlasHomesBuildingOrder(a.id, b.id);
    });
  }, [safeListings]);

  // GUEST-034 / TASK-10299186: with dates in the search box, query the authoritative quote for those
  // dates and guests (GET /api/pricing/guest-breakdown), matching the checkout quote and SearchPage.
  // GUEST-065 (founder ruling 2026-11-19): with no dates the card shows no price at all ("See the price for your dates").
  const cardStay = React.useMemo<MarketplaceStay>(() => {
    return {
      checkIn: toMarketplaceDateOnly(checkIn),
      checkOut: toMarketplaceDateOnly(checkOut),
      guests,
    };
  }, [checkIn, checkOut, guests]);

  const hasStayDates = Boolean(
    cardStay.checkIn &&
      cardStay.checkOut &&
      marketplaceStayNights(cardStay.checkIn, cardStay.checkOut) != null,
  );

  // GUEST-065: is each home open tonight? A card with no dates picked names no price, and a home that is sold tonight says
  // so ("Booked tonight"). null = still asking; a failed ask becomes {} (the card keeps the hint).
  const [tonightById, setTonightById] = React.useState<Record<number, ListingAvailabilitySummary> | null>(null);
  const tonightIdsKey = React.useMemo(
    () =>
      sortedListings
        .map((listing) => Number(propertyLookup[listing.id]?.listingId ?? listing.id))
        .filter((id) => Number.isFinite(id) && id > 0)
        .join(","),
    [sortedListings, propertyLookup],
  );
  React.useEffect(() => {
    if (hasStayDates || !tonightIdsKey) return;
    const controller = new AbortController();
    fetchAvailabilitySummary(tonightIdsKey.split(",").map(Number), controller.signal)
      .then((rows) => {
        if (controller.signal.aborted) return;
        const next: Record<number, ListingAvailabilitySummary> = {};
        for (const row of rows) next[row.listingId] = row;
        setTonightById(next);
      })
      .catch(() => {
        if (!controller.signal.aborted) setTonightById({});
      });
    return () => controller.abort();
  }, [hasStayDates, tonightIdsKey]);

  const quoteItems = React.useMemo<MarketplaceCardPriceItem[]>(() => {
    if (!hasStayDates) return [];
    return sortedListings
      .map((listing): MarketplaceCardPriceItem | null => {
        const property = propertyLookup[listing.id];
        const listingDbId = property?.listingId != null ? Number(property.listingId) : Number(listing.id);
        const id = Number.isFinite(listingDbId) && listingDbId > 0 ? listingDbId : Number(listing.id);
        if (!Number.isFinite(id) || id <= 0) return null;
        return {
          id,
          tenantSlug: tenant?.slug ?? "",
          chargesOnlinePaymentFee: paymentFeeCharged,
        };
      })
      .filter((item): item is MarketplaceCardPriceItem => item !== null);
  }, [hasStayDates, sortedListings, propertyLookup, tenant?.slug, paymentFeeCharged]);

  const stayPrices = useMarketplaceCardPrices(
    quoteItems,
    hasStayDates ? cardStay : { checkIn: null, checkOut: null, guests: null },
  );

  /* Home v2: hero+sidebar layout removed — all listings rendered in uniform grid below */

  React.useEffect(() => {
    if (!sortedListings.length) return;

    trackEvent(
      "listings_browse",
      {
        surface: "home_locations",
        total: sortedListings.length,
        checkIn,
        checkOut,
        guests,
      },
      { route: `/${searchString ? `?${searchString}` : ""}#our-homes` },
    );
  }, [checkIn, checkOut, guests, searchString, sortedListings.length]);

  const handleNavigate = React.useCallback(
    (model: ListingModel | null) => {
      if (!model) return;
      const navigation = getListingNavigation(model);
      if (!navigation) return;
      const nextSearch = searchString ? `?${searchString}` : "";

      trackEvent(
        "listing_selected",
        {
          surface: "home_locations",
          listingName: model.property?.property_name ?? model.listing.title,
          checkIn,
          checkOut,
          guests,
        },
        {
          listingId: navigation.listingId,
          route: `${navigation.path}${nextSearch}`,
        },
      );

      navigate(
        { pathname: navigation.path, search: nextSearch },
        { state: { property: model.property ?? undefined, galleryImages: model.images } },
      );
    },
    [checkIn, checkOut, getListingNavigation, guests, navigate, searchString],
  );

  const renderPrice = (model: ListingModel) => {
    const apiListingId = model.property?.listingId ?? model.listing.id;
    const numericListingId = Number(apiListingId);
    // TASK-1040089: a dorm is sold by the bed, so its tile prices "per bed" like the listing card does (same API field, never the name).
    const perBed = isHostelDorm({ accommodationType: model.property?.accommodationType });
    const nightUnit = perBed ? t("homeLocations.bedPerNight") : t("homeLocations.nightUnit");

    if (hasStayDates) {
      const stayPrice = stayPrices.get(numericListingId);
      // No entry yet (the first render, before the quote hook has started) is the same as loading: never a stale number.
      if (!stayPrice || stayPrice.status === "loading") {
        return (
          <div className="ahv2-price" data-testid="home-card-price-loading">
            <span className="ahv2-price-meta">{t("homeLocations.checkingPrice")}</span>
          </div>
        );
      }
      if (stayPrice?.status === "unavailable") {
        return (
          <div className="ahv2-price" data-testid="home-card-sold-out">
            <span className="ahv2-price-amt text-rose-700">{t("homeLocations.soldOutForDates")}</span>
            <span className="ahv2-price-meta">{t("homeLocations.tryDifferentDates")}</span>
          </div>
        );
      }
      if (stayPrice?.status === "ready") {
        const { display } = stayPrice;
        return (
          <div className="ahv2-price" data-testid="home-card-price">
            <div className="ahv2-price-row">
              {mayShowStruckPrice() && display.standardNightly != null && (
                <span className="ahv2-price-strike" data-testid="home-card-standard-price">
                  <span className="sr-only">{`${t("homeLocations.standardPrice")} `}</span>
                  {formatCurrency(display.standardNightly)}
                </span>
              )}
              <span className="ahv2-price-amt" data-testid="home-card-real-price">
                {formatCurrency(display.realNightly)}
              </span>
              <span className="ahv2-price-meta">{`/ ${nightUnit}`}</span>
            </div>
            {mayShowStruckPrice() && display.savingsPercent > 0 && (
              <span className="ahv2-price-save" data-testid="home-card-saving">
                {directSavingsLabel(display.savingsPercent)}
              </span>
            )}
            <span className="ahv2-price-meta" data-testid="home-card-total">
              {allInTotalLabel(formatCurrency(display.total), display.nights)}
            </span>
          </div>
        );
      }
    }

    // GUEST-065 (founder ruling 2026-11-19, item 1): with no dates picked the card names NO price. It never prints tonight's
    // price, a listed base rate or any cached figure: the guest sees the price for the dates they pick (the branch above).
    // A home that is sold tonight still says so; that is availability, not a price.
    const tonightSummary = tonightById?.[numericListingId];
    if (tonightSummary && !tonightSummary.isAvailableTonight) {
      return (
        <div className="ahv2-price" data-testid="home-card-sold-tonight">
          <span className="ahv2-price-amt">{t("homeLocations.bookedTonight")}</span>
          <span className="ahv2-price-meta" data-testid="home-card-sold-tonight-hint">
            {soldTonightHint(t, formatDate, tonightSummary.nextAvailableDate)}
          </span>
        </div>
      );
    }

    return (
      <div className="ahv2-price" data-testid="home-card-price-hint">
        <span className="ahv2-price-meta">{t("homeLocations.seePriceForDates")}</span>
      </div>
    );
  };

  const renderAmenities = (property?: PropertyRecord) => {
    const all = property?.property_amenities ?? [];
    if (!all.length) return null;

    // Two host-picked chips + a "+N more" pill — no spreadsheet of bullets.
    const shown = all.slice(0, 2);
    const remaining = all.length - shown.length;

    return (
      <div className="ahv2-amenities">
        {shown.map((amenity, index) => (
          <span key={`${amenity.amenities_icon}-${index}`} className="ahv2-amen-chip">
            {amenity.name?.trim() || formatAmenityName(amenity.amenities_icon)}
          </span>
        ))}
        {remaining > 0 && (
          <span className="ahv2-amen-chip ahv2-more">+{t("homeLocations.moreCount", { count: remaining })}</span>
        )}
      </div>
    );
  };

  /* Home v2: uniform 3-col grid across all listings — no split hero card */
  const allListingModels = React.useMemo(
    () =>
      sortedListings.map((item) =>
        createListingModel(item, propertyLookup, getUrlsForListingId, tenantOverrides),
      ),
    [sortedListings, propertyLookup, getUrlsForListingId, tenantOverrides],
  );

  if (allListingModels.length === 0) {
    return null;
  }

  return (
    <section
      className="py-16 px-4 sm:px-6 lg:px-8 scroll-mt-28"
      style={{ background: "var(--bg-secondary, #fdf2e9)" }}
      id="our-homes"
    >
      <div className="max-w-7xl mx-auto flex flex-col gap-10">
        {/* Section header */}
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div>
            <Heading title={t("homeLocations.ourUnits", { units: unitNoun.capitalPlural })} id="our-homes" />
          </div>
          <p className="text-sm text-text-muted max-w-xs sm:text-right leading-relaxed">
            {(() => {
              // TASK-7194: white-label uses the tenant's own city when known — never invent Hyderabad/KPHB.
              const noun =
                sortedListings.length === 1 ? unitNoun.singular : unitNoun.plural;
              // GUEST-061: the cities the listings are really in; the legal-address city only when no listing names one.
              const city = resolveHomesPlace(
                sortedListings.map((l) => propertyLookup[String(l.id)]),
                tenant?.legalContactPack?.city,
              );
              const hands =
                sortedListings.length === 1
                  ? t("homeLocations.sameHandsOne")
                  : t("homeLocations.sameHandsMany");
              if (hideAtlasBranding) {
                const lead = city
                  ? t("homeLocations.ownerRunInCity", { count: sortedListings.length, noun, city })
                  : t("homeLocations.ownerRunCount", { count: sortedListings.length, noun });
                return `${lead} ${hands}`;
              }
              return `${t("homeLocations.ownerRunInNeighbourhood", { count: sortedListings.length, noun })} ${hands}`;
            })()}
          </p>
        </div>

        {/* Uniform 3-col grid — Home v2 design */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
          {allListingModels.map((model, index) => {
            const navigation = getListingNavigation(model);
            const photos = model.images;
            const activeIndex = (activeImageIndex[model.listing.id] ?? 0) % Math.max(photos.length, 1);
            const imageSrc = photos[activeIndex] ?? model.images[0] ?? "";
            const cardTitle = getListingDisplayName(model.listing.id, model.listing.title);
            // TASK-7194 / GUEST-065: host-authored facts win over fallback descriptors; Atlas descriptors never leak on white-label.
            const descriptor = resolveHomeCardDescriptor({
              id: model.listing.id,
              subtitle: model.listing.subtitle,
              propertyDescription: model.property?.property_description,
              hideAtlasBranding,
              unitSingular: unitNoun.singular,
            });

            return (
              <Link
                key={getItemKey(model.listing, index)}
                to={{ pathname: navigation?.path ?? "#", search: searchString ? `?${searchString}` : "" }}
                onClick={(event) => {
                  event.preventDefault();
                  handleNavigate(model);
                }}
                onMouseEnter={() => {
                  if (photos.length > 1) {
                    setActiveImageIndex((prev) => ({
                      ...prev,
                      [model.listing.id]: ((prev[model.listing.id] ?? 0) + 1) % photos.length,
                    }));
                  }
                }}
                className="ahv2-card property-card"
              >
                {/* Photo — 4:5 portrait, dusty-rose wash, dots reveal on hover/focus */}
                <div className="ahv2-card-photo-wrap">
                  {hasStayDates &&
                    stayPrices.get(Number(model.property?.listingId ?? model.listing.id))?.status === "unavailable" && (
                      <div
                        className="absolute top-3 left-3 z-10 rounded-full bg-neutral-900/80 px-2.5 py-1 text-xs font-semibold text-white shadow-sm backdrop-blur-sm"
                        data-testid="home-card-sold-out-badge"
                      >
                        {t("homeLocations.soldOutBadge")}
                      </div>
                    )}
                  <OptimizedImage
                    key={`${model.listing.id}-${activeIndex}`}
                    src={imageSrc}
                    alt={cardTitle}
                    className="ahv2-card-photo"
                    wrapperClassName="ahv2-card-photo-inner"
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    loading={index < 3 ? "eager" : undefined}
                    fetchPriority={index === 0 ? "high" : undefined}
                    showSkeleton={false}
                    onError={() => {
                      if (photos.length > 1) {
                        setActiveImageIndex((prev) => {
                          const current = prev[model.listing.id] ?? 0;
                          return {
                            ...prev,
                            [model.listing.id]: (current + 1) % photos.length,
                          };
                        });
                      }
                    }}
                  />
                  {photos.length > 1 && (
                    <div className="ahv2-card-dots" aria-hidden="true">
                      {photos.map((_, dotIdx) => (
                        <span
                          key={dotIdx}
                          className={`ahv2-card-dot${activeIndex === dotIdx ? " ahv2-active" : ""}`}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* Body */}
                <div className="ahv2-card-body">
                  {!hideAtlasBranding && <span className="ahv2-eyebrow">{getTenantBrandName()}</span>}
                  <h3 className="ahv2-card-title">{cardTitle}</h3>
                  <p className="ahv2-card-desc">{descriptor}</p>

                  {/* TASK-1040089: dorm + Women-only / Men-only / Mixed chips, straight from the API fields the listing card uses. */}
                  <HostelDormBadge
                    accommodationType={model.property?.accommodationType}
                    genderPolicy={model.property?.dormGenderPolicy}
                  />

                  <GuestReadyHostBadge
                    earned={model.property?.isGuestReadyHost}
                    badge={model.property?.engagementBadge}
                    compact
                  />

                  {renderAmenities(model.property)}

                  <div className="ahv2-card-foot">
                    {renderPrice(model)}
                    <span className="ahv2-see-link">
                      {t("homeLocations.seeUnit", { unit: unitNoun.singular })}
                      <span className="ahv2-arrow" aria-hidden="true">→</span>
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default HomePage_Locations;
