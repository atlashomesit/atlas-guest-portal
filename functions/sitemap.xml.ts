import { resolveTenantSlugFromDomain } from "./_lib/tenantSlug";
import { isAtlasDirectBookingHost, isMarketplaceHost } from "./_lib/tenantSiteMeta";
import { isNoindexHost } from "./_lib/noindexHosts";
import { textMatchesCityKeywords } from "./_lib/cityKeywordMatch";
import { buildHomeUnitPath, getPropertySlug } from "../src/utils/navigation";
import goaCityContent from "../src/content/cities/goa.json";
import coorgCityContent from "../src/content/cities/coorg.json";
import hyderabadCityContent from "../src/content/cities/hyderabad.json";
import manaliCityContent from "../src/content/cities/manali.json";
// MKT-014: city landing pages for the four cities with live marketplace supply (1 listing per
// city on 2026-10-02). Keywords are pulled from the same JSON the CityLandingPage component
// reads, so a sitemap drop and a city-page render can never disagree on which slug a listing
// matches.
import bengaluruCityContent from "../src/content/cities/bengaluru.json";
import gurugramCityContent from "../src/content/cities/gurugram.json";
import nashikCityContent from "../src/content/cities/nashik.json";
import guwahatiCityContent from "../src/content/cities/guwahati.json";
import jalandharCityContent from "../src/content/cities/jalandhar.json";

interface Env {
  ATLAS_API_BASE_URL?: string;
  ATLAS_TENANT_KEY?: string;
  /** TASK-7207: must match Worker `ATLAS_WORKER_PROXY_SECRET` to trust X-Forwarded-Host. */
  ATLAS_WORKER_PROXY_SECRET?: string;
}

// TASK-4414: city landing pages for SEO acquisition (Atlas marketplace surfaces only — TASK-7194).
// MKT-014 / MKT-017: added bengaluru, gurugram, nashik, guwahati, jalandhar — see the matching
// CityLandingPage.tsx registration in src/App.tsx and the per-city JSON content under
// src/content/cities/. A sitemap drop and a city-page render both pull from these same JSONs, so
// they cannot disagree.
const CITY_LANDING_SLUGS = [
  "goa",
  "coorg",
  "hyderabad",
  "manali",
  "bengaluru",
  "gurugram",
  "nashik",
  "guwahati",
  "jalandhar",
] as const;

/**
 * MKT-006: keyword lists a marketplace listing must match to count as supply for a given city
 * landing page — imported directly from `src/content/cities/<slug>.json` (the same
 * `listingKeywords` MKT-004's `CityLandingPage.tsx` matches against) rather than duplicated as
 * literals here. Atlas-brand-specific neighbourhood terms (KPHB, Kukatpally, Jubilee Hills) are
 * banned as raw string literals in `.ts`/`.tsx` source by the `no-atlas-string-leak` ESLint rule
 * (RA-006) precisely because this bundle ships to every tenant; importing the JSON (exempt from
 * that rule, and the actual source of truth) avoids reintroducing the leak risk while staying in
 * sync with MKT-004 automatically.
 */
const CITY_LANDING_KEYWORDS: Record<(typeof CITY_LANDING_SLUGS)[number], string[]> = {
  goa: goaCityContent.listingKeywords,
  coorg: coorgCityContent.listingKeywords,
  hyderabad: hyderabadCityContent.listingKeywords,
  manali: manaliCityContent.listingKeywords,
  bengaluru: bengaluruCityContent.listingKeywords,
  gurugram: gurugramCityContent.listingKeywords,
  nashik: nashikCityContent.listingKeywords,
  guwahati: guwahatiCityContent.listingKeywords,
  jalandhar: jalandharCityContent.listingKeywords,
};

const ATLAS_CITY_PATHS = CITY_LANDING_SLUGS.map((slug) => `/homestays-in-${slug}`);

