import { getMarketplaceSupportEmail } from '../tenant/displayBrand';
import { getTenantContext } from '../tenant/tenantContext';
import { getTenantOverrides } from '../tenant/tenantOverrides';
import { isMarketplaceHostname, isMarketplaceMode } from '../tenant/tenantResolver';
import { currentUrlTenantInput, isUrlTenantOverridingHost } from '../tenant/urlTenantGuard';

export type ContactChannel = "business" | "owner";
export type ContactPhoneOptions = { marketplace?: boolean };

// eslint-disable-next-line atlas-brand/no-atlas-string-leak -- canonical atlastays.com marketplace primary support/OBA phone; gated strictly on isMarketplacePhoneSurface()
export const MARKETPLACE_PRIMARY_PHONE = "7032431991";
// eslint-disable-next-line atlas-brand/no-atlas-string-leak -- canonical atlastays.com marketplace secondary support phone; gated strictly on isMarketplacePhoneSurface()
export const MARKETPLACE_SECONDARY_PHONE = "7032493290";
// eslint-disable-next-line atlas-brand/no-atlas-string-leak -- legacy Atlas admin phone that must never appear on atlastays.com marketplace surfaces; normalized comparison only
const LEGACY_ATLAS_ADMIN_PHONE = "9502244053";

// eslint-disable-next-line atlas-brand/no-atlas-string-leak -- canonical non-marketplace Atlas fallback; getContactPhone() guards against leaking to white-label tenants (returns "" when isWhiteLabelTenant())
const DEFAULT_BUSINESS_PHONE = "7032493290";
const DEFAULT_OWNER_PHONE = "9177773290";
// eslint-disable-next-line atlas-brand/no-atlas-string-leak -- canonical marketplace fallback; getContactEmail() guards against leaking to white-label tenants (returns "" when isWhiteLabelTenant())
const DEFAULT_EMAIL = "atlashomeskphb@gmail.com";

function tenantContact() {
  const slug = getTenantContext()?.slug;
  return getTenantOverrides(slug).contact;
}

/**
 * True for a white-label tenant resolved via its own custom domain / branded subdomain, OR
 * (TASK-4899) a `Neutral`-mode tenant on ANY host shape. For these tenants the Atlas
 * marketplace phone/email MUST NEVER appear as the host contact — that is a cross-tenant
 * leak. The DEFAULT_* platform values below are only valid on the Atlas default/marketplace
 * domain for a Platform-mode tenant.
 *
 * TASK-4899 rationale: `isCustomDomain` alone under-covers a real-but-rare case — a
 * `Neutral`-mode tenant reached via the shared Atlas default domain (e.g. before its own
 * subdomain/DNS is cut over) previously still fell back to Atlas's own number/email. The
 * `guestCommsBrandingMode` check below is additive and undefined-safe: until atlas-api ships
 * the field (see `TenantInfo.guestCommsBrandingMode`), this OR-clause never fires and
 * behavior is unchanged from today.
 */
export function isWhiteLabelTenant(): boolean {
  const ctx = getTenantContext();
  // TASK-1040055: a honoured ?tenant= for a tenant other than the host's means the page chrome belongs to the host tenant while the data belongs to another one:
  // the platform default (and the host tenant's own details) must not stand in as that other tenant's contact.
  return Boolean(ctx?.legalContactPack?.isCustomDomain) || ctx?.guestCommsBrandingMode === "Neutral" || isUrlTenantOverridingHost(currentUrlTenantInput());
}

/**
 * Reduce a host-entered or API phone to a 10-digit Indian national number,
 * dropping +91 / leading 91 / leading 0 and any spaces, dashes or punctuation.
 * Returns null when the input can't be reduced to a clean 10-digit number so
 * callers fall back to the next source.
 */
function toNationalDigits(raw?: string | null): string | null {
  if (!raw) return null;
  let d = raw.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d.length === 10 ? d : null;
}

/** True when a phone string normalizes to the legacy Atlas admin number that must never appear on atlastays.com. */
export function isLegacyAtlasAdminPhone(raw?: string | null): boolean {
  return toNationalDigits(raw) === LEGACY_ATLAS_ADMIN_PHONE;
}

function isMarketplacePhoneSurface(options?: ContactPhoneOptions): boolean {
  if (options?.marketplace === true) return true;
  if (isUrlTenantOverridingHost(currentUrlTenantInput())) return false;
  if (getTenantContext()?.isMarketplaceRoot) return true;
  return (isMarketplaceMode() || isMarketplaceHostname()) && !isWhiteLabelTenant();
}

/**
 * TASK-7192: single guest-facing phone precedence for tel: and WhatsApp surfaces.
 * WhatsApp booking number wins when configured so voice CTAs match the booking handoff.
 * 1. Marketplace surface (`atlastays.com` / `brand=atlastays`) -> canonical marketplace primary OBA line (`7032431991`)
 * 2. Override whatsappPhone → API whatsappBookingPhone
 * 3. Override businessPhone → API contactPhone
 * 4. Atlas default (non-white-label only)
 */
export function getGuestFacingPhone(channel: ContactChannel = "business", options?: ContactPhoneOptions): string {
  if (channel === "business") {
    const whatsapp = getWhatsAppPhone(channel, options);
    if (whatsapp) return whatsapp;
  }
  return getContactPhone(channel, options);
}

