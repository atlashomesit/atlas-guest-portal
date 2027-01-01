/**
 * Resolves tenant slug for X-Tenant-Slug header.
 * Priority: (1) domain-resolved slug from /tenant/from-domain API call on boot,
 *           (2) runtime config tenantKey (set in /.well-known/atlas-runtime-config.json).
 */

// Set by resolveFromDomain() in tenantContext.ts during app boot.
let _domainResolvedSlug: string | null = null;
let _marketplaceMode = false;

const MARKETPLACE_SESSION_STORAGE_KEY = 'atlas_marketplace_mode';

function getSessionMarketplaceMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage?.getItem(MARKETPLACE_SESSION_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function setSessionMarketplaceMode(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (enabled) {
      window.sessionStorage?.setItem(MARKETPLACE_SESSION_STORAGE_KEY, 'true');
    } else {
      window.sessionStorage?.removeItem(MARKETPLACE_SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage unavailable
  }
}

export function setDomainResolvedSlug(slug: string): void {
  _domainResolvedSlug = slug;
}

export function setMarketplaceMode(enabled: boolean): void {
  _marketplaceMode = enabled;
  setSessionMarketplaceMode(enabled);
}

/** Test-only: clear boot-time resolution state (module state outlives test files under isolate:false). */
export function _resetTenantResolutionForTests(): void {
  _domainResolvedSlug = null;
  _marketplaceMode = false;
  setSessionMarketplaceMode(false);
}

function hasMarketplaceBrandParam(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const search = window.location?.search ?? '';
    if (search) {
      const isBrand = new URLSearchParams(search).get('brand')?.trim().toLowerCase() === 'atlastays';
      if (isBrand) {
        setSessionMarketplaceMode(true);
        return true;
      }
    }
    return getSessionMarketplaceMode();
  } catch {
    return false;
  }
}

export function isMarketplaceMode(): boolean {
  return _marketplaceMode || getSessionMarketplaceMode() || hasMarketplaceBrandParam();
}

/** Hostnames that render the multi-tenant marketplace homepage (atlastays.com apex). */
const MARKETPLACE_HOSTS = new Set([
  'atlastays.com',
  'www.atlastays.com',
  'dev.atlastays.com',
  'qa.atlastays.com',
]);

/** True when the hostname is the marketplace apex (used as boot fallback before API deploy). */
export function isMarketplaceHostname(hostname?: string): boolean {
  const host = (hostname ?? getHostname()).toLowerCase();
  return MARKETPLACE_HOSTS.has(host);
}

/**
 * True for a host that is meant to be one tenant's own site: `<label>.atlastays.com`, but not the
 * marketplace hosts above. The label is not the tenant slug; only /tenants/from-domain knows the owner.
 */
export function isAtlastaysTenantSubdomain(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host.endsWith('.atlastays.com') && !MARKETPLACE_HOSTS.has(host);
}

/**
 * Marketplace aggregate UI (homepage, Airbnb search bar) is shown only on Atlastays apex
 * domains — not on tenant white-label / custom domains. Local dev hosts are allowed for testing.
 */
export function isAtlastaysMarketplaceSurface(hostname?: string): boolean {
  if (isMarketplaceHostname(hostname) || hasMarketplaceBrandParam()) return true;
  return (import.meta.env.DEV || import.meta.env.MODE === 'development') && isLocalDev();
}

/** @deprecated Use isAtlastaysMarketplaceSurface — kept for callers that only checked hostname. */
export function isMarketplaceHostnameOnly(hostname?: string): boolean {
  return isMarketplaceHostname(hostname);
}

function getHostname(): string {
  if (typeof window === 'undefined') return '';
  return (window.location?.hostname ?? '').toLowerCase();
}

export function isLocalDev(): boolean {
  const host = getHostname();
  return host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local');
}

/** @deprecated Tenant is not derived from subdomain; use resolveFromDomain() boot-time call instead. */
export function getTenantSlugFromHostname(): string | null {
  return null;
}

export type TenantResolverOptions = {
  fallbackSlug?: string | null;
};

/**
 * Returns the tenant slug to send as X-Tenant-Slug.
 * Priority: (1) domain-resolved slug (from /tenant/from-domain boot call),
 *           (2) fallbackSlug (runtime config tenantKey).
 */
export function getTenantSlug(options: TenantResolverOptions = {}): string | null {
  if (_domainResolvedSlug) return _domainResolvedSlug;
  const fallback = options.fallbackSlug ?? null;
  return typeof fallback === 'string' && fallback.trim() ? fallback.trim() : null;
}
