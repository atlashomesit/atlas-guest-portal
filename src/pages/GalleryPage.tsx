import { useMemo, useState } from "react";
import SEO from "../components/SEO";
import RoomTaggedPhotoGallery, { type RoomTaggedPhoto } from "../components/gallery/RoomTaggedPhotoGallery";
import { LOGO_URL } from "../config/branding";
import { useTenantListings } from "../hooks/useTenantListings";
import { buildGuestImageSrcSet, filterGuestImageUrls, GUEST_IMAGE_SRCSET_WIDTHS, sanitizeGuestImageUrl, toTransformedGuestImageUrl } from "../utils/guestImageUrl";
import { getTenantBrandName } from "../tenant/displayBrand";
import { getTenantContext } from "../tenant/tenantContext";
import { getTenantOverrides } from "../tenant/tenantOverrides";
import { useTranslation } from '@/hooks/useTranslation';

interface GalleryItem {
  propertyId: number;
  propertyName: string;
  location: string;
  segment: string;
  url: string;
  order: number;
}

export interface GallerySegmentSource {
  accommodationType?: string | null;
  category?: string | null;
  propertyType?: string | null;
  unitType?: string | null;
  propertyName?: string | null;
  property_name?: string | null;
}

function classifySegmentToken(raw: string): string | null {
  const token = raw.trim().toLowerCase();
  if (!token) return null;
  if (token.includes("dorm") || token.includes("hostel")) return "Hostel & Dorms";
  if (token.includes("vacation")) return "Vacation Rentals";
  if (token.includes("villa")) return "Villas";
  if (token.includes("cottage") || token.includes("bungalow") || token.includes("chalet")) return "Cottages";
  if (token.includes("penthouse") || token.includes("suite")) return "Suites & Penthouses";
  if (token.includes("b&b") || token.includes("bnb") || token.includes("guest house") || token.includes("guesthouse") || token.includes("homestay")) {
    return "Homestays & B&Bs";
  }
  if (token.includes("studio")) return "Studios";
  if (
    token.includes("apartment") ||
    token.includes("flat") ||
    token.includes("bhk") ||
    token.includes("loft")
  ) {
    return "Apartments";
  }
  if (token.includes("hotel") || token.includes("room")) return "Rooms";
  return null;
}

/**
 * GUEST-050: Resolves gallery filter segment from real listing/property metadata
 * (`accommodationType`, `category`, `unitType`, or `property_name`) rather than
 * hardcoded numeric DB ID thresholds. When a tenant has fewer than 3 properties,
 * defaults to the property/unit display name so tabs reflect actual homes.
 */
// eslint-disable-next-line react-refresh/only-export-components -- co-located gallery segment helper
export function resolveGallerySegment(
  property: GallerySegmentSource,
  totalPropertiesCount = 0,
): string {
  const unitDisplayName = property.property_name?.trim() || "";
  const canonicalPropertyName = property.propertyName?.trim() || "";

  if (totalPropertiesCount > 0 && totalPropertiesCount < 3) {
    if (unitDisplayName) return unitDisplayName;
    if (canonicalPropertyName) return canonicalPropertyName;
  }

  const explicitTypeCandidates = [
    property.accommodationType,
    property.category,
    property.propertyType,
  ];
  for (const candidate of explicitTypeCandidates) {
    if (typeof candidate === "string" && candidate.trim()) {
      const classified = classifySegmentToken(candidate);
      if (classified) return classified;
      return candidate.trim();
    }
  }

  // Note: `unitType` in useTenantListings defaults to "1bhk" unless "penthouse" is in the name;
  // check the actual listing/property names before falling back to unitType so villas/cottages/rooms
  // are classified accurately.
  for (const nameCandidate of [unitDisplayName, canonicalPropertyName, property.unitType]) {
    if (typeof nameCandidate === "string" && nameCandidate.trim()) {
      const classified = classifySegmentToken(nameCandidate);
      if (classified) return classified;
    }
  }

  return canonicalPropertyName || unitDisplayName || "Homes";
}

