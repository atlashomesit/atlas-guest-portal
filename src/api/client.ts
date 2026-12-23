import { embedSurfaceHeaders, isEmbedSurface } from '@/tenant/embedSurface';
import { getApiBaseUrl, hasRuntimeConfig, getRuntimeConfig } from '@/runtime-config';
import {
  getTenantSlug,
  isAtlastaysMarketplaceSurface,
  isMarketplaceHostname,
  isMarketplaceMode,
} from '@/tenant/tenantResolver';
import { currentUrlTenantInput, resolveHonoredUrlTenant } from '@/tenant/urlTenantGuard';

const resolveApiBaseUrl = (): string | null => {
  const baseUrl = getApiBaseUrl();

  try {
    const url = new URL(baseUrl);
    return url.toString().replace(/\/$/, '');
  } catch (error) {
    console.error('[api] API base URL is invalid.', error);
    return null;
  }
};

/** Platform tenant used for marketplace-apex guest auth and other tenant-scoped APIs (TASK-7440). */
const PLATFORM_TENANT_SLUG = 'atlas';

/** Normalize a resolved slug into a real API tenant — never the "marketplace" sentinel. */
function toResolvableTenantSlug(slug: string | null | undefined): string | null {
  const trimmed = slug?.trim();
  if (!trimmed) return null;
  if (trimmed.toLowerCase() === 'marketplace') return PLATFORM_TENANT_SLUG;
  return trimmed;
}

/** Headers to attach to Atlas API requests when contract requires tenant (e.g. X-Tenant-Slug). */
export const getApiHeaders = (explicitTenant?: string | null): Record<string, string> => ({
  ...getTenantHeaders(explicitTenant),
  ...embedSurfaceHeaders(),
});

const getTenantHeaders = (explicitTenant?: string | null): Record<string, string> => {
  // TASK-102017: If caller provides an explicit tenant (e.g. holdTenantSlug from BookingContext), use it first.
  const explicit = toResolvableTenantSlug(explicitTenant);
  if (explicit) {
    return { 'X-Tenant-Slug': explicit };
  }

  // Marketplace detail pages pass ?tenant=<slug> so cross-host listings resolve the correct host tenant.
  // TASK-1040055: on a host's OWN site the host's tenant wins (see urlTenantGuard), so data and chrome never come from two tenants.
  if (typeof window !== 'undefined') {
    const urlTenant = toResolvableTenantSlug(resolveHonoredUrlTenant(currentUrlTenantInput()));
    if (urlTenant) {
      return { 'X-Tenant-Slug': urlTenant };
    }
  }

  // TASK-7440: marketplace apex must still send a resolvable tenant (platform "atlas").
  // Omitting the header made send-otp silently no-op with a fake 200. Never send the
  // sentinel slug "marketplace" — map it to the platform tenant instead.
  if (isMarketplaceMode()) {
    return { 'X-Tenant-Slug': PLATFORM_TENANT_SLUG };
  }

  // Priority matches tenantResolver: domain-resolved slug first, runtime config tenantKey only as
  // fallback. This lets a single deploy serve multiple tenants by hostname while still allowing
  // dev/staging to force a slug via ATLAS_TENANT_KEY when the hostname can't be resolved.
  const fallbackSlug = hasRuntimeConfig() ? getRuntimeConfig().tenantKey?.trim() : undefined;
  const slug = toResolvableTenantSlug(getTenantSlug({ fallbackSlug }));
  if (!slug) return {};
  return { 'X-Tenant-Slug': slug };
};

/**
 * Request headers the Atlas API's CORS layer permits on cross-origin browser calls.
 * MUST stay in sync with atlas-api's DynamicCorsMiddleware Access-Control-Allow-Headers. A header sent
 * from the browser but absent there makes the preflight fail, so the request never leaves the browser
 * (axios "Network Error") and checkout silently breaks. ('Accept' is CORS-safelisted — no server entry
 * needed.)
 */
export const CORS_ALLOWED_REQUEST_HEADERS = [
  'Content-Type',
  'Authorization',
  'X-Tenant-Slug',
  'X-Correlation-Id',
  'X-Request-Id',
  'Idempotency-Key',
  'X-Atlas-Surface',
] as const;

