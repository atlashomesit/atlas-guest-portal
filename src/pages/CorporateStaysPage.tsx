import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Briefcase,
  Building2,
  CalendarClock,
  Car,
  CheckCircle2,
  FileCheck2,
  Headset,
  Mail,
  MessageCircle,
  Phone,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UtensilsCrossed,
  WashingMachine,
  Wifi,
} from "lucide-react";
import SEO from "@/components/SEO";
import { fetchPublicListings, type PublicListing } from "@/api/listingClient";
import {
  formatDisplayNumber,
  getContactEmail,
  getGuestFacingPhone,
  getTelLink,
  getWhatsAppLink,
} from "@/config/contact";
import { getPublicSiteOrigin } from "@/config/siteOrigin";
import { useCurrency } from "@/contexts/CurrencyContext";
import { useTranslation } from "@/hooks/useTranslation";
import { getTenantBrandName } from "@/tenant/displayBrand";
import { getTenantContext } from "@/tenant/tenantContext";
import { getTenantOverrides } from "@/tenant/tenantOverrides";
import {
  buildCorporateMailtoUrl,
  buildCorporateStaysJsonLd,
  buildCorporateWhatsAppUrl,
  deriveCorporateLocality,
  deriveCorporateRateSummary,
  type CorporateTierId,
} from "@/utils/corporateStays";
import { sanitizeGuestImageUrl } from "@/utils/guestImageUrl";

type LoadState = "loading" | "error" | "success";

