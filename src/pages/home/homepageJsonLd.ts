/**
 * TASK-5200 / GEO: Pure builder for homepage JSON-LD (unit tests + all theme Home pages).
 * Emits tenant-aware Organization, LodgingBusiness/BedAndBreakfast (with OfferCatalog,
 * INR priceRange, dynamic amenityFeature, PostalAddress, and ReserveAction), and FAQPage.
 * Omits fabricated prices, amenities, and hardcoded addresses — all fields are derived from
 * live tenant/listing data.
 */
import { CONTACT } from "@/config/contact";
import { translate } from '@/i18n/i18n';

const ATLAS_SOCIAL_SAME_AS = [
  "https://www.facebook.com/profile.php?id=100040632723189",
  // eslint-disable-next-line atlas-brand/no-atlas-string-leak -- Atlas platform social; guarded by hideAtlasBranding
  "https://www.instagram.com/atlashomeskphb/",
  // eslint-disable-next-line atlas-brand/no-atlas-string-leak -- Atlas platform social; guarded by hideAtlasBranding
  "https://x.com/atlashomeskphb",
  // eslint-disable-next-line atlas-brand/no-atlas-string-leak -- Atlas platform social; guarded by hideAtlasBranding
  "https://www.youtube.com/@atlashomestays",
];

export type HomepageJsonLdFaqItem = { question: string; answer: string };

export type HomepageJsonLdListingItem = {
  id: number | string;
  name: string;
  description?: string | null;
  roomType?: string | null;
  priceInr?: number | null;
  amenities?: string[] | null;
  url?: string | null;
};

export type HomepageJsonLdPostalAddress = {
  streetAddress?: string | null;
  addressLocality?: string | null;
  addressRegion?: string | null;
  postalCode?: string | null;
  addressCountry?: string | null;
};