export function getContactPhone(channel: ContactChannel = "business", options?: ContactPhoneOptions): string {
  const overrides = tenantContact();
  if (channel === "owner") {
    // GUEST-008: explicit override → API legalContactPack.ownerPhone → (white-label: "" : default)
    if (overrides?.ownerPhone) return overrides.ownerPhone;
    const fromApiOwner = toNationalDigits(getTenantContext()?.legalContactPack?.ownerPhone);
    if (fromApiOwner) return fromApiOwner;
    return isWhiteLabelTenant() ? "" : DEFAULT_OWNER_PHONE;
  }
  // Founder ruling (2026-12-30): on atlastays.com (marketplace mode) primary business/WhatsApp
  // line is 7032431991 (Meta OBA) with 7032493290 as secondary — never the legacy admin/booking
  // number (9502244053) that the marketplace root tenant record may return.
  if (isMarketplacePhoneSurface(options)) {
    return MARKETPLACE_PRIMARY_PHONE;
  }
  // Precedence: explicit override → the tenant's own number from the API →
  // Atlas default (marketplace only — never on a white-label custom domain).
  // The API value (host's admin-profile phone) MUST win over the default,
  // otherwise every tenant without a hardcoded override would show the
  // Atlas marketplace number to its own guests.
  if (overrides?.businessPhone) return overrides.businessPhone;
  const fromApi = toNationalDigits(getTenantContext()?.legalContactPack?.contactPhone);
  return fromApi ?? (isWhiteLabelTenant() ? "" : DEFAULT_BUSINESS_PHONE);
}

export function getWhatsAppPhone(channel: ContactChannel = "business", options?: ContactPhoneOptions): string {
  const overrides = tenantContact();
  if (channel === "business") {
    if (isMarketplacePhoneSurface(options)) {
      return MARKETPLACE_PRIMARY_PHONE;
    }
    if (overrides?.whatsappPhone) return overrides.whatsappPhone;
    const fromApi = toNationalDigits(getTenantContext()?.whatsappBookingPhone);
    if (fromApi) return fromApi;
  }
  // Falls through to getContactPhone which itself applies the white-label guard.
  return getContactPhone(channel, options);
}

export function getContactEmail(options?: ContactPhoneOptions): string {
  // GUEST-204: atlastays.com shows one support address.
  if (options?.marketplace === true || getTenantContext()?.isMarketplaceRoot) return getMarketplaceSupportEmail();
  const override = tenantContact()?.email?.trim();
  if (override) return override;
  const fromApi = getTenantContext()?.legalContactPack?.contactEmail?.trim();
  if (fromApi) return fromApi;
  // Never leak the Atlas platform email to a white-label tenant's guests.
  return isWhiteLabelTenant() ? "" : DEFAULT_EMAIL;
}

/**
 * Returns true when the resolved contact phone for the given channel is non-empty.
 * Use this to conditionally render phone/WhatsApp CTAs — returning false means
 * no number is available (white-label tenant with no configured phone, or empty
 * override) and the CTA should be hidden rather than pointing to a blank wa.me link.
 */
export function hasHostContact(channel: ContactChannel = "business", options?: ContactPhoneOptions): boolean {
  return getGuestFacingPhone(channel, options).length > 0;
}

/**
 * Lazy view of contact info. `CONTACT.business.phone` reads the tenant
 * override at access time, so consumers inside React render functions
 * pick up the resolved tenant value automatically.
 */
export const CONTACT = {
  get business() {
    const phone = getGuestFacingPhone("business");
    return {
      phone,
      whatsapp: getWhatsAppPhone("business"),
      label: "Business contact",
    };
  },
  get owner() {
    const phone = getGuestFacingPhone("owner");
    return {
      phone,
      whatsapp: getWhatsAppPhone("owner"),
      label: "Owner (escalation only)",
    };
  },
} as const;

export const DEFAULT_CONTACT_CHANNEL: ContactChannel = "business";

export function getTelLink(channel: ContactChannel = DEFAULT_CONTACT_CHANNEL, options?: ContactPhoneOptions) {
  const p = getGuestFacingPhone(channel, options);
  return p ? `tel:+91${p}` : "";
}

export function getWhatsAppLink(channel: ContactChannel = DEFAULT_CONTACT_CHANNEL, options?: ContactPhoneOptions) {
  const p = getWhatsAppPhone(channel, options);
  // TASK-4300: wa.me requires the full international number. getWhatsAppPhone returns
  // a 10-digit Indian national number (country code stripped), so prepend 91 here —
  // without it the link resolves to "phone number is incorrect" / the wrong country.
  return p ? `https://wa.me/91${p}` : "";
}

export function formatDisplayNumber(channel: ContactChannel = DEFAULT_CONTACT_CHANNEL, options?: ContactPhoneOptions) {
  const p = getGuestFacingPhone(channel, options);
  return p ? `+91-${p}` : "";
}

/** Secondary marketplace phone (`7032493290`), strictly gated on marketplace surfaces (returns "" on white-label host sites). */
export function getMarketplaceSecondaryPhone(options?: ContactPhoneOptions): string {
  return isMarketplacePhoneSurface(options) ? MARKETPLACE_SECONDARY_PHONE : "";
}

export function getMarketplaceSecondaryTelLink(options?: ContactPhoneOptions): string {
  const p = getMarketplaceSecondaryPhone(options);
  return p ? `tel:+91${p}` : "";
}

export function getMarketplaceSecondaryWhatsAppLink(options?: ContactPhoneOptions): string {
  const p = getMarketplaceSecondaryPhone(options);
  return p ? `https://wa.me/91${p}` : "";
}

export function formatMarketplaceSecondaryNumber(options?: ContactPhoneOptions): string {
  const p = getMarketplaceSecondaryPhone(options);
  return p ? `+91-${p}` : "";
}