export default function CorporateStaysPage() {
  const { t } = useTranslation();
  const { format } = useCurrency();

  const tenant = getTenantContext();
  const brandName = getTenantBrandName();
  const overrides = getTenantOverrides(tenant?.slug);
  const origin = getPublicSiteOrigin();
  const canonicalUrl = origin ? `${origin}/corporate-stays` : "/corporate-stays";
  const bookingUrl = origin ? `${origin}/search` : "/search";

  const [listings, setListings] = useState<PublicListing[]>([]);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const abortRef = useRef<AbortController | null>(null);

  const loadListings = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoadState("loading");
    try {
      const rows = await fetchPublicListings(controller.signal);
      if (controller.signal.aborted) return;
      setListings(rows);
      setLoadState("success");
    } catch {
      if (controller.signal.aborted) return;
      setLoadState("error");
    }
  }, []);

  useEffect(() => {
    void loadListings();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadListings]);

  const locality = useMemo(
    () => deriveCorporateLocality(tenant, listings, overrides),
    [tenant, listings, overrides],
  );
  const rateSummary = useMemo(() => deriveCorporateRateSummary(listings), [listings]);

  const whatsAppBase = getWhatsAppLink("business");
  const telHref = getTelLink("business");
  const displayPhone = formatDisplayNumber("business");
  const rawPhone = getGuestFacingPhone("business");
  const contactEmail = getContactEmail();
  const isGstVerified = Boolean(
    tenant?.isGstVerified ||
      tenant?.legalContactPack?.gstin?.trim() ||
      rateSummary.isGstRegisteredFromListings,
  );
  const schemaLogo = overrides.hideLogo
    ? undefined
    : sanitizeGuestImageUrl(overrides.logoUrl ?? tenant?.logoUrl);

  const buildPrefillMessage = useCallback(
    (tierName: string) =>
      locality
        ? t("corporateStays.whatsappPrefillWithLocality", {
            brand: brandName,
            locality,
            tier: tierName,
          })
        : t("corporateStays.whatsappPrefill", {
            brand: brandName,
            tier: tierName,
          }),
    [brandName, locality, t],
  );

  const primaryTierName = t("corporateStays.tierWeekdayTitle");
  const primaryWhatsAppHref = buildCorporateWhatsAppUrl(
    whatsAppBase,
    buildPrefillMessage(primaryTierName),
  );
  const emailSubject = t("corporateStays.emailSubject", { brand: brandName });
  const primaryMailtoHref = buildCorporateMailtoUrl(
    contactEmail,
    emailSubject,
    buildPrefillMessage(primaryTierName),
  );

  const seoTitle = locality
    ? t("corporateStays.seoTitleWithLocality", { brand: brandName, locality })
    : t("corporateStays.seoTitle", { brand: brandName });
  const seoDescription = t("corporateStays.seoDescription", { brand: brandName });

  const jsonLd = useMemo(
    () =>
      buildCorporateStaysJsonLd({
        brandName,
        canonicalUrl,
        bookingUrl,
        locality,
        logoUrl: schemaLogo ?? undefined,
        telephone: rawPhone ? `+91-${rawPhone}` : undefined,
        contactEmail: contactEmail || undefined,
        postalAddress: tenant?.legalContactPack
          ? {
              streetAddress: tenant.legalContactPack.registeredAddress,
              addressLocality: tenant.legalContactPack.city,
              addressRegion: tenant.legalContactPack.state,
              postalCode: tenant.legalContactPack.pincode,
              addressCountry: "IN",
            }
          : null,
        rateSummary,
      }),
    [
      brandName,
      canonicalUrl,
      bookingUrl,
      locality,
      schemaLogo,
      rawPhone,
      contactEmail,
      tenant?.legalContactPack,
      rateSummary,
    ],
  );

  const tiers: Array<{
    id: CorporateTierId;
    name: string;
    cadence: string;
    badge: string;
    featured: boolean;
    nightlyRate: number | null;
    totalEstimate: number | null;
    nightsCount: number | null;
    points: string[];
  }> = [
    {
      id: "weekday",
      name: t("corporateStays.tierWeekdayTitle"),
      cadence: t("corporateStays.tierWeekdaySubtitle"),
      badge: t("corporateStays.zeroCommissionBadge"),
      featured: false,
      nightlyRate: rateSummary.weekdayNightly,
      totalEstimate: null,
      nightsCount: null,
      points: [
        t("corporateStays.tierWeekdayPoint1"),
        t("corporateStays.tierWeekdayPoint2"),
        t("corporateStays.tierWeekdayPoint3"),
      ],
    },
    {
      id: "project14",
      name: t("corporateStays.tierProjectTitle"),
      cadence: t("corporateStays.tierProjectSubtitle"),
      badge: t("corporateStays.savePercentBadge", {
        percent: rateSummary.project14DiscountPct,
      }),
      featured: true,
      nightlyRate: rateSummary.project14Nightly,
      totalEstimate: rateSummary.project14Total,
      nightsCount: 14,
      points: [
        t("corporateStays.tierProjectPoint1"),
        t("corporateStays.tierProjectPoint2"),
        t("corporateStays.tierProjectPoint3"),
      ],
    },
    {
      id: "monthly30",
      name: t("corporateStays.tierMonthlyTitle"),
      cadence: t("corporateStays.tierMonthlySubtitle"),
      badge: t("corporateStays.savePercentBadge", {
        percent: rateSummary.monthly30DiscountPct,
      }),
      featured: false,
      nightlyRate: rateSummary.monthly30Nightly,
      totalEstimate: rateSummary.monthly30Total,
      nightsCount: 30,
      points: [
        t("corporateStays.tierMonthlyPoint1"),
        t("corporateStays.tierMonthlyPoint2"),
        t("corporateStays.tierMonthlyPoint3"),
      ],
    },
  ];

  const gstPillars = [
    {
      id: "itc",
      icon: FileCheck2,
      headingText: t("corporateStays.gstPoint1Title"),
      bodyText: t("corporateStays.gstPoint1Desc"),
    },
    {
      id: "billing",
      icon: Building2,
      headingText: t("corporateStays.gstPoint2Title"),
      bodyText: t("corporateStays.gstPoint2Desc"),
    },
    {
      id: "receipts",
      icon: Receipt,
      headingText: t("corporateStays.gstPoint3Title"),
      bodyText: t("corporateStays.gstPoint3Desc"),
    },
  ];

  const inclusions = [
    {
      id: "wifi",
      icon: Wifi,
      headingText: t("corporateStays.inclusionWifiTitle"),
      bodyText: rateSummary.maxWifiSpeedMbps
        ? t("corporateStays.inclusionWifiDescSpeed", {
            speed: rateSummary.maxWifiSpeedMbps,
          })
        : t("corporateStays.inclusionWifiDesc"),
      verified: rateSummary.amenityFlags.hasWifi,
    },
    {
      id: "kitchen",
      icon: UtensilsCrossed,
      headingText: t("corporateStays.inclusionKitchenTitle"),
      bodyText: t("corporateStays.inclusionKitchenDesc"),
      verified: rateSummary.amenityFlags.hasKitchen,
    },
    {
      id: "housekeeping",
      icon: Sparkles,
      headingText: t("corporateStays.inclusionHousekeepingTitle"),
      bodyText: t("corporateStays.inclusionHousekeepingDesc"),
      verified: false,
    },
    {
      id: "parking",
      icon: Car,
      headingText: t("corporateStays.inclusionParkingTitle"),
      bodyText: t("corporateStays.inclusionParkingDesc"),
      verified: rateSummary.amenityFlags.hasParking,
    },
    {
      id: "manager",
      icon: Headset,
      headingText: t("corporateStays.inclusionManagerTitle"),
      bodyText: t("corporateStays.inclusionManagerDesc"),
      verified: false,
    },
    {
      id: "laundry",
      icon: WashingMachine,
      headingText: t("corporateStays.inclusionLaundryTitle"),
      bodyText: t("corporateStays.inclusionLaundryDesc"),
      verified: rateSummary.amenityFlags.hasLaundry || rateSummary.amenityFlags.hasWorkspace,
    },
  ];

  return (
    <div
      className="min-h-screen overflow-x-hidden bg-bg-muted text-text-primary px-4 sm:px-6 lg:px-10 pt-10 pb-28 md:pt-16 md:pb-32"
      data-testid="corporate-stays-page"
    >
      <SEO
        title={seoTitle}
        description={seoDescription}
        url={canonicalUrl}
        jsonLd={jsonLd}
      />

      <div className="mx-auto max-w-6xl space-y-10 md:space-y-14">
        {/* Hero */}
        <section
          aria-labelledby="corporate-stays-hero-heading"
          className="rounded-3xl border border-border-subtle bg-bg-surface p-6 sm:p-8 md:p-12 shadow-level2"
        >
          <div className="max-w-3xl space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-bg-muted px-3 py-1 text-xs font-semibold uppercase tracking-wider text-primary-dark">
                <Briefcase className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {t("corporateStays.heroEyebrow")}
              </span>
              {isGstVerified && (
                <span
                  data-testid="corporate-gst-verified-pill"
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800"
                >
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {t("corporateStays.gstVerifiedBadge")}
                </span>
              )}
            </div>

            <div className="space-y-3">
              <p className="text-sm font-semibold uppercase tracking-[0.18em] text-primary-dark">
                {brandName}
                {locality ? ` · ${locality}` : ""}
              </p>
              <h1
                id="corporate-stays-hero-heading"
                className="font-display text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-text-primary leading-tight"
              >
                {t("corporateStays.heroTitle")}
              </h1>
              <p className="text-base sm:text-lg text-text-muted leading-relaxed">
                {locality
                  ? t("corporateStays.heroSubtitleWithLocality", {
                      brand: brandName,
                      locality,
                    })
                  : t("corporateStays.heroSubtitle", { brand: brandName })}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row flex-wrap gap-3 pt-2">
              {primaryWhatsAppHref ? (
                <a
                  href={primaryWhatsAppHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="corporate-hero-whatsapp-cta"
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-cta-primary px-6 py-3 text-sm font-semibold text-[var(--text-on-cta)] shadow-level1 hover:bg-cta-primary-hover hover:shadow-level2 transition"
                >
                  <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {t("corporateStays.ctaWhatsApp")}
                </a>
              ) : primaryMailtoHref ? (
                <a
                  href={primaryMailtoHref}
                  data-testid="corporate-hero-email-cta"
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-cta-primary px-6 py-3 text-sm font-semibold text-[var(--text-on-cta)] shadow-level1 hover:bg-cta-primary-hover hover:shadow-level2 transition"
                >
                  <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {t("corporateStays.ctaEmail")}
                </a>
              ) : (
                <Link
                  to="/contact"
                  data-testid="corporate-hero-contact-cta"
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-cta-primary px-6 py-3 text-sm font-semibold text-[var(--text-on-cta)] shadow-level1 hover:bg-cta-primary-hover hover:shadow-level2 transition"
                >
                  <Briefcase className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {t("corporateStays.ctaContactFallback")}
                </Link>
              )}

              <Link
                to="/search"
                data-testid="corporate-hero-browse-cta"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-strong bg-bg-surface px-6 py-3 text-sm font-semibold text-text-primary shadow-level1 hover:bg-bg-hover transition"
              >
                {t("corporateStays.ctaBrowseSuites")}
              </Link>
            </div>
          </div>
        </section>

        {/* 3-Tier Transparent Rate Card */}
        <section aria-labelledby="corporate-rate-card-heading" className="space-y-6">
          <div className="space-y-2">
            <h2
              id="corporate-rate-card-heading"
              className="font-display text-2xl sm:text-3xl font-bold text-text-primary"
            >
              {t("corporateStays.rateCardHeading")}
            </h2>
            <p className="text-sm sm:text-base text-text-muted max-w-3xl">
              {rateSummary.baseNightlyRate != null
                ? t("corporateStays.rateCardSubheadingLive", {
                    baseRate: format(rateSummary.baseNightlyRate),
                  })
                : t("corporateStays.rateCardSubheadingFallback")}
            </p>
          </div>

          {loadState === "error" && (
            <div
              role="alert"
              data-testid="corporate-rates-error"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm text-amber-950"
            >
              <p>{t("corporateStays.ratesErrorNotice")}</p>
              <button
                type="button"
                onClick={() => void loadListings()}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-amber-400 bg-white px-4 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100 transition"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {t("corporateStays.retryRates")}
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 lg:gap-6">
            {tiers.map((tier) => {
              const tierMessage = buildPrefillMessage(tier.name);
              const tierWhatsAppHref = buildCorporateWhatsAppUrl(whatsAppBase, tierMessage);
              const tierMailtoHref = buildCorporateMailtoUrl(
                contactEmail,
                emailSubject,
                tierMessage,
              );

              return (
                <article
                  key={tier.id}
                  data-testid={`corporate-tier-${tier.id}`}
                  className={`flex flex-col justify-between rounded-2xl border p-6 shadow-level1 transition ${
                    tier.featured
                      ? "border-primary bg-bg-surface ring-2 ring-[color:color-mix(in_srgb,var(--cta-primary)_25%,transparent)]"
                      : "border-border-subtle bg-bg-surface"
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-bg-muted px-3 py-1 text-xs font-semibold text-primary-dark">
                        <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {tier.cadence}
                      </span>
                      <span className="inline-flex items-center rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                        {tier.badge}
                      </span>
                    </div>

                    <h3 className="font-display text-xl font-bold text-text-primary leading-snug">
                      {tier.name}
                    </h3>

                    <div
                      className="rounded-xl border border-border-subtle bg-bg-muted px-4 py-3.5"
                      data-testid={`corporate-tier-price-${tier.id}`}
                    >
                      {loadState === "loading" ? (
                        <div
                          className="h-8 w-36 animate-pulse rounded-md bg-border-subtle"
                          aria-hidden="true"
                        />
                      ) : tier.nightlyRate != null ? (
                        <div>
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-2xl sm:text-3xl font-bold tabular-nums text-text-primary">
                              {format(tier.nightlyRate)}
                            </span>
                            <span className="text-xs font-medium text-text-muted">
                              {" "}
                              {t("corporateStays.perNight")}
                            </span>
                          </div>
                          {tier.totalEstimate != null && tier.nightsCount != null && (
                            <p className="mt-1 text-xs font-medium tabular-nums text-text-muted">
                              {t("corporateStays.estimatedTotal", {
                                total: format(tier.totalEstimate),
                                nights: tier.nightsCount,
                              })}
                            </p>
                          )}
                        </div>
                      ) : (
                        <p className="text-lg font-bold text-text-primary">
                          {t("corporateStays.customQuoteLabel")}
                        </p>
                      )}
                    </div>

                    <ul className="space-y-2.5 text-sm text-text-primary">
                      {tier.points.map((point) => (
                        <li key={point} className="flex items-start gap-2.5">
                          <CheckCircle2
                            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                            aria-hidden="true"
                          />
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-6 pt-4 border-t border-border-subtle">
                    {tierWhatsAppHref ? (
                      <a
                        href={tierWhatsAppHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                          tier.featured
                            ? "bg-cta-primary text-[var(--text-on-cta)] hover:bg-cta-primary-hover shadow-level1"
                            : "border border-border-strong bg-bg-surface text-text-primary hover:bg-bg-hover"
                        }`}
                      >
                        <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                        {t("corporateStays.tierCta", { tier: tier.cadence })}
                      </a>
                    ) : tierMailtoHref ? (
                      <a
                        href={tierMailtoHref}
                        className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                          tier.featured
                            ? "bg-cta-primary text-[var(--text-on-cta)] hover:bg-cta-primary-hover shadow-level1"
                            : "border border-border-strong bg-bg-surface text-text-primary hover:bg-bg-hover"
                        }`}
                      >
                        <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
                        {t("corporateStays.tierCta", { tier: tier.cadence })}
                      </a>
                    ) : (
                      <Link
                        to="/contact"
                        className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                          tier.featured
                            ? "bg-cta-primary text-[var(--text-on-cta)] hover:bg-cta-primary-hover shadow-level1"
                            : "border border-border-strong bg-bg-surface text-text-primary hover:bg-bg-hover"
                        }`}
                      >
                        {t("corporateStays.tierCta", { tier: tier.cadence })}
                      </Link>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          <p className="text-xs text-text-muted">{t("corporateStays.ratesFootnote")}</p>
        </section>

        {/* GSTIN ITC & Billing Readiness */}
        <section
          aria-labelledby="corporate-gst-heading"
          data-testid="corporate-gst-section"
          className="rounded-3xl border border-border-subtle bg-bg-surface p-6 sm:p-8 shadow-level1 space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <h2
                id="corporate-gst-heading"
                className="font-display text-2xl font-bold text-text-primary"
              >
                {t("corporateStays.gstHeading")}
              </h2>
              <p className="text-sm text-text-muted">{t("corporateStays.gstSubheading")}</p>
            </div>
            {isGstVerified && (
              <span className="inline-flex self-start sm:self-center items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t("corporateStays.gstVerifiedBadge")}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {gstPillars.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.id}
                  className="rounded-2xl border border-border-subtle bg-bg-muted p-5 space-y-2.5"
                >
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-bg-surface border border-border-subtle text-primary-dark">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="text-base font-bold text-text-primary">{pillar.headingText}</h3>
                  <p className="text-sm text-text-muted leading-relaxed">{pillar.bodyText}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Corporate Inclusions Grid */}
        <section
          aria-labelledby="corporate-inclusions-heading"
          data-testid="corporate-inclusions-section"
          className="space-y-6"
        >
          <div className="space-y-2">
            <h2
              id="corporate-inclusions-heading"
              className="font-display text-2xl sm:text-3xl font-bold text-text-primary"
            >
              {t("corporateStays.inclusionsHeading")}
            </h2>
            <p className="text-sm sm:text-base text-text-muted max-w-3xl">
              {t("corporateStays.inclusionsSubheading")}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {inclusions.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-border-subtle bg-bg-surface p-5 shadow-level1 flex items-start gap-4"
                >
                  <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-bg-muted text-primary-dark">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-text-primary">{item.headingText}</h3>
                      {item.verified && (
                        <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                          {t("corporateStays.verifiedTag")}
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-text-muted leading-relaxed">
                      {item.bodyText}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {rateSummary.displayAmenities.length > 0 && (
            <div
              data-testid="corporate-live-amenities"
              className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-3"
            >
              <h3 className="text-sm font-semibold text-text-primary">
                {t("corporateStays.liveAmenitiesHeading")}
              </h3>
              <div className="flex flex-wrap gap-2">
                {rateSummary.displayAmenities.map((amenity) => (
                  <span
                    key={amenity}
                    className="inline-flex items-center rounded-full border border-border-subtle bg-bg-muted px-3 py-1 text-xs font-medium text-text-primary"
                  >
                    {amenity}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Direct Inquiry / Quote CTA Banner */}
        <section
          aria-labelledby="corporate-cta-heading"
          data-testid="corporate-cta-section"
          className="rounded-3xl border border-border-subtle bg-bg-surface p-6 sm:p-8 md:p-10 shadow-level2 space-y-5"
        >
          <div className="space-y-2 max-w-2xl">
            <h2
              id="corporate-cta-heading"
              className="font-display text-2xl sm:text-3xl font-bold text-text-primary"
            >
              {t("corporateStays.ctaBannerHeading")}
            </h2>
            <p className="text-sm sm:text-base text-text-muted leading-relaxed">
              {t("corporateStays.ctaBannerSubheading")}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row flex-wrap gap-3">
            {primaryWhatsAppHref && (
              <a
                href={primaryWhatsAppHref}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="corporate-footer-whatsapp-cta"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-cta-primary px-5 py-3 text-sm font-semibold text-[var(--text-on-cta)] shadow-level1 hover:bg-cta-primary-hover transition"
              >
                <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t("corporateStays.ctaWhatsApp")}
              </a>
            )}
            {telHref && displayPhone && (
              <a
                href={telHref}
                data-testid="corporate-footer-call-cta"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-strong bg-bg-surface px-5 py-3 text-sm font-semibold text-text-primary hover:bg-bg-hover transition"
              >
                <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t("corporateStays.ctaCall", { phone: displayPhone })}
              </a>
            )}
            {primaryMailtoHref && (
              <a
                href={primaryMailtoHref}
                data-testid="corporate-footer-email-cta"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-strong bg-bg-surface px-5 py-3 text-sm font-semibold text-text-primary hover:bg-bg-hover transition"
              >
                <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t("corporateStays.ctaEmail")}
              </a>
            )}
            {!primaryWhatsAppHref && !telHref && !primaryMailtoHref && (
              <Link
                to="/contact"
                data-testid="corporate-footer-contact-cta"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-cta-primary px-5 py-3 text-sm font-semibold text-[var(--text-on-cta)] shadow-level1 hover:bg-cta-primary-hover transition"
              >
                {t("corporateStays.ctaContactFallback")}
              </Link>
            )}
            <Link
              to="/search"
              data-testid="corporate-footer-browse-cta"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-subtle bg-bg-muted px-5 py-3 text-sm font-semibold text-text-primary hover:bg-bg-hover transition"
            >
              {t("corporateStays.ctaBrowseSuites")}
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