/**
 * MKT-040: the `/destinations` city directory hub (MKT-034, `src/pages/DestinationsPage.tsx`). Like the city guides it links to it is
 * Atlas marketplace content: the page sends a white-label tenant domain home, so it is advertised on Atlas hosts only and never in
 * `SHARED_SITEMAP_PATHS`. It is a static page that does not depend on listing supply, so (unlike the city guides) it is listed even
 * when the supply lookup fails. `/explore` is an alias of it and is deliberately not listed (one canonical URL per page).
 */
const ATLAS_HUB_PATHS = ["/destinations"];

/**
 * MKT-006: cross-tenant `GET /marketplace/listings` row shape this function needs
 * (`MarketplaceListingDto`).
 */
export type SitemapMarketplaceListingRow = {
  id: number;
  tenantSlug: string;
  title: string;
  city?: string | null;
  slug?: string;
};

/** MKT-006: which `CITY_LANDING_SLUGS` entries have at least one matching marketplace listing. */
export function citySlugsWithMarketplaceSupply(
  listings: SitemapMarketplaceListingRow[],
): Array<(typeof CITY_LANDING_SLUGS)[number]> {
  return CITY_LANDING_SLUGS.filter((slug) =>
    listings.some((l) => textMatchesCityKeywords({ city: l.city, title: l.title }, CITY_LANDING_KEYWORDS[slug])),
  );
}

/**
 * MKT-006: one paged pass over `GET /marketplace/listings`, no per-listing calls — mirrors
 * `CityLandingPage.tsx`'s `fetchAllMarketplaceListings` (MKT-004).
 */
export async function fetchAllMarketplaceListings(
  apiBase: string,
  fetchImpl: typeof fetch = fetch,
): Promise<SitemapMarketplaceListingRow[]> {
  const out: SitemapMarketplaceListingRow[] = [];
  const pageSize = 50;
  let page = 1;
  let total = Infinity;
  while (out.length < total) {
    const res = await fetchImpl(
      `${apiBase}/marketplace/listings?page=${page}&pageSize=${pageSize}`,
      { headers: { Accept: "application/json" } },
    );
    if (!res.ok) break;
    const data = (await res.json()) as { items?: SitemapMarketplaceListingRow[]; total?: number };
    const items = Array.isArray(data.items) ? data.items : [];
    out.push(...items);
    total = typeof data.total === "number" ? data.total : out.length;
    if (items.length === 0) break;
    page += 1;
  }
  return out;
}

/**
 * MKT-006: canonical URL path for a marketplace (cross-tenant) listing — the SAME shape
 * `MarketplaceHomepage.tsx`'s `marketplaceListingPath` links to and the listing detail page
 * declares as its own canonical (`?tenant=` tells the detail page which tenant's listing to
 * resolve on the shared marketplace host).
 *
 * MKT-010: the property slug MUST match the marketplace card's link exactly. The card uses
 * `getPropertySlug({ property_name: item.title })` and `buildHomeUnitPath(...)` from
 * `src/utils/navigation.ts`. We import and call the same helpers here rather than re-implement
 * them — `listingPathSlug` (used by per-tenant sitemaps below) was over-preferring the API's
 * `slug` field, which `/marketplace/listings` sets to `String(id)` on 28/28 rows today, so
 * every sitemap `/homes/` URL resolved to a soft-404.
 */
export function marketplaceListingPath(
  listing: SitemapMarketplaceListingRow,
  _opts: { allowAtlasHomesFallback: boolean },
): string {
  const propertySlug = getPropertySlug({ property_name: listing.title });
  const base = buildHomeUnitPath(propertySlug, listing.id);
  return `${base}?tenant=${encodeURIComponent(listing.tenantSlug)}`;
}

const SHARED_CORE_PATHS = [
  "/",
  "/amenities",
  "/location",
  "/gallery",
  "/offers",
  "/corporate-stays",
  "/blog",
  "/blog/guest-guides",
  "/blog/hospitality-tech",
  "/policies",
  "/contact",
  "/about",
  "/faq",
  "/terms",
];

