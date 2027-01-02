/**
 * Tenant context for the guest portal.
 * On boot, call resolveFromDomain() first — it calls /tenants/from-domain and sets
 * the tenant slug + brand config without needing X-Tenant-Slug or a known slug.
 * Falls back to validateTenant(slug) if domain resolution fails.
 * The resolved tenant info is stored in-memory and available via getTenantContext().
 */

import { embedSurfaceHeaders, isEmbedSurface } from '@/tenant/embedSurface';
import { getApiHeaders, buildApiUrl } from '@/api/client';
import { hasRuntimeConfig, getRuntimeConfig, isProductionEnvironment } from '@/runtime-config';
import { setDomainResolvedSlug, setMarketplaceMode, isAtlastaysMarketplaceSurface, isAtlastaysTenantSubdomain } from '@/tenant/tenantResolver';
import { applyMarketplaceBrand } from '@/tenant/displayBrand';
import { normalizeHostForDomainLookup } from '@/tenant/normalizeHostForDomainLookup';
import { fetchWithEarly } from '@/boot/earlyFetch';

export interface TenantInfo {
  id?: number;
  /** API `brandName` — short name for UI (e.g. Star Guest House). */
  name: string;
  /** CPO-001: explicit short brand; mirrors `name` when resolved from `/tenants/from-domain`. */
  brandName?: string;
  /** CPO-001: legal-entity line when available (e.g. from `legalContactPack.legalName`). */
  brandNameLong?: string;
  slug: string;
  logoUrl?: string;
  primaryColor?: string;
  tagline?: string;
  faviconUrl?: string;
  /** @deprecated Use primaryColor */
  brandColor?: string;
  isMarketplaceRoot?: boolean;
  category?: string;
  /** TASK-1727: true when the tenant has a valid GSTIN on file. */
  isGstVerified?: boolean;
  /** TASK-10300080: true only when the host is GST-registered and allowed to issue B2B GST invoices (CGST Act §32). */
  canIssueGstInvoice?: boolean;
  /** Optional GST registration status surfaced by public tenant endpoints (e.g. "Registered" | "Unregistered"). */
  gstRegistrationStatus?: string;
  /** Optional top-level host GSTIN if surfaced by public tenant endpoints. */
  gstin?: string;
  /**
   * TASK-102427: host-entered GA4 measurement ID (admin settings → Tenant.GaMeasurementId).
   * Undefined until the host configures it AND atlas-api ships the DTO field — the portal
   * falls back to build-time VITE_GA_MEASUREMENT_ID. Always consumed via
   * sanitizeGaMeasurementId, never injected raw.
   */
  gaMeasurementId?: string;
  /**
   * MKTG-127 / CFB-061: host-configured Meta Pixel ID (10–20 digits), exposed by the server ONLY
   * when both the tenant enabled website-viewer retargeting and Marketing:Roadmap:ViewRetargetingEnabled
   * is on. Always consumed via sanitizeMetaPixelId + hasAcceptedCookies() DPDP gate.
   */
  metaPixelId?: string;
  // ── RA-006: TenantBrandPack payment fields ─────────────────────────────────
  /** Active payment provider type (RAZORPAY, UPI_QR, MANUAL…). Undefined = not configured. */
  paymentProvider?: string;
  /** Merchant name to display on payment screens. Falls back to `name` when unset. */
  displayMerchantName?: string;
  /** UPI Virtual Payment Address — populated for UPI_QR / UPI_DEEPLINK providers. */
  upiVpa?: string;
  /** URL of the merchant's QR code image — populated for UPI_QR provider. */
  upiQrAssetUrl?: string;
  /** Guest-facing payment instructions for UPI or Manual providers. */
  upiInstructions?: string;
  /**
   * How guest checkout completes for this tenant:
   *  - "ONLINE"   — Razorpay / UPI inline checkout
   *  - "MANUAL"   — pay-on-arrival; capture booking, skip payment
   *  - "WHATSAPP" — no provider configured; hand off to host's WhatsApp with prefilled booking details
   *  - "BLOCKED_LIFECYCLE" — tenant is in Blocked lifecycle stage ("not taking bookings right now")
   *  - undefined  — no path to book (no provider, no phone) — show "Bookings opening soon"
   */
  bookingMode?: 'ONLINE' | 'MANUAL' | 'WHATSAPP' | 'BLOCKED_LIFECYCLE';
  /** TASK-10298790 & TASK-10298791: Canonical subscriber lifecycle stage (Trial, TrialEndedNudge, ActivePaid, Blocked, etc.). */
  lifecycleStage?: string;
  /** TASK-10298791: Public website status ("active" | "not_taking_bookings"). */
  websiteStatus?: string;
  /** TASK-10298790: False during 7-day Trial (pay at property only; online guest payments hidden). */
  onlinePaymentsEnabled?: boolean;
  /** TASK-10298791: True when the tenant is Blocked (day 15+) and the public website shows "not taking bookings right now". */
  notTakingBookings?: boolean;
  /** Digits-only WhatsApp number for direct-booking handoff. Always populated when host has a phone. */
  whatsappBookingPhone?: string;
  /** TL-API: Map pin coordinates for the location page, set by the host via the admin portal picker.
   *  Undefined when the host has not configured a location yet — caller falls back to tenantOverrides. */
  mapLocation?: {
    lat: number;
    lng: number;
    zoom?: number;
    markerLabel?: string;
  };
  /** TL-API: Location page content (transport, amenities, landmarks) from admin portal.
   *  Undefined when not configured — caller falls back to tenantOverrides. */
  locationContent?: {
    subtitle?: string;
    transport?: Array<{ title: string; details: string }>;
    nearbyAmenities?: Array<{ title: string; details: string }>;
    landmarks?: Array<{ title: string; details: string }>;
  };
  /**
   * RA-006 §3.5: legal + contact identity used by tenant-aware privacy notices, terms,
   * footer rows, and consent text. Any field can be undefined when the host hasn't filled
   * it in; consumers should pair each read with a brand-neutral fallback.
   */
  legalContactPack?: TenantLegalContactPack;
  /**
   * TASK-4381/4386 / ADR-0068: true when this tenant is an internal (non-customer) tenant —
   * atlas-smoke, atlas-showcase, atlas-sandbox. Pages must render
   * `<meta name="robots" content="noindex, nofollow">` (via `SEO.tsx`'s `robots` prop) while
   * staying fully functional. Undefined/false = normal indexable tenant.
   */
  isInternal?: boolean;
  /**
   * TASK-4903/4904 (ADR-0081 D2/D3): the tenant's resolved layout-theme id (e.g. "classic",
   * "heritage"). Undefined until TASK-4904 lands `TenantFromDomainDto.EffectiveThemeId` —
   * callers must resolve a safe default themselves (see `src/themes/registry.ts`'s
   * `resolveLayoutThemeId()`), never assume this field is present.
   */
  effectiveThemeId?: string;
  /**
   * TASK-4903/4904 (ADR-0081 D5/D6a): the tenant's resolved color-preset id (a
   * `styles/theme.ts` `ThemeName`), or null when no preset is resolved (layout renders its
   * own authored default + `BrandColor` override, D6b). Undefined until TASK-4904 lands
   * `TenantFromDomainDto.EffectiveColorPresetId`.
   */
  effectiveColorPresetId?: string | null;
  /**
   * TASK-4899 (epic `guest-comms-neutral-branding.md` §3.6, backed by TASK-4894's
   * `TenantProfile.GuestCommsBrandingMode` column): `"Neutral"` for every tenant except
   * Atlas's own (`TenantId=1`, `"Platform"`) — governs whether an unconfigured-branding
   * fallback may render an Atlas mark (see `tenant/displayBrand.ts`'s `isNeutralBrandingMode()`).
   * **Undefined today** — as of this task, `GET /tenants/from-domain` does not yet emit this
   * field (verified by reading `TenantsController.GetFromDomain`'s `TenantFromDomainDto`
   * construction; see this task's PR for the exact finding). Every consumer of this field
   * must treat `undefined` as "not Neutral" (today's rendering), never as "assume Neutral" —
   * that is the safe direction until the API ships the field.
   */
  guestCommsBrandingMode?: 'Platform' | 'Neutral';
  /** TASK-1715: Premium search-by-image feature flag from tenant bootstrap API. */
  searchByImageEnabled?: boolean;
  /** GUEST-008: Custom tenant FAQ entries from API. */
  faq?: Array<{ id: string; question: string; answer: string }>;
  /** GUEST-008: Custom cookie consent banner from API. */
  cookieBanner?: {
    title?: string;
    text: string;
    privacyUrl: string;
    privacyLinkLabel?: string;
  };
  /** CLU-038: Multi-room direct website booking toggle and max rooms per booking (2-6). */
  allowMultiRoomBooking?: boolean;
  maxRoomsPerBooking?: number;
  /** BNB-087 / BNB-091: Host-saved website front-page hero, story, custom pages & language settings. */
  heroPhotoUrl?: string;
  websiteWelcomeHeadline?: string;
  websiteWelcomeSubline?: string;
  aboutStory?: string;
  hostName?: string;
  city?: string;
  websiteShowHostPhoto?: boolean;
  websiteHostPhotoUrl?: string;
  websiteAboutPhotoUrls?: string[];
  websitePages?: Array<{ slug: string; title: string; sortOrder: number }>;
  defaultLanguage?: string;
  websiteLanguages?: { enabledLocales: string[]; autoTranslateEnabled: boolean; defaultLocale?: string };
}