/**
 * DYN-165: True when the active storefront is the www.atlastays.com marketplace apex
 * (never true on <slug>.atlastays.com subdomains, custom domains or the /embed/* widgets).
 * Always corroborated server-side by Origin/Referer headers.
 */
export const isMarketplacePricingSurface = (): boolean =>
  !isEmbedSurface() && (isMarketplaceHostname() || (isMarketplaceMode() && isAtlastaysMarketplaceSurface()));

/**
 * DYN-165: Storefront-aware request headers for quote & comparison calls.
 * Preserves getApiHeaders() contract verbatim while tagging www.atlastays.com marketplace requests
 * with X-Atlas-Surface: marketplace (also verified server-side via Origin/Referer).
 */
export const getStorefrontPricingHeaders = (explicitTenant?: string | null): Record<string, string> => ({
  ...getApiHeaders(explicitTenant),
  ...(isMarketplacePricingSurface() ? { 'X-Atlas-Surface': 'marketplace' } : {}),
});

/** Headers for an idempotent JSON write to the API (Razorpay order create / booking hold). */
export const getOrderRequestHeaders = (
  idempotencyKey: string,
  explicitTenant?: string | null,
): Record<string, string> => ({
  ...getStorefrontPricingHeaders(explicitTenant),
  'Content-Type': 'application/json',
  'Accept': 'application/json',
  'Idempotency-Key': idempotencyKey,
});

export const buildApiUrl = (path: string): string => {
  const baseUrl = resolveApiBaseUrl();
  if (!baseUrl) {
    // Never return a relative path for API calls — they must go to the configured API origin (dev/prod).
    // Otherwise the request would hit the frontend origin and fail (dev "order not called" or wrong server).
    throw new Error(
      'API base URL is not configured. Ensure /.well-known/atlas-runtime-config.json has a valid apiBaseUrl.'
    );
  }

  try {
    return new URL(path, baseUrl).toString();
  } catch (error) {
    console.error('[api] Failed to build API URL.', { path, baseUrl, error });
    throw error;
  }
};

type ApiRequestConfig = {
  headers?: Record<string, string>;
  params?: Record<string, string | number | boolean | null | undefined>;
};

async function apiRequest<T = unknown>(
  method: string,
  path: string,
  body?: unknown,
  config?: ApiRequestConfig,
): Promise<{ data: T; status: number }> {
  const normalizedPath = path.startsWith('/api/') || path.startsWith('http') ? path : `/api${path.startsWith('/') ? path : `/${path}`}`;
  const url = new URL(buildApiUrl(normalizedPath));
  if (config?.params) {
    for (const [k, v] of Object.entries(config.params)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }
  }
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const headers: Record<string, string> = {
    ...getApiHeaders(),
    ...(isFormData || body === undefined ? {} : { 'Content-Type': 'application/json' }),
    ...(config?.headers ?? {}),
  };
  const res = await fetch(url.toString(), {
    method,
    headers,
    body: body === undefined ? undefined : isFormData ? (body as FormData) : JSON.stringify(body),
  });
  if (!res.ok) {
    const err = new Error(`API ${method} ${path} failed with ${res.status}`) as Error & { response?: { status: number; data: unknown } };
    err.response = { status: res.status, data: await res.json().catch(() => null) };
    throw err;
  }
  const text = await res.text();
  const data = (text ? JSON.parse(text) : null) as T;
  return { data, status: res.status };
}

export const api = {
  get: <T = unknown>(path: string, config?: ApiRequestConfig) => apiRequest<T>('GET', path, undefined, config),
  post: <T = unknown>(path: string, body?: unknown, config?: ApiRequestConfig) => apiRequest<T>('POST', path, body, config),
  put: <T = unknown>(path: string, body?: unknown, config?: ApiRequestConfig) => apiRequest<T>('PUT', path, body, config),
  patch: <T = unknown>(path: string, body?: unknown, config?: ApiRequestConfig) => apiRequest<T>('PATCH', path, body, config),
  delete: <T = unknown>(path: string, config?: ApiRequestConfig) => apiRequest<T>('DELETE', path, undefined, config),
};
