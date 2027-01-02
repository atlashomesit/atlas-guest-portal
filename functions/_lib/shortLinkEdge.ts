/**
 * Pure, environment-independent edge helpers for 1st-party branded short booking links (`/b/{code}`).
 *
 * Kept free of Cloudflare Workers globals and Node-only APIs so the same security validator runs
 * cleanly in Cloudflare Pages Functions (`functions/b/[code].ts`), Vite/SPA fallback
 * (`src/pages/ShortBookingLinkFallbackPage.tsx`), and Vitest unit tests.
 */

export interface ShortLinkOgMeta {
  title?: string | null;
  description?: string | null;
  image?: string | null;
  imageUrl?: string | null;
  siteName?: string | null;
}

export interface BuildShortLinkOgHtmlParams {
  codeUrl: string;
  targetUrl: string;
  og?: ShortLinkOgMeta | null;
}

const SOCIAL_UNFURLER_UA_RE =
  /whatsapp\/|facebookexternalhit|facebot|telegrambot|twitterbot|linkedinbot|slackbot|discordbot|applebot|embedly|skypeuripreview/i;

const VALID_HOSTNAME_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

/* eslint-disable atlas-brand/no-atlas-string-leak -- first-party short-link redirect host allowlist; never rendered to guests */
const FIRST_PARTY_ALLOWED_EXACT_HOSTS = new Set<string>([
  "atlastays.com",
  "atlashomestays.com",
  "www.atlashomestays.com",
]);
const FIRST_PARTY_ALLOWED_SUBDOMAIN_SUFFIX = ".atlastays.com";
/* eslint-enable atlas-brand/no-atlas-string-leak */

/**
 * Returns true when the User-Agent belongs to a social/messaging link-unfurling crawler that needs
 * an HTML Open Graph preview card instead of a bare HTTP 302 redirect.
 */
export function isSocialUnfurlerUserAgent(ua: string | null | undefined): boolean {
  if (!ua) return false;
  return SOCIAL_UNFURLER_UA_RE.test(ua);
}

/**
 * Sanitize a Host / X-Forwarded-Host header into a bare lowercase RFC 1123 hostname (no port,
 * slashes, `@`, or control characters). Returns empty string when invalid.
 */
