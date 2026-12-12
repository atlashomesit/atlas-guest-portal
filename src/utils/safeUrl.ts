/**
 * Validates redirect / link target URLs coming from API responses before passing
 * them to `window.location` or `<a href>`.
 *
 * Blocks `javascript:`, `data:`, `vbscript:`, protocol-relative `//host`, and
 * backslash-prefixed `/\host` bypasses.
 */

function isLocalhostHttp(url: URL): boolean {
  return (
    url.protocol === "http:" &&
    (url.hostname === "localhost" || url.hostname === "127.0.0.1")
  );
}

/**
 * Allows strictly `https:` absolute URLs (plus `http://localhost` / `http://127.0.0.1`
 * for local dev and tests). Returns the normalized URL string, or `null` if rejected.
 */
export function toSafeHttpsUrl(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  // Reject ASCII control characters that some parsers strip before scheme checks.
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || isLocalhostHttp(parsed)) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Allows either a safe same-origin relative path (starting with a single `/`,
 * never `//` or `/\`) or a safe `https:` URL (see `toSafeHttpsUrl`).
 */
export function toSafeRedirectUrl(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return null;
  }
  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return null;
    return trimmed;
  }
  return toSafeHttpsUrl(trimmed);
}