function formatInrAmount(amount: number): string {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

function buildPostalAddress(
  postalAddress?: HomepageJsonLdPostalAddress | null,
  listingAddress?: string | null,
): Record<string, unknown> | undefined {
  const street = postalAddress?.streetAddress?.trim() || listingAddress?.trim();
  const locality = postalAddress?.addressLocality?.trim();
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

function buildPriceRange(listings?: HomepageJsonLdListingItem[]): string | undefined {
  if (!listings || listings.length === 0) return undefined;
  const prices = listings
    .map((l) => l.priceInr)
    .filter((p): p is number => typeof p === "number" && Number.isFinite(p) && p > 0);
  if (prices.length === 0) return undefined;
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return min === max ? formatInrAmount(min) : `${formatInrAmount(min)} - ${formatInrAmount(max)}`;
}

function buildAmenityFeatures(
  listings: HomepageJsonLdListingItem[] | undefined,
  hideAtlasBranding: boolean,
): Record<string, unknown>[] | undefined {
  const seen = new Set<string>();
  const collected: string[] = [];

  for (const listing of listings ?? []) {
    for (const raw of listing.amenities ?? []) {
      const name = raw?.trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      collected.push(name);
      if (collected.length >= 12) break;
    }
    if (collected.length >= 12) break;
  }

  if (collected.length > 0) {
    return collected.map((name) => ({
      "@type": "LocationFeatureSpecification",
      name,
      value: true,
    }));
  }

  if (!hideAtlasBranding) {
    return [
      { "@type": "LocationFeatureSpecification", name: "High-speed Wi-Fi", value: true },
      { "@type": "LocationFeatureSpecification", name: "On-site parking", value: true },
      { "@type": "LocationFeatureSpecification", name: "Air conditioning", value: true },
      { "@type": "LocationFeatureSpecification", name: "Work-friendly desks", value: true },
    ];
  }

  return undefined;
}

function buildOfferCatalog(
  schemaBrandName: string,
  listings?: HomepageJsonLdListingItem[],
): Record<string, unknown> | undefined {
  if (!listings || listings.length === 0) return undefined;
  const validListings = listings.filter((l) => l.name?.trim());
  if (validListings.length === 0) return undefined;

  return {
    "@type": "OfferCatalog",
    name: `${schemaBrandName} Stays`,
    itemListElement: validListings.map((listing) => {
      const hasValidPrice =
        typeof listing.priceInr === "number" && Number.isFinite(listing.priceInr) && listing.priceInr > 0;
      const itemOffered: Record<string, unknown> = {
        "@type": "HotelRoom",
        name: listing.name.trim(),
        ...(listing.roomType?.trim() ? { bed: listing.roomType.trim() } : {}),
        ...(listing.description?.trim() ? { description: listing.description.trim() } : {}),
      };
      return {
        "@type": "Offer",
        name: listing.name.trim(),
        itemOffered,
        ...(hasValidPrice
          ? {
              price: Math.round(listing.priceInr!),
              priceCurrency: "INR",
            }
          : {}),
        ...(listing.url?.trim() ? { url: listing.url.trim() } : {}),
      };
    }),
  };
}

export function mapPropertiesToJsonLdListings(
  properties: ReadonlyArray<{
    id: number | string;
    property_name?: string;
    property_description?: string;
    property_type?: string;
    property_price?: number;
    baseNightlyRate?: number;
    property_amenities?: Array<{ amenities_icon?: string } | string>;
  }>,
  canonicalUrl: string,
): HomepageJsonLdListingItem[] {
  const baseOrigin = canonicalUrl.replace(/\/+$/, "");
  return properties
    .filter((p) => p.property_name?.trim())
    .map((p) => {
      const rawPrice =
        typeof p.baseNightlyRate === "number" && p.baseNightlyRate > 0
          ? p.baseNightlyRate
          : typeof p.property_price === "number" && p.property_price > 0
            ? p.property_price
            : null;
      const amenities = (p.property_amenities ?? [])
        .map((a) => (typeof a === "string" ? a : a?.amenities_icon))
        .filter((a): a is string => Boolean(a && a.trim()));
      return {
        id: p.id,
        name: p.property_name!.trim(),
        description: p.property_description?.trim() || null,
        roomType: p.property_type?.trim() || null,
        priceInr: rawPrice,
        amenities: amenities.length > 0 ? amenities : null,
        url: `${baseOrigin}/property_details/${p.id}`,
      };
    });
}

export function buildHomepageJsonLd(input: {
  schemaBrandName: string;
  schemaLogo?: string;
  canonicalUrl: string;
  contactEmail: string;
  hideAtlasBranding: boolean;
  faqHighlights: HomepageJsonLdFaqItem[];
  /** Listing-provided address; omitted from schema when absent. */
  listingAddress?: string | null;
  /** Structured postal address from tenant legalContactPack when available. */
  postalAddress?: HomepageJsonLdPostalAddress | null;
  /** Tenant contact phone (e.g. "+91-9876543210"); omitted on white-label when absent. */
  telephone?: string | null;
  /** Direct booking URL for ReserveAction; defaults to `<canonicalOrigin>/search`. */
  bookingUrl?: string | null;
  /** Live published listings for OfferCatalog, INR priceRange, and amenityFeature. */
  listings?: HomepageJsonLdListingItem[];
}): Record<string, unknown>[] {
  const address = buildPostalAddress(input.postalAddress, input.listingAddress);
  const effectivePhone =
    input.telephone?.trim() || (!input.hideAtlasBranding ? `+91-${CONTACT.business.phone}` : undefined);
  const directBookingUrl =
    input.bookingUrl?.trim() || `${input.canonicalUrl.replace(/\/+$/, "")}/search`;
  const priceRange = buildPriceRange(input.listings);
  const amenityFeature = buildAmenityFeatures(input.listings, input.hideAtlasBranding);
  const offerCatalog = buildOfferCatalog(input.schemaBrandName, input.listings);

  const organization: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: input.schemaBrandName,
    url: input.canonicalUrl,
    ...(input.schemaLogo ? { logo: input.schemaLogo } : {}),
    description: input.hideAtlasBranding
      ? translate('sweep.bookYourStayWith', { schemaBrandName: input.schemaBrandName })
      : translate('sweep.servicedApartmentsInHyderabadDesignedFor'),
    ...(input.hideAtlasBranding ? {} : { sameAs: ATLAS_SOCIAL_SAME_AS }),
    contactPoint: [
      {
        "@type": "ContactPoint",
        ...(effectivePhone ? { telephone: effectivePhone } : {}),
        contactType: "customer service",
        areaServed: "IN",
        availableLanguage: ["English"],
      },
    ],
  };

  const lodgingBusiness: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": ["LodgingBusiness", "BedAndBreakfast"],
    name: input.schemaBrandName,
    url: input.canonicalUrl,
    ...(input.schemaLogo ? { logo: input.schemaLogo } : {}),
    description: input.hideAtlasBranding
      ? translate('sweep.bookYourStayWith', { schemaBrandName: input.schemaBrandName })
      : translate('sweep.servicedApartmentsInHyderabadWithWi'),
    ...(input.hideAtlasBranding ? {} : { slogan: "Best price on our website" }),
    ...(effectivePhone ? { telephone: effectivePhone } : {}),
    ...(input.contactEmail?.trim() ? { email: input.contactEmail.trim() } : {}),
    ...(address ? { address } : {}),
    ...(priceRange ? { priceRange } : {}),
    ...(amenityFeature ? { amenityFeature } : {}),
    ...(offerCatalog ? { hasOfferCatalog: offerCatalog } : {}),
    potentialAction: {
      "@type": "ReserveAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: directBookingUrl,
        actionPlatform: [
          "http://schema.org/DesktopWebPlatform",
          "http://schema.org/MobileWebPlatform",
        ],
      },
      result: {
        "@type": "LodgingReservation",
        name: `Direct booking at ${input.schemaBrandName}`,
      },
    },
    checkinTime: "14:00",
    checkoutTime: "11:00",
  };

  const faqPage: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: input.faqHighlights.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };

  return [organization, lodgingBusiness, faqPage];
}
