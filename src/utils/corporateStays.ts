import type { PublicListing } from "@/api/listingClient";
import type { TenantInfo } from "@/tenant/tenantContext";
import type { TenantOverrides } from "@/tenant/tenantOverrides";
import {
  amenityCodeMatchesCategory,
  normalizeAmenityToken,
  resolveAmenityLabel,
} from "@/utils/amenityCodes";
import { isHostelDormType } from "@/utils/dormListing";

export type CorporateTierId = "weekday" | "project14" | "monthly30";

export interface CorporateAmenityFlags {
  hasWifi: boolean;
  hasParking: boolean;
  hasKitchen: boolean;
  hasLaundry: boolean;
  hasWorkspace: boolean;
}

export interface CorporateRateSummary {
  isLive: boolean;
  baseNightlyRate: number | null;
  highestNightlyRate: number | null;
  weekdayNightly: number | null;
  project14Nightly: number | null;
  project14Total: number | null;
  project14DiscountPct: number;
  monthly30Nightly: number | null;
  monthly30Total: number | null;
  monthly30DiscountPct: number;
  maxWifiSpeedMbps: number | null;
  isGstRegisteredFromListings: boolean;
  amenityFlags: CorporateAmenityFlags;
  displayAmenities: string[];
}

export interface CorporatePostalAddress {
  streetAddress?: string | null;
  addressLocality?: string | null;
  addressRegion?: string | null;
  postalCode?: string | null;
  addressCountry?: string | null;
}

/**
 * Format a raw amenity code/slug for guest-facing corporate stays pills (e.g. `wifi` -> `Wi-Fi`,
 * `ac` -> `AC`, `tv` -> `TV`, `kitchen_full` -> `Full Kitchen`, `ro_water` -> `RO Water`, `ott` -> `OTT`),
 * cleanly title-casing unknown slugs.
 */
export function formatCorporateAmenityLabel(rawCode: string): string | null {
  return resolveAmenityLabel(rawCode);
}

function formatInrSchemaAmount(amount: number): string {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

/**
 * Derive a clean tenant locality string strictly from live tenant/listing metadata.
 * Returns null when no locality is configured — never fabricates a city or neighbourhood.
 */
export function deriveCorporateLocality(
  tenant: TenantInfo | null | undefined,
  listings: ReadonlyArray<PublicListing>,
  overrides?: TenantOverrides | null,
): string | null {
  const tenantCity = tenant?.city?.trim() || tenant?.legalContactPack?.city?.trim();
  const tenantState = tenant?.legalContactPack?.state?.trim();
  if (tenantCity) {
    if (tenantState && !tenantCity.toLowerCase().includes(tenantState.toLowerCase())) {
      return `${tenantCity}, ${tenantState}`;
    }
    return tenantCity;
  }

  const cityCounts = new Map<string, { label: string; count: number }>();
  for (const listing of listings) {
    const city = listing.city?.trim();
    if (!city) continue;
    const key = city.toLowerCase();
    const existing = cityCounts.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      cityCounts.set(key, { label: city, count: 1 });
    }
  }
  if (cityCounts.size > 0) {
    const top = [...cityCounts.values()].sort((a, b) => b.count - a.count)[0];
    if (top?.label) return top.label;
  }

  const fallbackAddr =
    overrides?.contact?.address?.trim() ||
    tenant?.legalContactPack?.registeredAddress?.trim() ||
    listings.find((l) => l.propertyAddress?.trim())?.propertyAddress?.trim();
  if (fallbackAddr) {
    const parts = fallbackAddr
      .split(",")
      .map((p: string) => p.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      return parts.slice(-2).join(", ");
    }
    return fallbackAddr;
  }

  return null;
}

/**
 * Derive the 3-tier Corporate & Extended Stay Rate Card metrics from published tenant listings.
 * Prefers standard individual units (excludes HostelDorm beds and whole-property parent clusters
 * when standard units exist), respects host-configured LOS discounts when set, and never invents
 * rupee figures when no priced listings are available.
 */
