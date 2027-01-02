/* CPO-001: MARKETPLACE_BRAND_BASELINE is the single canonical marketplace name; use getTenantBrandName() in UI. */
import { getTenantContext } from "./tenantContext";
import { isMarketplaceHostname, isMarketplaceMode } from "./tenantResolver";

/** Canonical marketplace name when no tenant is resolved (apex / atlas tenant). */
export const MARKETPLACE_BRAND_BASELINE = "Atlastays";

// eslint-disable-next-line atlas-brand/no-atlas-string-leak -- marketplace-only fallback; getTenantContactEmail() guards against leaking this to white-label tenants
const MARKETPLACE_SUPPORT_EMAIL = "support@atlastays.com";

// eslint-disable-next-line atlas-brand/no-atlas-string-leak -- marketplace-only fallback; getTenantContactEmail() guards against leaking this to white-label tenants
const MARKETPLACE_PRIVACY_EMAIL = "privacy@atlastays.com";

/** @deprecated Prefer MARKETPLACE_BRAND_BASELINE — kept for call sites using DEFAULT_TENANT_BRAND_NAME. */
export const DEFAULT_TENANT_BRAND_NAME = MARKETPLACE_BRAND_BASELINE;

/**
 * TASK-4899: true when the resolved tenant is in `Neutral` guest-comms branding mode
 * (`TenantProfile.GuestCommsBrandingMode` — every tenant except Atlas's own `TenantId=1`,
 * per TASK-4894/ADR-0080). This is the axis unconfigured-branding fallbacks must check before
 * showing an Atlas mark. `undefined` (field not yet resolved, or the API hasn't shipped it —
 * see `TenantInfo.guestCommsBrandingMode`'s doc comment) is intentionally NOT treated as
 * Neutral: callers keep today's (Platform-shaped) fallback rather than guessing.
 */
export function isNeutralBrandingMode(): boolean {
  return getTenantContext()?.guestCommsBrandingMode === "Neutral";
}

/**
 * TASK-4899: brand-neutral fallback used only for a `Neutral`-mode tenant with zero
 * configured branding (no `brandName`/`name` at all from the API). Never resolves to an
 * Atlas mark — contrast with `MARKETPLACE_BRAND_BASELINE`, which remains the correct
 * fallback for Platform mode (Atlas's own tenant) and for every case where Neutral mode
 * can't be confirmed.
 */
export const NEUTRAL_NO_BRAND_FALLBACK = "Your Stay";

/**
 * Guest-visible contact email: tenant `legalContactPack.contactEmail` when set (white-label),
 * otherwise the marketplace default for support vs privacy flows.
 * RA-006: returns "" on a white-label tenant with no configured email so callers
 * can hide the contact row rather than showing an Atlas platform address.
 * TASK-4899: also returns "" for a `Neutral`-mode tenant with no configured email, even when
 * accessed via a non-custom-domain host (e.g. before DNS/subdomain cutover) — the branding
 * mode is the authoritative "don't leak the platform address" signal going forward.
 */
export function getTenantContactEmail(kind: "support" | "privacy" = "support"): string {
  const ctx = getTenantContext();
  const fromPack = ctx?.legalContactPack?.contactEmail?.trim();
  if (fromPack) return fromPack;
  // Never fall back to the Atlas marketplace email on a white-label custom domain,
  // or on a Neutral-mode tenant regardless of domain shape.
  const isWhiteLabel = Boolean(ctx?.legalContactPack?.isCustomDomain);
  if (isWhiteLabel || isNeutralBrandingMode()) return "";
  return kind === "privacy" ? MARKETPLACE_PRIVACY_EMAIL : MARKETPLACE_SUPPORT_EMAIL;
}

type BrandNameSource = {
  brandName?: string | null;
  brandNameLong?: string | null;
  name?: string | null;
  guestCommsBrandingMode?: string | null;
  legalContactPack?: { displayName?: string | null; legalName?: string | null } | null;
} | null | undefined;

/**
 * Short brand for headers, SEO, and guest-facing copy.
 *
 * TASK-7431 precedence (business name first):
 *  1. `legalContactPack.displayName` — host-configured business display name
 *  2. `brandNameLong` — legal/property-style long brand when no business display name
 *  3. `legalContactPack.legalName` — legal entity name
 *  4. Platform: `brandName` / `name`. Neutral: never use `brandName` or `name`
 *     (both frequently hold a host's personal name — TASK-7468 / TASK-7431)
 *  5. Neutral → `NEUTRAL_NO_BRAND_FALLBACK`; otherwise `MARKETPLACE_BRAND_BASELINE`
 *
 * TASK-4899: a `Neutral`-mode tenant with nothing configured falls back to
 * `NEUTRAL_NO_BRAND_FALLBACK`, never `MARKETPLACE_BRAND_BASELINE` ("Atlastays").
 */
export function resolveTenantBrandName(c: BrandNameSource): string {
  const businessDisplay = (c?.legalContactPack?.displayName ?? "").trim();
  if (businessDisplay) return businessDisplay;
  const longBrand = (c?.brandNameLong ?? "").trim();
  if (longBrand) return longBrand;
  const legalName = (c?.legalContactPack?.legalName ?? "").trim();
  if (legalName) return legalName;
  const isNeutral = c?.guestCommsBrandingMode === "Neutral";
  if (isNeutral) {
    // TASK-7468: align with API ResolveSiteMetaPropertyName — never publish Tenants.Name
    // (personal) on Neutral when no business brand is configured.
    return NEUTRAL_NO_BRAND_FALLBACK;
  }
  const raw = (c?.brandName ?? c?.name ?? "").trim();
  if (raw) return raw;
  return MARKETPLACE_BRAND_BASELINE;
}