const CORE_PATHS = [...SHARED_CORE_PATHS, ...ATLAS_HUB_PATHS, ...ATLAS_CITY_PATHS];

/** Paths every tenant sitemap includes (no Atlas SEO city guides). */
export const SHARED_SITEMAP_PATHS = SHARED_CORE_PATHS;

/** Full marketplace sitemap paths (includes Atlas city landing pages). */
export const SITEMAP_PATHS = CORE_PATHS;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function buildSitemapXml(baseUrl: string, paths: string[]): string {
  const normalizedBase = baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;

  const urlEntries = paths.map((path) => {
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    return `  <url><loc>${escapeXml(`${normalizedBase}${normalizedPath}`)}</loc></url>`;
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urlEntries,
    "</urlset>",
  ].join("\n");
}

function slugify(value: string): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * TASK-7430: listing path slug for sitemap — never invent "atlas-homes" for a non-Atlas host.
 * Prefer API-provided slug fields, then property/listing name, then home-{id}.
 */
/**
 * TASK-102424: sitemap must list only published, active, public-facing pages.
 * The generator used to emit every `/listings/public` row with a numeric id, so
 * deleted/unpublished drafts leaked in as 404 crawl errors. Drop rows carrying an
 * explicit unpublished/inactive/deleted signal; rows without any status fields
 * (the API's normal published shape) still pass.
 */
export function isSitemapEligibleListing(raw: unknown): boolean {
  const l = (raw ?? {}) as Record<string, unknown>;
  if (l.isPublished === false || l.isActive === false || l.isDeleted === true) return false;
  const status = String(l.status ?? l.state ?? '').trim().toLowerCase();
  if (status && ['draft', 'unpublished', 'inactive', 'deleted', 'archived'].includes(status)) {
    return false;
  }
  return true;
}

export function listingPathSlug(
  listing: {
    id?: unknown;
    propertySlug?: unknown;
    property_slug?: unknown;
    slug?: unknown;
    propertyName?: unknown;
    name?: unknown;
  },
  opts: { allowAtlasHomesFallback: boolean },
): string {
  const id = Number(listing?.id);
  const idFallback = Number.isFinite(id) && id > 0 ? `home-${id}` : "home";
  const fromApi =
    slugify(String(listing?.propertySlug ?? "")) ||
    slugify(String(listing?.property_slug ?? "")) ||
    slugify(String(listing?.slug ?? "")) ||
    slugify(String(listing?.propertyName ?? listing?.name ?? ""));
  if (fromApi) {
    // Guard: do not emit marketplace "atlas-homes" on a white-label / non-Atlas host.
    if (!opts.allowAtlasHomesFallback && fromApi === "atlas-homes") {
      return idFallback;
    }
    return fromApi;
  }
  if (opts.allowAtlasHomesFallback) {
    return "atlas-homes";
  }
  return idFallback;
}

/** Resolve which X-Tenant-Slug to use for the listings/public fetch (Host-first). */
export async function resolveSitemapTenantSlug(
  host: string,
  apiBase: string,
  envTenantKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ tenantSlug: string | null; allowAtlasHomesFallback: boolean }> {
  const hostname = (host ?? "").trim().toLowerCase();
  const isAtlasHost =
    isMarketplaceHost(hostname) ||
    isAtlasDirectBookingHost(hostname) ||
    hostname.endsWith(".localhost");

  if (isMarketplaceHost(hostname)) {
    return { tenantSlug: null, allowAtlasHomesFallback: true };
  }
  if (isAtlasHost) {
    return { tenantSlug: envTenantKey || "atlas", allowAtlasHomesFallback: true };
  }

  // Tenant subdomain / custom domain — Host-derived slug via from-domain (never rely only on ATLAS_TENANT_KEY).
  const fromDomain = apiBase
    ? await resolveTenantSlugFromDomain(apiBase, hostname, fetchImpl)
    : null;
  const tenantSlug = fromDomain || envTenantKey || null;
  // Never allow atlas-homes paths for a resolved non-atlas tenant (or unknown host).
  const allowAtlasHomesFallback = tenantSlug === "atlas";
  return { tenantSlug, allowAtlasHomesFallback };
}

const VALID_HOSTNAME_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

/**
 * GUEST-203: Sanitize a Host / X-Forwarded-Host header value against host-header injection.
 * Takes the first comma-separated entry, strips an optional valid `:port`, and enforces a
 * strict RFC 1123 hostname (rejecting slashes, `@`, query/fragment chars, angle brackets, etc.).
 */
export function sanitizeSitemapHost(raw: string | null | undefined): string {
  const first = (raw ?? "").split(",")[0]?.trim().toLowerCase() ?? "";
  if (!first || /\s|[/?#@\\<>"'`]/.test(first)) return "";
  const colonIdx = first.indexOf(":");
  let hostname = first;
  if (colonIdx !== -1) {
    const portPart = first.slice(colonIdx + 1);
    if (!/^\d{1,5}$/.test(portPart)) return "";
    hostname = first.slice(0, colonIdx);
  }
  if (!hostname || hostname.length > 253 || !VALID_HOSTNAME_RE.test(hostname)) {
    return "";
  }
  return hostname;
}

export const onRequestGet = async ({ request, env }: { request: Request; env?: Env }) => {
  const url = new URL(request.url);
  const runtimeEnv = env ?? {};
  const apiBase = (runtimeEnv.ATLAS_API_BASE_URL ?? "").trim().replace(/\/+$/, "");
  const envTenantKey = (runtimeEnv.ATLAS_TENANT_KEY ?? "").trim();

  // TASK-7170 + TASK-7207 + GUEST-203: trust X-Forwarded-Host / Host only with Worker proxy provenance,
  // sanitize strictly against host-header injection, and derive the sitemap <loc> origin from the
  // resolved public host (`https://${host}`) rather than the proxied `*.pages.dev` url.origin.
  const isWorkerProxiedOrigin = url.hostname.toLowerCase().endsWith(".pages.dev");
  const configuredSecret = (runtimeEnv.ATLAS_WORKER_PROXY_SECRET ?? "").trim();
  const presentedSecret = (request.headers.get("x-atlas-worker-proxy") ?? "").trim();
  const proxyProvenanceOk =
    isWorkerProxiedOrigin &&
    configuredSecret.length > 0 &&
    presentedSecret.length > 0 &&
    constantTimeEqual(presentedSecret, configuredSecret);
  const headerHost = sanitizeSitemapHost(request.headers.get("host"));
  const forwardedHost = proxyProvenanceOk
    ? sanitizeSitemapHost(request.headers.get("x-forwarded-host")) ||
      (headerHost && !headerHost.endsWith(".pages.dev") ? headerHost : "")
    : "";
  const urlHost = sanitizeSitemapHost(url.hostname) || url.hostname.toLowerCase();
  const host = forwardedHost || urlHost;
  const origin = forwardedHost
    ? `https://${forwardedHost}`
    : url.protocol === "http:"
      ? url.origin
      : `https://${host}`;

  const { tenantSlug, allowAtlasHomesFallback } = await resolveSitemapTenantSlug(
    host,
    apiBase,
    envTenantKey,
  );

  const isAtlasHost =
    isMarketplaceHost(host) ||
    isAtlasDirectBookingHost(host) ||
    host.endsWith(".localhost");

  const listingPaths: string[] = [];
  // MKT-006: resolveSitemapTenantSlug returns tenantSlug: null for the marketplace host, which
  // previously skipped listing enumeration entirely (0 of 27 cross-tenant listings ever reached
  // this sitemap). The marketplace has no single tenant to scope by — enumerate every listing via
  // the cross-tenant GET /marketplace/listings instead, one paged pass, no per-listing calls.
  let cityPaths = ATLAS_CITY_PATHS;
  if (isMarketplaceHost(host)) {
    if (apiBase) {
      try {
        const rows = await fetchAllMarketplaceListings(apiBase, fetch);
        for (const row of rows) {
          if (!Number.isFinite(row.id) || row.id <= 0 || !row.tenantSlug) continue;
          if (!isSitemapEligibleListing(row)) continue;
          listingPaths.push(marketplaceListingPath(row, { allowAtlasHomesFallback: true }));
        }
        // A homestays-in-<city> URL is offered only when the marketplace actually has supply
        // there — otherwise it is a guaranteed-empty page handed to a crawler (Coorg/Manali today).
        const suppliedSlugs = citySlugsWithMarketplaceSupply(rows);
        cityPaths = suppliedSlugs.map((slug) => `/homestays-in-${slug}`);
      } catch {
        // sitemap still works with core paths only; no city landing pages advertised either,
        // since supply is unknown rather than confirmed zero.
        cityPaths = [];
      }
    } else {
      cityPaths = [];
    }
  }

  // TASK-7194: omit /homestays-in-* from white-label tenant sitemaps.
  const corePaths = isMarketplaceHost(host)
    ? [...SHARED_CORE_PATHS, ...ATLAS_HUB_PATHS, ...cityPaths]
    : isAtlasHost
      ? CORE_PATHS
      : SHARED_CORE_PATHS;

  // An internal-tenant demo host publishes core paths only — never its seeded listings. Enumerating
  // them here would hand every non-JS crawler a full index of fabricated Atlas inventory and prices,
  // which is precisely what the JS-only noindex meta tag (TASK-4386) cannot prevent.
  if (!isMarketplaceHost(host) && apiBase && tenantSlug && !isNoindexHost(host)) {
    const tenantHeaders = {
      Accept: "application/json",
      "X-Tenant-Slug": tenantSlug,
    };

    const listingsTask = (async (): Promise<string[]> => {
      try {
        const res = await fetch(`${apiBase}/listings/public`, { headers: tenantHeaders });
        if (!res.ok) return [];
        const list = (await res.json()) as unknown[];
        if (!Array.isArray(list)) return [];
        const out: string[] = [];
        for (const raw of list) {
          const l = raw as Record<string, unknown>;
          const id = Number(l?.id);
          if (!Number.isFinite(id) || id <= 0) continue;
          if (!isSitemapEligibleListing(l)) continue;
          const propertySlug = listingPathSlug(l, { allowAtlasHomesFallback });
          out.push(`/homes/${propertySlug}/${id}`);
        }
        return out;
      } catch {
        // sitemap still works with core paths only
        return [];
      }
    })();

    // BNB-115: expose /gift-certificates in sitemap only when online sales are enabled for this host.
    const giftCertTask = (async (): Promise<boolean> => {
      try {
        const gcRes = await fetch(
          `${apiBase}/api/public/gift-certificates/config?tenantSlug=${encodeURIComponent(tenantSlug)}`,
          { headers: tenantHeaders },
        );
        if (!gcRes.ok) return false;
        const gcData = (await gcRes.json()) as { onlinePurchaseEnabled?: boolean };
        return gcData?.onlinePurchaseEnabled === true;
      } catch {
        // omit /gift-certificates when config cannot be verified
        return false;
      }
    })();

    const [fetchedListings, giftCertsEnabled] = await Promise.all([listingsTask, giftCertTask]);
    listingPaths.push(...fetchedListings);
    if (giftCertsEnabled) {
      listingPaths.push("/gift-certificates");
    }
  }

  const paths = Array.from(new Set([...corePaths, ...listingPaths]));
  const sitemapXml = buildSitemapXml(origin, paths);

  return new Response(sitemapXml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
};