/** RA-006 §3.5: legal/contact identity returned by /tenants/from-domain.LegalContactPack. */
export interface TenantLegalContactPack {
  legalName?: string;
  displayName?: string;
  contactEmail?: string;
  contactPhone?: string;
  /** GUEST-008: Owner / escalation contact phone. */
  ownerPhone?: string;
  /** STAY-008-FE: Optional host-designated DPDP Grievance Officer name. */
  grievanceOfficerName?: string;
  registeredAddress?: string;
  city?: string;
  state?: string;
  pincode?: string;
  gstin?: string;
  /** When true, the guest portal renders a small powered-by footer credit for the marketplace operator. */
  showAtlasFooterCredit: boolean;
  /**
   * TASK-4161: True when the tenant was resolved via a custom domain (or branded subdomain)
   * rather than the Atlas default domain set. The guest portal uses this to conditionally render
   * Consumer Protection E-Commerce Rules 2020 disclosures: merchant-of-record name, grievance
   * contact, booking-engine credit, and Razorpay on-behalf-of line.
   */
  isCustomDomain: boolean;
}

let tenantInfo: TenantInfo | null = null;

type TenantResolutionCacheEntry = {
  value?: TenantInfo | null;
  promise: Promise<TenantInfo | null>;
  timestamp: number;
};
const domainResolveCache = new Map<string, TenantResolutionCacheEntry>();

type TenantValidationCacheEntry = {
  value?: TenantInfo;
  promise: Promise<TenantInfo>;
  timestamp: number;
};
const tenantValidateCache = new Map<string, TenantValidationCacheEntry>();

/** TASK-8356: exported parser for legalContactPack — replaces tautological local copy in morDisclosure.test.ts */
export function parseLegalContactPack(data: Record<string, unknown>): TenantLegalContactPack | undefined {
  const pack = data.legalContactPack as Record<string, unknown> | null | undefined;
  if (!pack) return undefined;
  return {
    legalName: typeof pack.legalName === 'string' ? pack.legalName : undefined,
    displayName: typeof pack.displayName === 'string' ? pack.displayName : undefined,
    contactEmail: typeof pack.contactEmail === 'string' ? pack.contactEmail : undefined,
    contactPhone: typeof pack.contactPhone === 'string' ? pack.contactPhone : undefined,
    ownerPhone: typeof pack.ownerPhone === 'string' ? pack.ownerPhone : undefined,
    grievanceOfficerName: typeof pack.grievanceOfficerName === 'string' ? pack.grievanceOfficerName : undefined,
    registeredAddress: typeof pack.registeredAddress === 'string' ? pack.registeredAddress : undefined,
    city: typeof pack.city === 'string' ? pack.city : undefined,
    state: typeof pack.state === 'string' ? pack.state : undefined,
    pincode: typeof pack.pincode === 'string' ? pack.pincode : undefined,
    gstin: typeof pack.gstin === 'string' ? pack.gstin : undefined,
    showAtlasFooterCredit: Boolean(pack.showAtlasFooterCredit),
    isCustomDomain: Boolean(pack.isCustomDomain),
  };
}