export function deriveCorporateRateSummary(
  listings: ReadonlyArray<PublicListing>,
): CorporateRateSummary {
  const allPriced = listings.filter(
    (l) =>
      typeof l.baseNightlyRate === "number" &&
      Number.isFinite(l.baseNightlyRate) &&
      l.baseNightlyRate > 0,
  );
  const standardPriced = allPriced.filter(
    (l) => !isHostelDormType(l.accommodationType, l.quantity, l.isDorm) && !l.isParentCluster,
  );
  const ratePool = standardPriced.length > 0 ? standardPriced : allPriced;

  let baseNightlyRate: number | null = null;
  let highestNightlyRate: number | null = null;
  if (ratePool.length > 0) {
    baseNightlyRate = Math.round(Math.min(...ratePool.map((l) => l.baseNightlyRate!)));
    highestNightlyRate = Math.round(Math.max(...allPriced.map((l) => l.baseNightlyRate!)));
  }

  let configured14Pct: number | null = null;
  let configured30Pct: number | null = null;
  for (const listing of listings) {
    const pairs: Array<[number | null | undefined, number | null | undefined]> = [
      [listing.losDiscountMinNights, listing.losDiscountPercent],
      [listing.losDiscount2MinNights, listing.losDiscount2Percent],
    ];
    for (const [minNights, pct] of pairs) {
      if (
        typeof minNights !== "number" ||
        typeof pct !== "number" ||
        !Number.isFinite(minNights) ||
        !Number.isFinite(pct) ||
        minNights <= 0 ||
        pct <= 0 ||
        pct >= 80
      ) {
        continue;
      }
      const roundedPct = Math.round(pct);
      if (minNights <= 14) {
        configured14Pct = Math.max(configured14Pct ?? 0, roundedPct);
      }
      if (minNights >= 21 && minNights <= 31) {
        configured30Pct = Math.max(configured30Pct ?? 0, roundedPct);
      }
    }
  }

  const project14DiscountPct = configured14Pct ?? 10;
  const monthly30DiscountPct = Math.min(
    60,
    configured30Pct ?? Math.max(20, project14DiscountPct + 5),
  );

  const weekdayNightly = baseNightlyRate;
  const project14Nightly =
    baseNightlyRate != null
      ? Math.round(baseNightlyRate * (1 - project14DiscountPct / 100))
      : null;
  const project14Total = project14Nightly != null ? project14Nightly * 14 : null;
  const monthly30Nightly =
    baseNightlyRate != null
      ? Math.round(baseNightlyRate * (1 - monthly30DiscountPct / 100))
      : null;
  const monthly30Total = monthly30Nightly != null ? monthly30Nightly * 30 : null;

  let maxWifiSpeedMbps: number | null = null;
  let hasWifi = false;
  let hasParking = false;
  let hasKitchen = false;
  let hasLaundry = false;
  let hasWorkspace = false;
  const seenAmenityTokens = new Set<string>();
  const seenAmenityLabels = new Set<string>();
  const displayAmenities: string[] = [];

  for (const listing of listings) {
    if (
      typeof listing.wifiSpeedMbps === "number" &&
      Number.isFinite(listing.wifiSpeedMbps) &&
      listing.wifiSpeedMbps > 0
    ) {
      maxWifiSpeedMbps = Math.max(maxWifiSpeedMbps ?? 0, Math.round(listing.wifiSpeedMbps));
      hasWifi = true;
    }
    if (listing.hasCoworkingDesk) {
      hasWorkspace = true;
    }
    for (const rawCode of listing.amenityCodes ?? []) {
      if (typeof rawCode !== "string" || !rawCode.trim()) continue;
      const token = normalizeAmenityToken(rawCode);
      if (!token) continue;
      if (amenityCodeMatchesCategory(rawCode, "wifi")) hasWifi = true;
      if (amenityCodeMatchesCategory(rawCode, "parking")) hasParking = true;
      if (amenityCodeMatchesCategory(rawCode, "workspace")) hasWorkspace = true;
      if (token.includes("kitchen")) hasKitchen = true;
      if (token.includes("laundry") || token.includes("washer") || token.includes("washingmachine")) {
        hasLaundry = true;
      }
      if (!seenAmenityTokens.has(token) && displayAmenities.length < 10) {
        const label = formatCorporateAmenityLabel(rawCode);
        const labelKey = label?.toLowerCase();
        if (label && labelKey && !seenAmenityLabels.has(labelKey)) {
          seenAmenityTokens.add(token);
          seenAmenityLabels.add(labelKey);
          displayAmenities.push(label);
        }
      }
    }
  }

  return {
    isLive: baseNightlyRate != null,
    baseNightlyRate,
    highestNightlyRate,
    weekdayNightly,
    project14Nightly,
    project14Total,
    project14DiscountPct,
    monthly30Nightly,
    monthly30Total,
    monthly30DiscountPct,
    maxWifiSpeedMbps,
    isGstRegisteredFromListings: listings.some((l) => Boolean(l.isGstRegistered)),
    amenityFlags: {
      hasWifi,
      hasParking,
      hasKitchen,
      hasLaundry,
      hasWorkspace,
    },
    displayAmenities,
  };
}

export function buildCorporateWhatsAppUrl(baseWhatsAppUrl: string, message: string): string {
  const trimmed = baseWhatsAppUrl.trim();
  if (!trimmed) return "";
  const separator = trimmed.includes("?") ? "&" : "?";
  return `${trimmed}${separator}text=${encodeURIComponent(message)}`;
}