const GalleryPage = () => {
  const { t } = useTranslation();
  const { properties } = useTenantListings();
  const tenant = getTenantContext();
  const brandName = getTenantBrandName();
  const tenantOverrides = getTenantOverrides(tenant?.slug);
  const [activeSegment, setActiveSegment] = useState<string>("all");
  const [propertyFilter, setPropertyFilter] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});

  const galleryItems = useMemo(() => {
    return properties.flatMap((property): GalleryItem[] => {
      const rawId = property.id;
      const id = typeof rawId === "string" ? Number(rawId) : rawId;
      if (!Number.isFinite(id)) return [];

      const images = filterGuestImageUrls(property.property_img ?? []);
      const sourceImages =
        images.length > 0
          ? images
          : tenantOverrides.hideLogo
            ? [""]
            : [sanitizeGuestImageUrl(LOGO_URL) ?? ""];

      const name = property.property_name ?? `Listing ${property.listingId ?? id}`;
      const location = property.property_location ?? "";

      return sourceImages.map((url, index) => ({
        propertyId: id,
        propertyName: name,
        location,
        segment: resolveGallerySegment(property as GallerySegmentSource, properties.length),
        url,
        order: index,
      }));
    });
  }, [properties, tenantOverrides.hideLogo]);

  const segments = useMemo(() => {
    const segmentCounts = galleryItems.reduce<Record<string, number>>((acc, item) => {
      acc[item.segment] = (acc[item.segment] ?? 0) + 1;
      return acc;
    }, {});

    return [
      { id: "all", label: t('sweep.allHomes'), count: galleryItems.length },
      ...Object.entries(segmentCounts).map(([id, count]) => ({ id, label: id, count })),
    ];
  }, [galleryItems]);

  const filteredItems = useMemo(() => {
    return galleryItems.filter((item) => {
      const matchesSegment = activeSegment === "all" || item.segment === activeSegment;
      const matchesProperty = propertyFilter === "all" || String(item.propertyId) === propertyFilter;
      const query = searchTerm.trim().toLowerCase();
      const matchesQuery =
        query.length === 0 ||
        item.propertyName.toLowerCase().includes(query) ||
        item.location.toLowerCase().includes(query);

      return matchesSegment && matchesProperty && matchesQuery;
    });
  }, [activeSegment, galleryItems, propertyFilter, searchTerm]);

  const roomTaggedPhotos = useMemo<RoomTaggedPhoto[]>(() => {
    const out: RoomTaggedPhoto[] = [];
    for (const property of properties) {
      const rawPhotos = (property as { photos?: Array<{ id?: string | number; url?: string; caption?: string; roomTag?: string | null; roomLabel?: string | null; roomBedSummary?: string | null; bedSetupLabel?: string | null; sortOrder?: number | null }> }).photos;
      if (!Array.isArray(rawPhotos)) continue;
      const orderedPhotos = [...rawPhotos].sort((a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999));
      for (let i = 0; i < orderedPhotos.length; i++) {
        const p = orderedPhotos[i];
        const roomLabel = (p.roomTag ?? p.roomLabel ?? "").trim();
        const url = p.url ? sanitizeGuestImageUrl(p.url) : null;
        if (!roomLabel || !url) continue;
        out.push({
          id: String(p.id ?? `${property.id}-${i}`),
          url,
          caption: p.caption,
          roomLabel,
          bedSetupLabel: (p.roomBedSummary ?? p.bedSetupLabel ?? undefined) || undefined,
        });
      }
    }
    return out;
  }, [properties]);

  return (
    <div className="px-4 md:px-10 lg:px-20 pt-6 pb-20 sm:py-12 lg:py-20 bg-bg-muted min-h-screen">
      <SEO
        title={`Gallery | ${brandName}`}
        description={`Browse property photos for ${brandName}, grouped by floor and suite type.`}
      />

      <div className="max-w-6xl mx-auto space-y-5 md:space-y-10">
        <div className="space-y-2 md:space-y-3 text-center md:text-left">
          <p className="uppercase tracking-[0.2em] text-primary-dark font-semibold">{brandName}</p>
          <h1 className="text-3xl md:text-4xl font-bold text-text-primary">{t('footer.navGallery')}</h1>
          <p className="text-sm sm:text-base md:text-lg text-text-muted">
            {t('sweep.exploreOurHomesThroughCuratedPhotography')}
          </p>
        </div>

        {roomTaggedPhotos.length > 0 && (
          <div className="bg-bg-surface border border-border-subtle shadow-level1 rounded-2xl p-4 sm:p-6 md:p-8 space-y-4">
            <h2 className="text-xl font-bold text-text-primary">{t('sweep.roomByRoomPhotos')}</h2>
            <RoomTaggedPhotoGallery photos={roomTaggedPhotos} />
          </div>
        )}

        <div className="bg-bg-surface border border-border-subtle shadow-level1 rounded-2xl p-4 sm:p-6 md:p-8 space-y-4 sm:space-y-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex flex-wrap gap-2 sm:gap-3 max-sm:flex-nowrap max-sm:w-0 max-sm:min-w-full max-sm:overflow-x-auto max-sm:overscroll-x-contain max-sm:p-1 max-sm:pr-8 max-sm:[scrollbar-width:none] max-sm:[mask-image:linear-gradient(to_right,black_calc(100%-32px),transparent)]" data-testid="gallery-segment-chips">
              {segments.map((segment) => (
                <button
                  key={segment.id}
                  onClick={() => setActiveSegment(segment.id)}
                  className={`rounded-full border px-3.5 py-2 sm:px-4 sm:py-2.5 max-sm:shrink-0 max-sm:whitespace-nowrap min-h-[44px] text-sm sm:text-base font-semibold transition shadow-sm ${
                    activeSegment === segment.id
                      ? "bg-primary text-[var(--text-on-cta)] border-primary"
                      : "bg-bg-muted text-text-primary border-border-subtle hover:border-primary"
                  }`}
                  aria-pressed={activeSegment === segment.id}
                >
                  {segment.label} <span className={`font-normal ${activeSegment === segment.id ? "text-[var(--text-on-cta)]" : "text-text-muted"}`}>({segment.count})</span>
                </button>
              ))}
            </div>

            <div className="flex flex-col md:flex-row gap-3 w-full md:w-auto">
              <label className="w-full md:w-56">
                <span className="text-sm font-medium text-text-muted">{t('sweep.filterByProperty')}</span>
                <select
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-border-subtle bg-bg-muted px-3 py-2 text-base text-text-primary focus:border-primary focus:outline-none"
                  value={propertyFilter}
                  onChange={(event) => setPropertyFilter(event.target.value)}
                >
                  <option value="all">{t('sweep.allProperties')}</option>
                  {properties
                    .map((property) => {
                      const rawId = property.id;
                      const id = typeof rawId === "string" ? Number(rawId) : rawId;
                      return Number.isFinite(id) ? { property, id: id as number } : null;
                    })
                    .filter((row): row is { property: (typeof properties)[number]; id: number } => row !== null)
                    .map(({ property, id }) => (
                      <option key={`${property.listingId ?? "x"}-${id}`} value={String(id)}>
                        {property.property_name ?? `Room ${id}`}
                      </option>
                    ))}
                </select>
              </label>

              <label className="w-full md:w-64">
                <span className="text-sm font-medium text-text-muted">{t('searchPage.search')}</span>
                <input
                  type="search"
                  placeholder={t('sweep.searchByLocationOrName')}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-border-subtle bg-bg-muted px-3 py-2 text-base text-text-primary focus:border-primary focus:outline-none"
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                />
              </label>
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <div className="text-center py-16 text-text-muted">{t('sweep.noImagesMatchYourFiltersYet')}</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {filteredItems.map((item) => (
                <figure
                  key={`${item.propertyId}-${item.order}`}
                  className="group relative overflow-hidden rounded-xl border border-border-subtle bg-bg-muted shadow-sm"
                >
                  {item.url && !brokenUrls[item.url] ? (
                    <img
                      src={toTransformedGuestImageUrl(item.url, 480) ?? item.url}
                      srcSet={buildGuestImageSrcSet(item.url, GUEST_IMAGE_SRCSET_WIDTHS)}
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      alt={`${item.propertyName} photo ${item.order + 1}`}
                      width={640}
                      height={480}
                      loading="lazy"
                      decoding="async"
                      onError={() =>
                        setBrokenUrls((prev) => (prev[item.url] ? prev : { ...prev, [item.url]: true }))
                      }
                      className="block aspect-[4/3] h-60 w-full object-cover transition duration-300 group-hover:scale-[1.02]"
                    />
                  ) : (
                    <div
                      className="aspect-[4/3] h-60 w-full bg-bg-muted bg-[linear-gradient(135deg,color-mix(in_srgb,var(--border-subtle)_55%,transparent)_0%,color-mix(in_srgb,var(--bg-muted)_92%,transparent)_100%)]"
                      role="img"
                      aria-label={t('sweep.noPhoto', { propertyName: item.propertyName })}
                    />
                  )}
                  <figcaption className="absolute inset-x-0 bottom-0 bg-[color:color-mix(in_srgb,var(--text-primary)_80%,transparent)] text-[var(--text-contrast)] p-3">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <div className="min-w-0">
                        <p className="font-semibold leading-tight truncate">{item.propertyName}</p>
                        <p className="text-xs text-[color-mix(in_srgb,var(--text-contrast)_75%,transparent)] truncate">
                          {item.location} • {item.segment}
                        </p>
                      </div>
                      <span className="shrink-0 text-[0.7rem] font-semibold bg-[color:color-mix(in_srgb,var(--text-contrast)_25%,transparent)] text-[var(--text-contrast)] px-2 py-1 rounded-full">
                        #{item.order + 1}
                      </span>
                    </div>
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default GalleryPage;