/** Test-only: clear resolved tenant info (module state outlives test files under isolate:false). */
export function _resetTenantContextForTests(): void {
  tenantInfo = null;
  domainResolveCache.clear();
  tenantValidateCache.clear();
}

/** Test-only: set resolved tenant info. */
export function _setTenantContextForTests(info: TenantInfo | null): void {
  tenantInfo = info;
}

export function getTenantContext(): TenantInfo | null {
  return tenantInfo;
}

/**
 * Clears the active in-memory tenant branding context without touching resolution caches.
 * Used on shared-origin guest stay/guidebook routes so a host-domain fallback (e.g. Tenant 1)
 * never leaks branding onto another host's room QR or tokenized stay link.
 */
export function clearTenantContext(): void {
  tenantInfo = null;
}

/**
 * TASK-10300080: Single source of truth for whether a host/tenant is GST-registered
 * and permitted to collect buyer GSTIN / offer B2B GST tax invoices (CGST Act §32).
 *
 * Precedence:
 *  1. Missing tenant or marketplace root -> false (marketplace is never a host GST issuer).
 *  2. Explicit boolean `canIssueGstInvoice` from API -> authoritative.
 *  3. Explicit `gstRegistrationStatus === 'Unregistered'` (case-insensitive) -> false.
 *  4. Non-empty `gstin` or `legalContactPack.gstin` -> true.
 *  5. Default -> false (fail-closed for GSTIN-less hosts).
 */
export function canTenantIssueGstInvoice(tenant: TenantInfo | null | undefined): boolean {
  if (!tenant || tenant.isMarketplaceRoot === true) return false;
  if (typeof tenant.canIssueGstInvoice === 'boolean') return tenant.canIssueGstInvoice;
  const regStatus = (tenant.gstRegistrationStatus ?? '').trim().toLowerCase();
  if (regStatus === 'unregistered') return false;
  const rawGstin = (tenant.gstin ?? tenant.legalContactPack?.gstin ?? '').trim();
  return rawGstin.length > 0;
}

/** TASK-4386: site-wide robots directive for internal tenants (ADR-0068).
 *  TASK-7866: also noindex non-production environments (qa, dev) to prevent
 *  Google from indexing duplicate listing content that competes with production.
 *  TASK-7866 fix (prod-environment-indexing, 2026-09-17): "is production" is decided by
 *  isProductionEnvironment() (@/runtime-config) — every real prod host reports environment
 *  "prod", not "production", and the old `env !== 'production'` check missed it, injecting
 *  noindex on every production tenant page. See that helper's header for the full root cause.
 */
export function getInternalTenantRobots(): string | undefined {
  if (tenantInfo?.isInternal) return 'noindex, nofollow';
  // TASK-7866: non-production environments must not be indexed — qa advertises 267
  // URLs of real listing data with self-canonical, which would compete with production.
  if (hasRuntimeConfig()) {
    const env = getRuntimeConfig().environment;
    if (!isProductionEnvironment(env)) return 'noindex, nofollow';
  }
  return undefined;
}

/**
 * Boot-time tenant resolution via domain.
 * Calls GET /tenants/from-domain?domain=<hostname> — no auth, no X-Tenant-Slug needed.
 * On success: stores tenant info + sets the resolved slug for all subsequent API calls.
 * On failure (404 / network error): returns null — caller should fall back to validateTenant().
 */
/**
 * TASK-2642: thrown by resolveFromDomain when the host resolves to a real tenant slug whose
 * branded subdomain is NOT activated (no WEBSITE add-on). Boot catches this to render a
 * brand-neutral "site not set up" page instead of falling back to the Atlas-branded default.
 */
export class SubdomainNotActivatedError extends Error {
  /** True when the host is a real, previously-live tenant that is blocked (not taking bookings). */
  readonly notTakingBookings: boolean;
  constructor(notTakingBookings = false) {
    super('SUBDOMAIN_NOT_ACTIVATED');
    this.name = 'SubdomainNotActivatedError';
    this.notTakingBookings = notTakingBookings;
  }
}

/**
 * Thrown by resolveFromDomain when the API says no tenant owns a `<label>.atlastays.com` host (e.g. a misspelled
 * slug). Boot must stop there: the runtime-config `tenantKey` is the platform tenant, so falling back to it
 * showed another tenant's rooms.
 */
export class UnknownSubdomainError extends Error {
  constructor() {
    super('UNKNOWN_SUBDOMAIN');
    this.name = 'UnknownSubdomainError';
  }
}

/** Reads the from-domain 404 body: blocker NOT_TAKING_BOOKINGS_RIGHT_NOW or notTakingBookings === true. */
export function isNotTakingBookingsBody(body: { blocker?: unknown; notTakingBookings?: unknown } | null | undefined): boolean {
  return body?.blocker === 'NOT_TAKING_BOOKINGS_RIGHT_NOW' || body?.notTakingBookings === true;
}