export function getTenantBrandName(): string {
  return resolveTenantBrandName(getTenantContext());
}

/** GUEST-204: true on atlastays.com itself, where site pages speak as the marketplace and never as one host. */
export function isMarketplaceSite(): boolean {
  return isMarketplaceMode() || isMarketplaceHostname();
}

/**
 * Brand for site pages (About, Terms, Policies, Privacy, FAQ, Contact, Blog). On atlastays.com it is the marketplace
 * name even when the link names a host; on a host's own website it is that host's name.
 */
export function getSiteBrandName(): string {
  return isMarketplaceSite() ? MARKETPLACE_BRAND_BASELINE : getTenantBrandName();
}

/**
 * GUEST-204 / TASK-1040675: when `isMarketplaceRoot` is true (atlastays.com apex), scrub all
 * host-specific Tenant 1 profile, merchant, payment, map, and legal contact fields so the
 * marketplace root always speaks strictly as Atlastays and never leaks a host tenant's identity.
 */
export function applyMarketplaceBrand<T extends {
  isMarketplaceRoot?: boolean;
  name: string;
  brandName?: string;
  brandNameLong?: string;
  displayMerchantName?: string;
  logoUrl?: string;
  whatsappBookingPhone?: string;
  mapLocation?: unknown;
  locationContent?: unknown;
  city?: string;
  hostName?: string;
  gstin?: string;
  upiVpa?: string;
  upiQrAssetUrl?: string;
  upiInstructions?: string;
  legalContactPack?: {
    legalName?: string;
    displayName?: string;
    contactEmail?: string;
    contactPhone?: string;
    ownerPhone?: string;
    grievanceOfficerName?: string;
    registeredAddress?: string;
    city?: string;
    state?: string;
    pincode?: string;
    gstin?: string;
  };
}>(info: T): T {
  if (!info.isMarketplaceRoot) return info;
  return {
    ...info,
    name: MARKETPLACE_BRAND_BASELINE,
    brandName: MARKETPLACE_BRAND_BASELINE,
    brandNameLong: MARKETPLACE_BRAND_BASELINE,
    displayMerchantName: undefined,
    logoUrl: undefined,
    whatsappBookingPhone: undefined,
    mapLocation: undefined,
    locationContent: undefined,
    city: undefined,
    hostName: undefined,
    gstin: undefined,
    upiVpa: undefined,
    upiQrAssetUrl: undefined,
    upiInstructions: undefined,
    legalContactPack: info.legalContactPack && {
      ...info.legalContactPack,
      legalName: MARKETPLACE_BRAND_BASELINE,
      displayName: MARKETPLACE_BRAND_BASELINE,
      contactEmail: undefined,
      contactPhone: undefined,
      ownerPhone: undefined,
      grievanceOfficerName: undefined,
      registeredAddress: undefined,
      city: undefined,
      state: undefined,
      pincode: undefined,
      gstin: undefined,
    },
  };
}

/** The one support address atlastays.com shows. */
export function getMarketplaceSupportEmail(): string {
  return MARKETPLACE_SUPPORT_EMAIL;
}

/** Legal-entity style name; falls back to short brand. */
export function getTenantBrandNameLong(): string {
  const c = getTenantContext();
  const raw = (c?.brandNameLong ?? c?.legalContactPack?.legalName ?? "").trim();
  return raw || getTenantBrandName();
}

/**
 * Entity name in the short booking-consent line ("I agree to … processing my data")
 * and the DPDP cookie consent banner.
 * Marketplace apex (`atlastays.com` / marketplace mode) uses the full baseline so copy
 * reads "Atlastays"; direct tenant websites (including `atlashomestays.com` where the
 * active tenant brand is "Atlas homes") and white-label subdomains use the tenant's own
 * brand name from context (RA-006/AC-5).
 */
export function getGuestDataProcessingEntityName(): string {
  const c = getTenantContext();
  if (isMarketplaceMode() || isMarketplaceHostname()) {
    return MARKETPLACE_BRAND_BASELINE;
  }
  const configuredBrand = (
    c?.legalContactPack?.displayName ??
    c?.brandNameLong ??
    c?.legalContactPack?.legalName ??
    (c?.guestCommsBrandingMode === "Neutral" ? "" : (c?.brandName ?? c?.name)) ??
    ""
  ).trim();
  if (configuredBrand) {
    return configuredBrand;
  }
  if (c?.guestCommsBrandingMode === "Neutral") {
    return NEUTRAL_NO_BRAND_FALLBACK;
  }
  return getTenantBrandNameLong();
}

/** Placeholder in static SEO/city/blog templates — resolved at render (CPO-001). */
export const TENANT_BRAND_PLACEHOLDER = "{{TENANT_BRAND}}";

/** Fill the {{TENANT_BRAND}} placeholder in static templates with the resolved tenant brand (or marketplace baseline override). */
export function withTenantBrandInCopy(text: string, brandOverride?: string): string {
  const brand = brandOverride?.trim() || getTenantBrandName();
  let out = text;
  if (out.includes(TENANT_BRAND_PLACEHOLDER)) {
    out = out.replaceAll(TENANT_BRAND_PLACEHOLDER, brand);
  }
  return out;
}
