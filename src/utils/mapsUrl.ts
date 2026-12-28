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

export type GoogleMapsLinkPrecision = "pin" | "approx";

export interface ResolvedGoogleMapsLink {
  href: string | null;
  precision: GoogleMapsLinkPrecision;
}

export interface BuildGoogleMapsDirectionsHrefArgs {
  googleMapsUrl?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  placeName?: string | null;
  fallbackLatitude?: number | null;
  fallbackLongitude?: number | null;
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

function isValidCoordinates(lat?: number | null, lng?: number | null): lat is number {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    !(lat === 0 && lng === 0) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  );
}

/**
 * TASK-10300081: Resolve Google Maps link AND whether it targets an exact pin
 * ('pin': verified googleMapsUrl or GPS coordinates) vs an approximate text query ('approx').
 */
export function resolveGoogleMapsLink(args: BuildGoogleMapsHrefArgs): ResolvedGoogleMapsLink {
  const trimmedUrl = (args.googleMapsUrl ?? "").trim();
  if (trimmedUrl && isSafeHttpUrl(trimmedUrl)) {
    return { href: trimmedUrl, precision: "pin" };
  }

  const lat = args.latitude;
  const lng = args.longitude;
  if (isValidCoordinates(lat, lng)) {
    return {
      href: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
      precision: "pin",
    };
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

  if (!query) return { href: null, precision: "approx" };
  return {
    href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`,
    precision: "approx",
  };
}

export function buildGoogleMapsHref(args: BuildGoogleMapsHrefArgs): string | null {
  return resolveGoogleMapsLink(args).href;
}

/**
 * TASK-10300081: Central Google Maps directions/search helper for nearby local-area pins.
 * Prefers safe http(s) googleMapsUrl -> exact GPS directions -> place name search (optionally centered).
 */
export function buildGoogleMapsDirectionsHref(args: BuildGoogleMapsDirectionsHrefArgs): string | null {
  const trimmedUrl = (args.googleMapsUrl ?? "").trim();
  if (trimmedUrl && isSafeHttpUrl(trimmedUrl)) {
    return trimmedUrl;
  }

  const lat = args.latitude;
  const lng = args.longitude;
  if (isValidCoordinates(lat, lng)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  }

  const name = (args.placeName ?? "").trim();
  if (!name) return null;

  const fbLat = args.fallbackLatitude;
  const fbLng = args.fallbackLongitude;
  if (isValidCoordinates(fbLat, fbLng)) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}&center=${fbLat},${fbLng}`;
  }

  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}`;
}