export async function resolveFromDomain(apiBaseUrl: string, domain: string): Promise<TenantInfo | null> {
  const lookupDomain = normalizeHostForDomainLookup(domain);
  const normalizedBase = apiBaseUrl.trim().replace(/\/+$/, '').toLowerCase();
  const cacheKey = `${normalizedBase}::${lookupDomain}`;
  const now = Date.now();
  const cached = domainResolveCache.get(cacheKey);
  if (cached && now - cached.timestamp < 5 * 60 * 1000) {
    if (cached.value !== undefined) {
      if (cached.value) {
        tenantInfo = cached.value;
      }
      return cached.value;
    }
    return cached.promise;
  }

  let resolveOuter!: (v: TenantInfo | null) => void;
  let rejectOuter!: (err: unknown) => void;
  const dedupedPromise = new Promise<TenantInfo | null>((res, rej) => {
    resolveOuter = res;
    rejectOuter = rej;
  });
  // Register synchronously before awaiting so any concurrent/retry caller shares the single in-flight fetch.
  domainResolveCache.set(cacheKey, { promise: dedupedPromise, timestamp: now });

  void (async (): Promise<TenantInfo | null> => {
    try {
      // Dev + browser: same-origin /tenants is proxied by Vite — avoids CORS failures on
      // *.localhost whitelabel hosts (e2e-wa-only.localhost) that would fall back to tenantKey.
      const url =
        import.meta.env.DEV && typeof window !== 'undefined'
          ? `/tenants/from-domain?domain=${encodeURIComponent(lookupDomain)}`
          : `${apiBaseUrl.trim().replace(/\/+$/, '')}/tenants/from-domain?domain=${encodeURIComponent(lookupDomain)}`;
      // TASK-10299465: public/boot-prefetch.js starts this exact request while the scripts download; take it when it is there.
      const res = await (isEmbedSurface() ? fetchWithEarly(url, { headers: embedSurfaceHeaders() }) : fetchWithEarly(url)); // No auth headers — this is the bootstrap endpoint

      if (!res.ok) {
        // TASK-2642: a 404 SUBDOMAIN_NOT_ACTIVATED means the slug is a real tenant that hasn't bought
        // the WEBSITE add-on. Surface it distinctly so boot does NOT fall back to validateTenant()
        // (which would render Atlas branding on a stranger's branded subdomain).
        if (res.status === 404) {
          try {
            const body = await res.json();
            if (body?.error === 'SUBDOMAIN_NOT_ACTIVATED') {
              throw new SubdomainNotActivatedError(isNotTakingBookingsBody(body));
            }
            // G2 journey 26 (TASK-101721): a real host that is suspended (IsActive=false) answers TENANT_SUSPENDED. It gets the same plain
            // "not taking bookings" notice, never the fallback site (which carried another brand, its contact address and its listings).
            if (body?.error === 'TENANT_SUSPENDED') {
              throw new SubdomainNotActivatedError(true);
            }
            // Only this exact answer is definitive. Any other 404 body, 5xx or network error stays on the fallback path.
            if (body?.error === 'Tenant not found for domain.' && isAtlastaysTenantSubdomain(lookupDomain)) {
              throw new UnknownSubdomainError();
            }
          } catch (bodyErr) {
            if (bodyErr instanceof SubdomainNotActivatedError || bodyErr instanceof UnknownSubdomainError) throw bodyErr;
            // Non-JSON body / parse failure → fall through to the null return below.
          }
        }
        if (import.meta.env.DEV) {
          console.warn('[tenantContext] resolveFromDomain non-OK response', {
            domain,
            status: res.status,
            url,
          });
        }
        const entry = domainResolveCache.get(cacheKey);
        if (entry) entry.value = null;
        return null;
      }

      const data = await res.json();
      const isMarketplaceRoot = Boolean(data.isMarketplaceRoot);
      const slug = data.tenantSlug as string | null;
      if (!slug && !isMarketplaceRoot) {
        if (import.meta.env.DEV) {
          console.warn('[tenantContext] resolveFromDomain invalid payload shape', {
            domain,
            data,
          });
        }
        const entry = domainResolveCache.get(cacheKey);
        if (entry) entry.value = null;
        return null;
      }

      if (slug) setDomainResolvedSlug(slug);
      if (isMarketplaceRoot && isAtlastaysMarketplaceSurface(domain)) setMarketplaceMode(true);

      const brandShort = String(data.brandName ?? "").trim();
      const brandLong =
        typeof data.legalContactPack?.legalName === "string" ? data.legalContactPack.legalName.trim() : "";

      tenantInfo = applyMarketplaceBrand({
        name: brandShort,
        brandName: brandShort || undefined,
        brandNameLong: brandLong || undefined,
        slug: slug ?? '',
        logoUrl: data.logoUrl ?? undefined,
        primaryColor: data.primaryColor ?? undefined,
        tagline: data.tagline ?? undefined,
        faviconUrl: data.faviconUrl ?? undefined,
        category: data.category ?? undefined,
        isMarketplaceRoot,
        brandColor: data.primaryColor ?? undefined, // backward compat
        isGstVerified: Boolean(data.isGstVerified), // TASK-1727
        canIssueGstInvoice: typeof data.canIssueGstInvoice === 'boolean' ? data.canIssueGstInvoice : undefined,
        gstRegistrationStatus: typeof data.gstRegistrationStatus === 'string' && data.gstRegistrationStatus.trim().length > 0
          ? data.gstRegistrationStatus.trim()
          : undefined,
        gstin: typeof data.gstin === 'string' && data.gstin.trim().length > 0
          ? data.gstin.trim()
          : undefined,
        // TASK-102427: defensive read — undefined until the host configures it server-side.
        gaMeasurementId: typeof data.gaMeasurementId === 'string' && data.gaMeasurementId.trim().length > 0
          ? data.gaMeasurementId.trim()
          : undefined,
        metaPixelId: typeof data.metaPixelId === 'string' && /^\d{10,20}$/.test(data.metaPixelId.trim())
          ? data.metaPixelId.trim()
          : undefined,
        // RA-006: TenantBrandPack payment fields
        paymentProvider: data.paymentProvider ?? undefined,
        displayMerchantName: data.displayMerchantName ?? undefined,
        upiVpa: data.upiVpa ?? undefined,
        upiQrAssetUrl: data.upiQrAssetUrl ?? undefined,
        upiInstructions: data.upiInstructions ?? undefined,
        bookingMode: (data.bookingMode === 'ONLINE' || data.bookingMode === 'MANUAL' || data.bookingMode === 'WHATSAPP' || data.bookingMode === 'BLOCKED_LIFECYCLE')
          ? data.bookingMode
          : undefined,
        lifecycleStage: typeof data.lifecycleStage === 'string' ? data.lifecycleStage : (typeof data.stage === 'string' ? data.stage : undefined),
        websiteStatus: typeof data.websiteStatus === 'string' ? data.websiteStatus : undefined,
        onlinePaymentsEnabled: typeof data.onlinePaymentsEnabled === 'boolean'
          ? data.onlinePaymentsEnabled
          : (data.lifecycleStage === 'Trial' || data.lifecycleStage === 'TrialEndedNudge' || data.stage === 'Trial')
            ? false
            : undefined,
        notTakingBookings: Boolean(
          data.notTakingBookings === true ||
          data.websiteStatus === 'not_taking_bookings' ||
          data.lifecycleStage === 'Blocked' ||
          data.stage === 'Blocked' ||
          data.bookingMode === 'BLOCKED_LIFECYCLE'
        ),
        whatsappBookingPhone: typeof data.whatsappBookingPhone === 'string' && data.whatsappBookingPhone.length > 0
          ? data.whatsappBookingPhone
          : undefined,
        mapLocation: (data.mapLocation && typeof data.mapLocation.lat === 'number' && typeof data.mapLocation.lng === 'number')
          ? {
              lat: data.mapLocation.lat,
              lng: data.mapLocation.lng,
              zoom: typeof data.mapLocation.zoom === 'number' ? data.mapLocation.zoom : undefined,
              markerLabel: typeof data.mapLocation.markerLabel === 'string' && data.mapLocation.markerLabel.length > 0
                ? data.mapLocation.markerLabel
                : undefined,
            }
          : undefined,
        locationContent: data.locationContent
          ? {
              subtitle: typeof data.locationContent.subtitle === 'string' ? data.locationContent.subtitle : undefined,
              transport: Array.isArray(data.locationContent.transport) ? data.locationContent.transport : undefined,
              nearbyAmenities: Array.isArray(data.locationContent.nearbyAmenities) ? data.locationContent.nearbyAmenities : undefined,
              landmarks: Array.isArray(data.locationContent.landmarks) ? data.locationContent.landmarks : undefined,
            }
          : undefined,
        legalContactPack: parseLegalContactPack(data as Record<string, unknown>),
        // TASK-4381/4386 / ADR-0068
        isInternal: Boolean(data.isInternal),
        // TASK-4903/4904 (ADR-0081): read defensively — undefined until TASK-4904 ships the
        // DTO fields server-side; the guest portal's theme-resolution wiring (src/main.tsx)
        // already treats `undefined` as "fall back to classic/default", so no further wiring
        // change is needed once these are populated.
        effectiveThemeId: typeof data.effectiveThemeId === 'string' ? data.effectiveThemeId : undefined,
        effectiveColorPresetId:
          typeof data.effectiveColorPresetId === 'string' || data.effectiveColorPresetId === null
            ? data.effectiveColorPresetId
            : undefined,
        // TASK-4899: defensive read — absent/unrecognized value stays undefined (never assumed
        // Neutral) until atlas-api ships TenantFromDomainDto.GuestCommsBrandingMode.
        guestCommsBrandingMode:
          data.guestCommsBrandingMode === 'Platform' || data.guestCommsBrandingMode === 'Neutral'
            ? data.guestCommsBrandingMode
            : undefined,
        searchByImageEnabled: Boolean(data.searchByImageEnabled),
        allowMultiRoomBooking: Boolean(data.allowMultiRoomBooking),
        maxRoomsPerBooking: typeof data.maxRoomsPerBooking === 'number' && data.maxRoomsPerBooking >= 2 ? data.maxRoomsPerBooking : 4,
        faq: Array.isArray(data.faq) ? data.faq : undefined,
        cookieBanner: data.cookieBanner && typeof data.cookieBanner.text === 'string'
          ? {
              title: typeof data.cookieBanner.title === 'string' ? data.cookieBanner.title : undefined,
              text: data.cookieBanner.text,
              privacyUrl: typeof data.cookieBanner.privacyUrl === 'string' ? data.cookieBanner.privacyUrl : '/privacy',
              privacyLinkLabel: typeof data.cookieBanner.privacyLinkLabel === 'string' ? data.cookieBanner.privacyLinkLabel : undefined,
            }
          : undefined,
        // BNB-087 / BNB-091: Host-saved website hero, story, extra pages & language settings
        heroPhotoUrl: typeof data.heroPhotoUrl === 'string' && data.heroPhotoUrl.trim() ? data.heroPhotoUrl.trim() : undefined,
        websiteWelcomeHeadline: typeof data.websiteWelcomeHeadline === 'string' && data.websiteWelcomeHeadline.trim() ? data.websiteWelcomeHeadline.trim() : undefined,
        websiteWelcomeSubline: typeof data.websiteWelcomeSubline === 'string' && data.websiteWelcomeSubline.trim() ? data.websiteWelcomeSubline.trim() : undefined,
        aboutStory: typeof data.aboutStory === 'string' && data.aboutStory.trim() ? data.aboutStory.trim() : undefined,
        hostName: typeof data.hostName === 'string' && data.hostName.trim() ? data.hostName.trim() : undefined,
        city: typeof data.legalContactPack?.city === 'string' && data.legalContactPack.city.trim() ? data.legalContactPack.city.trim() : undefined,
        websiteShowHostPhoto: typeof data.websiteShowHostPhoto === 'boolean' ? data.websiteShowHostPhoto : undefined,
        websiteHostPhotoUrl: typeof data.websiteHostPhotoUrl === 'string' && data.websiteHostPhotoUrl.trim() ? data.websiteHostPhotoUrl.trim() : undefined,
        websiteAboutPhotoUrls: Array.isArray(data.websiteAboutPhotoUrls)
          ? data.websiteAboutPhotoUrls.filter((u: unknown): u is string => typeof u === 'string' && u.trim().length > 0)
          : undefined,
        websitePages: Array.isArray(data.websitePages)
          ? data.websitePages
              .filter((p: unknown): p is { slug: string; title: string; sortOrder?: number } =>
                Boolean(p && typeof p === 'object' && typeof (p as { slug?: unknown }).slug === 'string' && typeof (p as { title?: unknown }).title === 'string'))
              .map((p: { slug: string; title: string; sortOrder?: number }) => ({ slug: p.slug, title: p.title, sortOrder: Number(p.sortOrder ?? 0) }))
          : undefined,
        websiteLanguages: data.websiteLanguages && Array.isArray(data.websiteLanguages.enabledLocales)
          ? {
              enabledLocales: data.websiteLanguages.enabledLocales.filter((l: unknown): l is string => typeof l === 'string'),
              autoTranslateEnabled: Boolean(data.websiteLanguages.autoTranslateEnabled),
            }
          : undefined,
      });
      const entry = domainResolveCache.get(cacheKey);
      if (entry) entry.value = tenantInfo;
      return tenantInfo;
    } catch (error) {
      domainResolveCache.delete(cacheKey);
      // TASK-2642: propagate the not-activated signal; never swallow it into the null fallback.
      if (error instanceof SubdomainNotActivatedError || error instanceof UnknownSubdomainError) throw error;
      if (import.meta.env.DEV) {
        console.warn('[tenantContext] resolveFromDomain failed', {
          domain,
          apiBaseUrl,
          error,
        });
      }
      return null; // Network error — caller falls back to validateTenant()
    }
  })().then(resolveOuter, rejectOuter);

  return dedupedPromise;
}

