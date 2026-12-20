/** Listing imagery for this product ships from this account (public-read container). */
const ALLOWED_AZURE_BLOB_HOSTS = new Set(["atlashomestorage.blob.core.windows.net"]);

/** GUEST-189: external OTA CDN hosts proxied same-origin via `/img` to avoid browser ORB blocks. */
const PROXIED_EXTERNAL_IMAGE_HOSTS = new Set(["a0.muscache.com"]);

/** Same-origin Cloudflare Pages Function — TASK-7821 transforming CDN. */
export const GUEST_IMAGE_PROXY_PATH = "/img";

export const GUEST_IMAGE_SRCSET_WIDTHS = [480, 768, 1200] as const;

/**
 * Block arbitrary Azure blob hosts (private tenants / accidental URLs). Allow the
 * canonical listing-images account so cards and galleries can load real photos.
 */
export function isBlockedGuestImageUrl(url: string): boolean {
  const t = (url ?? "").trim();
  if (!t) return true;
  try {
    const base = typeof window !== "undefined" ? window.location.origin : "https://local.invalid";
    const u = new URL(t, base);
    if (
      u.protocol !== "https:" &&
      u.protocol !== "http:" &&
      u.protocol !== "data:" &&
      u.protocol !== "blob:"
    ) {
      return true;
    }
    if (u.protocol === "data:" && !/^data:image\/(png|jpe?g|webp|avif|gif);/i.test(t)) {
      return true;
    }
    if (!u.hostname.includes("blob.core.windows.net")) return false;
    return !ALLOWED_AZURE_BLOB_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

export function sanitizeGuestImageUrl(url: string | undefined | null): string | undefined {
  const s = (url ?? "").trim();
  if (!s) return undefined;
  if (isBlockedGuestImageUrl(s)) return undefined;
  return s;
}

export function filterGuestImageUrls(urls: readonly string[] | undefined | null): string[] {
  if (!urls?.length) return [];
  return urls.map((s) => s.trim()).filter(Boolean).filter((u) => !isBlockedGuestImageUrl(u));
}

function isProxiedGuestImageUrl(url: string): boolean {
  try {
    const base = typeof window !== "undefined" ? window.location.origin : "https://local.invalid";
    const u = new URL(url, base);
    if (u.protocol !== "https:") return false;
    if (u.username || u.password || u.port) return false;
    const host = u.hostname.toLowerCase();
    return ALLOWED_AZURE_BLOB_HOSTS.has(host) || PROXIED_EXTERNAL_IMAGE_HOSTS.has(host);
  } catch {
    return false;
  }
}

/**
 * TASK-7821 / GUEST-189: rewrite allowlisted Azure blob and external OTA CDN (`a0.muscache.com`)
 * URLs through the same-origin `/img` proxy so Cloudflare Image Resizing transforms bytes and
 * cross-origin ORB blocking cannot break cover cards. Query-param `?w=` on the blob host is a
 * no-op (TASK-7433) — never emit that as the src.
 *
 * Other external URLs are returned unchanged (still gated by sanitize).
 */
export function toTransformedGuestImageUrl(
  url: string | undefined | null,
  width?: number,
): string | undefined {
  const safe = sanitizeGuestImageUrl(url);
  if (!safe) return undefined;
  if (!isProxiedGuestImageUrl(safe)) return safe;
  const params = new URLSearchParams();
  params.set("u", safe);
  if (typeof width === "number" && Number.isFinite(width) && width > 0) {
    params.set("w", String(Math.round(width)));
  }
  return `${GUEST_IMAGE_PROXY_PATH}?${params.toString()}`;
}

/** Responsive srcset against the transforming proxy — never against the raw blob. */
export function buildGuestImageSrcSet(
  url: string | undefined | null,
  widths: readonly number[] = GUEST_IMAGE_SRCSET_WIDTHS,
): string | undefined {
  const safe = sanitizeGuestImageUrl(url);
  if (!safe || !isProxiedGuestImageUrl(safe)) return undefined;
  return widths
    .map((width) => `${toTransformedGuestImageUrl(safe, width)} ${width}w`)
    .join(", ");
}