export function normalizePublicHost(rawHost: string | null | undefined): string {
  const first = (rawHost ?? "").split(",")[0]?.trim().toLowerCase() ?? "";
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

function stripLeadingWww(hostname: string): string {
  if (hostname.startsWith("www.") && hostname.length > 4) {
    return hostname.slice(4);
  }
  return hostname;
}

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function hasRawAuthorityUserinfoOrBackslash(rawUrl: string): boolean {
  const schemeEnd = rawUrl.indexOf("://");
  if (schemeEnd === -1) return true;
  const afterScheme = rawUrl.slice(schemeEnd + 3);
  const authorityEnd = afterScheme.search(/[/?#]/);
  const authority = authorityEnd === -1 ? afterScheme : afterScheme.slice(0, authorityEnd);
  return authority.includes("@") || authority.includes("\\");
}

function isLoopbackHostname(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

/**
 * Defense-in-depth fail-closed validator for short-link redirect targets.
 *
 * Allows strictly `https:` (or `http:` ONLY on `localhost`/`127.0.0.1`), rejects any userinfo (`@`),
 * and restricts the target hostname to:
 *  - `atlastays.com`
 *  - `*.atlastays.com`
 *  - `atlashomestays.com`
 *  - `www.atlashomestays.com`
 *  - exact match with `requestPublicHost` (with leading `www.` stripped safely on both sides).
 */
export function isSafeShortLinkTargetUrl(
  targetUrl: string | null | undefined,
  requestPublicHost: string | null | undefined,
): boolean {
  if (typeof targetUrl !== "string") return false;
  const trimmed = targetUrl.trim();
  if (!trimmed || hasControlChars(trimmed)) return false;
  if (hasRawAuthorityUserinfoOrBackslash(trimmed)) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.username !== "" || parsed.password !== "") return false;

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || hostname.length > 253 || !VALID_HOSTNAME_RE.test(hostname)) {
    return false;
  }

  const isHttps = parsed.protocol === "https:";
  const isLocalHttp = parsed.protocol === "http:" && isLoopbackHostname(hostname);
  if (!isHttps && !isLocalHttp) return false;

  if (FIRST_PARTY_ALLOWED_EXACT_HOSTS.has(hostname)) {
    return true;
  }

  if (
    hostname.endsWith(FIRST_PARTY_ALLOWED_SUBDOMAIN_SUFFIX) &&
    hostname.length > FIRST_PARTY_ALLOWED_SUBDOMAIN_SUFFIX.length &&
    !hostname.startsWith(".")
  ) {
    return true;
  }

  const normalizedReqHost = stripLeadingWww(normalizePublicHost(requestPublicHost));
  if (normalizedReqHost && stripLeadingWww(hostname) === normalizedReqHost) {
    return true;
  }

  return false;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeUrlForHtmlAttribute(raw: string | null | undefined, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed || hasControlChars(trimmed) || hasRawAuthorityUserinfoOrBackslash(trimmed)) {
    return fallback;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.username !== "" || parsed.password !== "") return fallback;
    const hostname = parsed.hostname.toLowerCase();
    if (parsed.protocol === "https:" || (parsed.protocol === "http:" && isLoopbackHostname(hostname))) {
      return parsed.toString();
    }
    return fallback;
  } catch {
    return fallback;
  }
}

/**
 * Builds a minimal, strictly HTML-escaped 200 text/html Open Graph preview card for social
 * unfurlers with zero inline scripts and a safe `<meta http-equiv="refresh">` + fallback link.
 */
export function buildShortLinkOgHtml({ codeUrl, targetUrl, og }: BuildShortLinkOgHtmlParams): string {
  const safeTargetUrl = sanitizeUrlForHtmlAttribute(targetUrl, "/");
  const safeCodeUrl = sanitizeUrlForHtmlAttribute(codeUrl, safeTargetUrl);
  const safeImageUrl = sanitizeUrlForHtmlAttribute(og?.image ?? og?.imageUrl, "");

  const rawSiteName = (og?.siteName ?? "").trim();
  const rawTitle = (og?.title ?? "").trim() || rawSiteName || "Book Direct";
  const rawDescription =
    (og?.description ?? "").trim() ||
    (rawSiteName ? `Book directly with ${rawSiteName}.` : "View stay details and book directly.");
  const finalSiteName = rawSiteName || rawTitle;

  const escapedTitle = escapeHtml(rawTitle);
  const escapedDescription = escapeHtml(rawDescription);
  const escapedCodeUrl = escapeHtml(safeCodeUrl);
  const escapedTargetUrl = escapeHtml(safeTargetUrl);
  const escapedSiteName = escapeHtml(finalSiteName);
  const escapedImageUrl = safeImageUrl ? escapeHtml(safeImageUrl) : "";

  const ogImageTag = escapedImageUrl ? `  <meta property="og:image" content="${escapedImageUrl}" />\n` : "";
  const twitterImageTag = escapedImageUrl ? `  <meta name="twitter:image" content="${escapedImageUrl}" />\n` : "";

  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '  <meta charset="utf-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1" />',
    `  <title>${escapedTitle}</title>`,
    '  <meta name="robots" content="noindex, nofollow" />',
    `  <meta name="description" content="${escapedDescription}" />`,
    '  <meta property="og:type" content="website" />',
    `  <meta property="og:title" content="${escapedTitle}" />`,
    `  <meta property="og:description" content="${escapedDescription}" />`,
    `${ogImageTag}  <meta property="og:url" content="${escapedCodeUrl}" />`,
    `  <meta property="og:site_name" content="${escapedSiteName}" />`,
    '  <meta name="twitter:card" content="summary_large_image" />',
    `  <meta name="twitter:title" content="${escapedTitle}" />`,
    `  <meta name="twitter:description" content="${escapedDescription}" />`,
    `${twitterImageTag}  <meta http-equiv="refresh" content="0;url=${escapedTargetUrl}" />`,
    "</head>",
    "<body>",
    `  <p>Redirecting to <a href="${escapedTargetUrl}">${escapedTitle}</a>...</p>`,
    "</body>",
    "</html>",
  ].join("\n");
}