/**
 * Validates the tenant slug against the API and stores branding info.
 * Throws if the tenant does not exist or is inactive.
 * Use resolveFromDomain() on boot instead when possible.
 */
export async function validateTenant(slug: string): Promise<TenantInfo> {
  const trimmed = slug?.trim().toLowerCase();
  const cacheKey = trimmed;
  const now = Date.now();
  const cached = tenantValidateCache.get(cacheKey);
  if (cached && now - cached.timestamp < 5 * 60 * 1000) {
    if (cached.value !== undefined) {
      tenantInfo = cached.value;
      return cached.value;
    }
    return cached.promise;
  }

  const promise = (async (): Promise<TenantInfo> => {
    try {
      const url = buildApiUrl(`/tenants/${encodeURIComponent(slug)}/public`);
      const res = await fetch(url, { headers: getApiHeaders() });

      if (!res.ok) {
        if (res.status === 404) {
          throw new Error(`Tenant "${slug}" not found. Check /.well-known/atlas-runtime-config.json and ensure tenantKey (or ATLAS_TENANT_KEY) is a valid tenant slug.`);
        }
        throw new Error(`Failed to validate tenant "${slug}" (${res.status}).`);
      }

      const data = await res.json();
      const nm = String(data.name ?? "").trim();
      tenantInfo = {
        id: data.id,
        name: nm,
        brandName: nm || undefined,
        brandNameLong: undefined,
        slug: data.slug,
        logoUrl: data.logoUrl ?? undefined,
        primaryColor: data.brandColor ?? undefined,
        brandColor: data.brandColor ?? undefined,
        isGstVerified: typeof data.isGstVerified === 'boolean' ? data.isGstVerified : undefined,
        canIssueGstInvoice: typeof data.canIssueGstInvoice === 'boolean' ? data.canIssueGstInvoice : undefined,
        gstRegistrationStatus: typeof data.gstRegistrationStatus === 'string' && data.gstRegistrationStatus.trim().length > 0
          ? data.gstRegistrationStatus.trim()
          : undefined,
        gstin: typeof data.gstin === 'string' && data.gstin.trim().length > 0
          ? data.gstin.trim()
          : undefined,
        legalContactPack: parseLegalContactPack(data as Record<string, unknown>),
        // TASK-102427: same defensive read as resolveFromDomain() above.
        gaMeasurementId: typeof (data as Record<string, unknown>).gaMeasurementId === 'string' &&
          ((data as Record<string, unknown>).gaMeasurementId as string).trim().length > 0
          ? ((data as Record<string, unknown>).gaMeasurementId as string).trim()
          : undefined,
        metaPixelId: typeof (data as Record<string, unknown>).metaPixelId === 'string' &&
          /^\d{10,20}$/.test(((data as Record<string, unknown>).metaPixelId as string).trim())
          ? ((data as Record<string, unknown>).metaPixelId as string).trim()
          : undefined,
        // TASK-1040214: preserve payment, WhatsApp contact, UPI, and lifecycle fields from
        // /tenants/{slug}/public identically to resolveFromDomain() so ?tenant=<slug> and
        // fallback loads never misreport ONLINE Razorpay hosts as offline or drop fees.
        paymentProvider: data.paymentProvider ?? undefined,
        displayMerchantName: data.displayMerchantName ?? undefined,
        upiVpa: data.upiVpa ?? undefined,
        upiQrAssetUrl: data.upiQrAssetUrl ?? undefined,
        upiInstructions: data.upiInstructions ?? undefined,
        bookingMode: (data.bookingMode === 'ONLINE' || data.bookingMode === 'MANUAL' || data.bookingMode === 'WHATSAPP' || data.bookingMode === 'BLOCKED_LIFECYCLE')
          ? data.bookingMode
          : undefined,
        lifecycleStage: typeof data.lifecycleStage === 'string' ? data.lifecycleStage : (typeof data.stage === 'string' ? data.stage : undefined),
        websiteStatus: typeof data.websiteStatus === 'string' ? data.websiteStatus : undefined,
        onlinePaymentsEnabled: typeof data.onlinePaymentsEnabled === 'boolean'
          ? data.onlinePaymentsEnabled
          : (data.lifecycleStage === 'Trial' || data.lifecycleStage === 'TrialEndedNudge' || data.stage === 'Trial')
            ? false
            : undefined,
        notTakingBookings: Boolean(
          data.notTakingBookings === true ||
          data.websiteStatus === 'not_taking_bookings' ||
          data.lifecycleStage === 'Blocked' ||
          data.stage === 'Blocked' ||
          data.bookingMode === 'BLOCKED_LIFECYCLE'
        ),
        whatsappBookingPhone: typeof data.whatsappBookingPhone === 'string' && data.whatsappBookingPhone.length > 0
          ? data.whatsappBookingPhone
          : undefined,
        mapLocation: (data.mapLocation && typeof data.mapLocation.lat === 'number' && typeof data.mapLocation.lng === 'number')
          ? {
              lat: data.mapLocation.lat,
              lng: data.mapLocation.lng,
              zoom: typeof data.mapLocation.zoom === 'number' ? data.mapLocation.zoom : undefined,
              markerLabel: typeof data.mapLocation.markerLabel === 'string' ? data.mapLocation.markerLabel : undefined,
            }
          : undefined,
        locationContent: data.locationContent
          ? {
              subtitle: typeof data.locationContent.subtitle === 'string' ? data.locationContent.subtitle : undefined,
              transport: Array.isArray(data.locationContent.transport) ? data.locationContent.transport : undefined,
              nearbyAmenities: Array.isArray(data.locationContent.nearbyAmenities) ? data.locationContent.nearbyAmenities : undefined,
              landmarks: Array.isArray(data.locationContent.landmarks) ? data.locationContent.landmarks : undefined,
            }
          : undefined,
        // TASK-4381/4386 / ADR-0068
        isInternal: Boolean(data.isInternal),
        // TASK-4950: mirrors resolveFromDomain()'s parse (above) so the validateTenant() fallback
        // path (used when resolveFromDomain returns null) also resolves the tenant's real layout
        // theme + color preset instead of silently falling back to classic/default. main.tsx's
        // existing resolution treats `undefined` as "fall back to classic/default" already, so no
        // further wiring change is needed.
        effectiveThemeId: typeof data.effectiveThemeId === 'string' ? data.effectiveThemeId : undefined,
        effectiveColorPresetId:
          typeof data.effectiveColorPresetId === 'string' || data.effectiveColorPresetId === null
            ? data.effectiveColorPresetId
            : undefined,
        searchByImageEnabled: Boolean(data.searchByImageEnabled),
        allowMultiRoomBooking: Boolean(data.allowMultiRoomBooking),
        maxRoomsPerBooking: typeof data.maxRoomsPerBooking === 'number' && data.maxRoomsPerBooking >= 2 ? data.maxRoomsPerBooking : 4,
        heroPhotoUrl: typeof data.heroPhotoUrl === 'string' && data.heroPhotoUrl.trim() ? data.heroPhotoUrl.trim() : undefined,
        websiteWelcomeHeadline: typeof data.websiteWelcomeHeadline === 'string' && data.websiteWelcomeHeadline.trim() ? data.websiteWelcomeHeadline.trim() : undefined,
        websiteWelcomeSubline: typeof data.websiteWelcomeSubline === 'string' && data.websiteWelcomeSubline.trim() ? data.websiteWelcomeSubline.trim() : undefined,
        aboutStory: typeof data.aboutStory === 'string' && data.aboutStory.trim() ? data.aboutStory.trim() : undefined,
        hostName: typeof data.hostName === 'string' && data.hostName.trim() ? data.hostName.trim() : undefined,
        websiteShowHostPhoto: typeof data.websiteShowHostPhoto === 'boolean' ? data.websiteShowHostPhoto : undefined,
        websiteHostPhotoUrl: typeof data.websiteHostPhotoUrl === 'string' && data.websiteHostPhotoUrl.trim() ? data.websiteHostPhotoUrl.trim() : undefined,
        websiteAboutPhotoUrls: Array.isArray(data.websiteAboutPhotoUrls)
          ? data.websiteAboutPhotoUrls.filter((u: unknown): u is string => typeof u === 'string' && u.trim().length > 0)
          : undefined,
        websitePages: Array.isArray(data.websitePages)
          ? data.websitePages
              .filter((p: unknown): p is { slug: string; title: string; sortOrder?: number } =>
                Boolean(p && typeof p === 'object' && typeof (p as { slug?: unknown }).slug === 'string' && typeof (p as { title?: unknown }).title === 'string'))
              .map((p: { slug: string; title: string; sortOrder?: number }) => ({ slug: p.slug, title: p.title, sortOrder: Number(p.sortOrder ?? 0) }))
          : undefined,
        websiteLanguages: data.websiteLanguages && Array.isArray(data.websiteLanguages.enabledLocales)
          ? {
              enabledLocales: data.websiteLanguages.enabledLocales.filter((l: unknown): l is string => typeof l === 'string'),
              autoTranslateEnabled: Boolean(data.websiteLanguages.autoTranslateEnabled),
            }
          : undefined,
      };
      const entry = tenantValidateCache.get(cacheKey);
      if (entry) entry.value = tenantInfo;
      return tenantInfo;
    } catch (err) {
      tenantValidateCache.delete(cacheKey);
      throw err;
    }
  })();

  tenantValidateCache.set(cacheKey, { promise, timestamp: now });
  return promise;
}