export function buildCorporateMailtoUrl(email: string, subject: string, body: string): string {
  const trimmed = email.trim();
  if (!trimmed) return "";
  return `mailto:${encodeURIComponent(trimmed)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function buildPostalAddressSchema(
  postalAddress?: CorporatePostalAddress | null,
  fallbackLocality?: string | null,
): Record<string, unknown> | undefined {
  const street = postalAddress?.streetAddress?.trim();
  const locality = postalAddress?.addressLocality?.trim() || fallbackLocality?.trim();
  const region = postalAddress?.addressRegion?.trim();
  const postalCode = postalAddress?.postalCode?.trim();
  const country = postalAddress?.addressCountry?.trim() || "IN";

  if (!street && !locality && !region && !postalCode) {
    return undefined;
  }

  return {
    "@type": "PostalAddress",
    ...(street ? { streetAddress: street } : {}),
    ...(locality ? { addressLocality: locality } : {}),
    ...(region ? { addressRegion: region } : {}),
    ...(postalCode ? { postalCode } : {}),
    addressCountry: country,
  };
}

export function buildCorporateStaysJsonLd(input: {
  brandName: string;
  canonicalUrl: string;
  bookingUrl: string;
  locality?: string | null;
  logoUrl?: string;
  telephone?: string | null;
  contactEmail?: string | null;
  postalAddress?: CorporatePostalAddress | null;
  rateSummary: CorporateRateSummary;
}): Record<string, unknown> {
  const { brandName, canonicalUrl, bookingUrl, locality, logoUrl, telephone, contactEmail, postalAddress, rateSummary } = input;
  const address = buildPostalAddressSchema(postalAddress, locality);

  const priceRange =
    rateSummary.baseNightlyRate != null && rateSummary.highestNightlyRate != null
      ? rateSummary.baseNightlyRate === rateSummary.highestNightlyRate
        ? formatInrSchemaAmount(rateSummary.baseNightlyRate)
        : `${formatInrSchemaAmount(rateSummary.baseNightlyRate)} - ${formatInrSchemaAmount(rateSummary.highestNightlyRate)}`
      : undefined;

  const amenityFeature =
    rateSummary.displayAmenities.length > 0
      ? rateSummary.displayAmenities.map((name) => ({
          "@type": "LocationFeatureSpecification",
          name,
          value: true,
        }))
      : undefined;

  const offers: Record<string, unknown>[] = [
    {
      "@type": "Offer",
      name: "Mon-Thu Business Stays (Weekly Rotation)",
      description:
        "Direct net corporate tariff with 0% OTA commission and priority early check-in.",
      ...(rateSummary.weekdayNightly != null
        ? { price: rateSummary.weekdayNightly, priceCurrency: "INR" }
        : {}),
      url: canonicalUrl,
      itemOffered: {
        "@type": "Accommodation",
        name: `${brandName} Mon-Thu Business Stay`,
      },
    },
    {
      "@type": "Offer",
      name: "14-Day Project Stays",
      description:
        "Preferred extended-stay savings with dedicated account support, weekly linen, and daily housekeeping.",
      ...(rateSummary.project14Nightly != null
        ? { price: rateSummary.project14Nightly, priceCurrency: "INR" }
        : {}),
      url: canonicalUrl,
      itemOffered: {
        "@type": "Accommodation",
        name: `${brandName} 14-Day Project Stay`,
      },
    },
    {
      "@type": "Offer",
      name: "30-Day Monthly Relocation Stays",
      description:
        "Lowest monthly corporate tariff with consolidated company billing and zero brokerage or security-deposit lock-in.",
      ...(rateSummary.monthly30Nightly != null
        ? { price: rateSummary.monthly30Nightly, priceCurrency: "INR" }
        : {}),
      url: canonicalUrl,
      itemOffered: {
        "@type": "Accommodation",
        name: `${brandName} 30-Day Monthly Relocation Stay`,
      },
    },
  ];

  const description = locality
    ? `Direct corporate and extended-stay tariffs at ${brandName} in ${locality}. 0% OTA commission, Mon-Thu weekly rotations, 14-day project stays, 30-day monthly relocations, and GSTIN ITC B2B tax invoices.`
    : `Direct corporate and extended-stay tariffs at ${brandName}. 0% OTA commission, Mon-Thu weekly rotations, 14-day project stays, 30-day monthly relocations, and GSTIN ITC B2B tax invoices.`;

  return {
    "@context": "https://schema.org",
    "@type": "LodgingBusiness",
    name: brandName,
    url: canonicalUrl,
    description,
    ...(logoUrl ? { logo: logoUrl } : {}),
    ...(telephone?.trim() ? { telephone: telephone.trim() } : {}),
    ...(contactEmail?.trim() ? { email: contactEmail.trim() } : {}),
    ...(address ? { address } : {}),
    ...(priceRange ? { priceRange } : {}),
    ...(amenityFeature ? { amenityFeature } : {}),
    hasOfferCatalog: {
      "@type": "OfferCatalog",
      name: `${brandName} Corporate & Extended Stay Rate Card`,
      itemListElement: offers,
    },
    potentialAction: {
      "@type": "ReserveAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: bookingUrl,
        actionPlatform: [
          "http://schema.org/DesktopWebPlatform",
          "http://schema.org/MobileWebPlatform",
        ],
      },
      result: {
        "@type": "LodgingReservation",
        name: `Direct corporate booking at ${brandName}`,
      },
    },
  };
}
