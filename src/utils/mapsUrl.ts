/**
 * TASK-10300076: Pin-first Google Maps link builder for guest stay confirmation,
 * pre-arrival briefing, printable stay guides, and shared trip summaries.
 *
 * Precedence:
 *  1. Host-configured `googleMapsUrl` (only valid http:// or https:// URLs — blocks javascript:, data:, etc.)
 *  2. Exact GPS pin `(latitude, longitude)` when finite, in-range, and not `(0, 0)`
 *  3. Address / property name text search (`${propertyName}, ${propertyAddress}` when name is not already in address)
 *  4. `null` when nothing usable is present
 */

export interface BuildGoogleMapsHrefArgs {
  googleMapsUrl?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  propertyName?: string | null;
  propertyAddress?: string | null;
}

function isSafeHttpUrl(raw: string): boolean {
  if (!/^https?:\/\//i.test(raw)) return false;
  try {
    const parsed = new URL(raw);
    return (parsed.protocol === "https:" || parsed.protocol === "http:") && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function buildGoogleMapsHref(args: BuildGoogleMapsHrefArgs): string | null {
  const trimmedUrl = (args.googleMapsUrl ?? "").trim();
  if (trimmedUrl && isSafeHttpUrl(trimmedUrl)) {
    return trimmedUrl;
  }

  const lat = args.latitude;
  const lng = args.longitude;
  if (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    !(lat === 0 && lng === 0) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  }

  const name = (args.propertyName ?? "").trim();
  const address = (args.propertyAddress ?? "").trim();
  let query = "";
  if (address && name) {
    query = address.toLowerCase().includes(name.toLowerCase()) ? address : `${name}, ${address}`;
  } else if (address) {
    query = address;
  } else if (name) {
    query = name;
  }

  if (!query) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