type ListingTenantCacheEntry = {
  value?: TenantInfo | null;
  promise: Promise<TenantInfo | null>;
};
const listingTenantCache = new Map<string, ListingTenantCacheEntry>();

export function getCachedListingTenantContext(slug: string): TenantInfo | null | undefined {
  const trimmed = slug?.trim().toLowerCase();
  if (!trimmed) return undefined;
  return listingTenantCache.get(trimmed)?.value;
}

/**
 * MKT-011: Resolves tenant context for a given tenant slug on the marketplace without mutating
 * the global page tenantInfo. Uses the same /tenants/from-domain endpoint that boot uses,
 * with fallback to /tenants/{slug}/public.
 */
export async function fetchListingTenantContext(slug: string, apiBaseUrl?: string): Promise<TenantInfo | null> {
  const trimmed = slug?.trim().toLowerCase();
  if (!trimmed) return null;

  // TASK-1040307: If the global tenant context already matches this slug, reuse it immediately
  // instead of probing /tenants/from-domain?domain=<slug>.atlastays.com (which 404s on direct sites).
  if (tenantInfo && tenantInfo.slug?.trim().toLowerCase() === trimmed) {
    return tenantInfo;
  }

  const cached = listingTenantCache.get(trimmed);
  if (cached) {
    return cached.promise;
  }

  const promise = (async () => {
    try {
      const base = (apiBaseUrl || (hasRuntimeConfig() ? getRuntimeConfig().apiBaseUrl : '') || '').replace(/\/$/, '');
      // TASK-1040217: when the URL explicitly carries ?tenant=<slug>, skip the futile
      // /tenants/from-domain?domain=<slug>.atlastays.com probe (guaranteed 404 on direct/QA loads)
      // and fall straight through to /tenants/{slug}/public below.
      const urlTenantParam =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('tenant')?.trim().toLowerCase()
          : null;
      if (urlTenantParam !== trimmed) {
        const domain = `${trimmed}.atlastays.com`;
        const lookupDomain = normalizeHostForDomainLookup(domain);
        const url =
          import.meta.env.DEV && typeof window !== 'undefined'
            ? `/tenants/from-domain?domain=${encodeURIComponent(lookupDomain)}`
            : `${base}/tenants/from-domain?domain=${encodeURIComponent(lookupDomain)}`;

        const res = await fetch(url, { headers: { Accept: 'application/json', ...embedSurfaceHeaders() } });
        if (res.ok) {
          const data = await res.json();
          const brandShort = String(data.brandName ?? '').trim();
          const brandLong =
            typeof data.legalContactPack?.legalName === 'string' ? data.legalContactPack.legalName.trim() : '';

          const info: TenantInfo = {
            name: brandShort || trimmed,
            brandName: brandShort || undefined,
            brandNameLong: brandLong || undefined,
            slug: data.tenantSlug || trimmed,
            logoUrl: data.logoUrl ?? undefined,
            primaryColor: data.primaryColor ?? undefined,
            tagline: data.tagline ?? undefined,
            faviconUrl: data.faviconUrl ?? undefined,
            category: data.category ?? undefined,
            isMarketplaceRoot: Boolean(data.isMarketplaceRoot),
            brandColor: data.primaryColor ?? undefined,
            isGstVerified: Boolean(data.isGstVerified),
            canIssueGstInvoice: typeof data.canIssueGstInvoice === 'boolean' ? data.canIssueGstInvoice : undefined,
            gstRegistrationStatus: typeof data.gstRegistrationStatus === 'string' && data.gstRegistrationStatus.trim().length > 0
              ? data.gstRegistrationStatus.trim()
              : undefined,
            gstin: typeof data.gstin === 'string' && data.gstin.trim().length > 0
              ? data.gstin.trim()
              : undefined,
            paymentProvider: data.paymentProvider ?? undefined,
            displayMerchantName: data.displayMerchantName ?? undefined,
            upiVpa: data.upiVpa ?? undefined,
            upiQrAssetUrl: data.upiQrAssetUrl ?? undefined,
            upiInstructions: data.upiInstructions ?? undefined,
            bookingMode: (data.bookingMode === 'ONLINE' || data.bookingMode === 'MANUAL' || data.bookingMode === 'WHATSAPP')
              ? data.bookingMode
              : undefined,
            whatsappBookingPhone: typeof data.whatsappBookingPhone === 'string' && data.whatsappBookingPhone.length > 0
              ? data.whatsappBookingPhone
              : undefined,
            legalContactPack: parseLegalContactPack(data as Record<string, unknown>),
            isInternal: Boolean(data.isInternal),
          };
          const entry = listingTenantCache.get(trimmed);
          if (entry) entry.value = info;
          return info;
        }
      }

      // Fallback: /tenants/${slug}/public
      const fallbackUrl =
        import.meta.env.DEV && typeof window !== 'undefined'
          ? `/tenants/${encodeURIComponent(trimmed)}/public`
          : `${base}/tenants/${encodeURIComponent(trimmed)}/public`;
      const fRes = await fetch(fallbackUrl, { headers: { Accept: 'application/json', ...embedSurfaceHeaders() } });
      if (fRes.ok) {
        const fData = await fRes.json();
        const fName = String(fData.name ?? '').trim();
        const info: TenantInfo = {
          name: fName || trimmed,
          brandName: fName || undefined,
          slug: trimmed,
          isGstVerified: typeof fData.isGstVerified === 'boolean' ? fData.isGstVerified : undefined,
          canIssueGstInvoice: typeof fData.canIssueGstInvoice === 'boolean' ? fData.canIssueGstInvoice : undefined,
          gstRegistrationStatus: typeof fData.gstRegistrationStatus === 'string' && fData.gstRegistrationStatus.trim().length > 0
            ? fData.gstRegistrationStatus.trim()
            : undefined,
          gstin: typeof fData.gstin === 'string' && fData.gstin.trim().length > 0
            ? fData.gstin.trim()
            : undefined,
          legalContactPack: parseLegalContactPack(fData as Record<string, unknown>),
          bookingMode: (fData.bookingMode === 'ONLINE' || fData.bookingMode === 'MANUAL' || fData.bookingMode === 'WHATSAPP')
            ? fData.bookingMode
            : undefined,
          whatsappBookingPhone: typeof fData.whatsappBookingPhone === 'string' && fData.whatsappBookingPhone.length > 0
            ? fData.whatsappBookingPhone
            : undefined,
        };
        const entry = listingTenantCache.get(trimmed);
        if (entry) entry.value = info;
        return info;
      }

      const entry = listingTenantCache.get(trimmed);
      if (entry) entry.value = null;
      return null;
    } catch {
      const entry = listingTenantCache.get(trimmed);
      if (entry) entry.value = null;
      return null;
    }
  })();

  listingTenantCache.set(trimmed, { promise });
  return promise;
}

export function _setListingTenantContextForTests(slug: string, info: TenantInfo | null): void {
  const trimmed = slug.trim().toLowerCase();
  listingTenantCache.set(trimmed, { value: info, promise: Promise.resolve(info) });
}

export function _clearListingTenantCacheForTests(): void {
  listingTenantCache.clear();
}

