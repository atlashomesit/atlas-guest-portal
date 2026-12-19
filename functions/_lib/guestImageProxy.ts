/**
 * TASK-7821 — allowlist + clamp helpers for the `/img` transform proxy.
 * Kept free of Workers runtime APIs so vitest can cover the security gates.
 */

export const ALLOWED_BLOB_HOSTS = new Set(["atlashomestorage.blob.core.windows.net"]);

/** GUEST-189: trusted external listing-image CDNs safe to proxy same-origin to prevent ORB blocks. */
export const ALLOWED_EXTERNAL_IMAGE_HOSTS = new Set(["a0.muscache.com"]);

export const ALLOWED_PROXY_IMAGE_HOSTS = new Set([
  ...ALLOWED_BLOB_HOSTS,
  ...ALLOWED_EXTERNAL_IMAGE_HOSTS,
]);

export const MIN_TRANSFORM_WIDTH = 160;
export const MAX_TRANSFORM_WIDTH = 1600;
export const DEFAULT_TRANSFORM_WIDTH = 768;

function isAllowedHostUrl(raw: string, allowedHosts: ReadonlySet<string>): boolean {
  const t = (raw ?? "").trim();
  if (!t) return false;
  try {
    const u = new URL(t);
    if (u.protocol !== "https:") return false;
    if (!allowedHosts.has(u.hostname.toLowerCase())) return false;
    if (u.username || u.password) return false;
    if (u.port) return false;
    if (!u.pathname || u.pathname === "/") return false;
    return true;
  } catch {
    return false;
  }
}

export function isAllowedBlobImageUrl(raw: string): boolean {
  return isAllowedHostUrl(raw, ALLOWED_BLOB_HOSTS);
}

/** SSRF-safe allowlist for `/img` proxy: canonical Azure blob + trusted HTTPS listing CDNs only. */
export function isAllowedProxyImageUrl(raw: string): boolean {
  return isAllowedHostUrl(raw, ALLOWED_PROXY_IMAGE_HOSTS);
}

export function clampTransformWidth(raw: string | null | undefined): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_TRANSFORM_WIDTH;
  return Math.min(MAX_TRANSFORM_WIDTH, Math.max(MIN_TRANSFORM_WIDTH, Math.round(n)));
}
