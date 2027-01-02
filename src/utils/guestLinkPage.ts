/**
 * A booking page a guest opened from a message carries no atlastays.com selling: the guest may have booked on
 * Booking.com or Airbnb, and came for their own stay. `AppWrapper` decides; pages read `useIsGuestLinkPage()`.
 */
import { createContext, useContext } from "react";
import { matchPath } from "react-router-dom";

/** The guest addresses our messages send. `keys`: the address only counts when it carries one of these. */
const GUEST_LINKS: ReadonlyArray<{ path: string; keys?: readonly string[] }> = [
  { path: "/booking/:bookingId", keys: ["t", "ct"] },
  { path: "/booking/:bookingId/deposit", keys: ["t"] },
  { path: "/check-in/:bookingRef", keys: ["t", "token", "guestToken"] },
  { path: "/checkin/:bookingRef", keys: ["t", "token", "guestToken"] },
  { path: "/pre-arrival", keys: ["token"] },
  { path: "/house-rules/:bookingRef" },
  { path: "/your-booking" },
  { path: "/your-booking/:token" },
  { path: "/find-booking" },
  { path: "/pay/:token" },
  { path: "/trip-summary/:shareToken" },
  { path: "/guide/:tenantSlug/:listingId" },
  { path: "/privacy", keys: ["stayHost", "stay"] },
  { path: "/privacy-policy", keys: ["stayHost", "stay"] },
  { path: "/terms", keys: ["stayHost", "stay"] },
  { path: "/terms-and-conditions", keys: ["stayHost", "stay"] },
];

/**
 * TASK-10300077 / STAY-008-FE: All 13+ guest post-booking, check-in, lookup, payment, and stay routes
 * that belong to the individual host rather than the Atlastays marketplace discovery surface.
 */
export const GUEST_STAY_ROUTE_REGEX =
  /^\/(booking|check-?in|your-booking|find-booking|pay|pre-arrival|stay-extension|house-rules|review|guide|trip-summary|kiosk|lobby)\b/i;

export function isGuestStayRoutePath(pathname: string): boolean {
  return GUEST_STAY_ROUTE_REGEX.test(pathname);
}

const GUIDE_SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * TASK-1040769: Extract the validated tenant slug from a public room QR guidebook route
 * (`/guide/:tenantSlug/:listingId`), or null on any other route.
 */
export function extractGuideRouteTenantSlug(pathname: string): string | null {
  const match = matchPath("/guide/:tenantSlug/:listingId", pathname);
  const raw = match?.params?.tenantSlug?.trim().toLowerCase() ?? "";
  return raw && GUIDE_SLUG_REGEX.test(raw) ? raw : null;
}

export function isGuestLink(pathname: string, search: string): boolean {
  const params = new URLSearchParams(search);
  return GUEST_LINKS.some(
    ({ path, keys }) => Boolean(matchPath(path, pathname)) && (!keys || keys.some((key) => Boolean(params.get(key)?.trim()))),
  );
}

export const GuestLinkPageContext = createContext(false);

export function useIsGuestLinkPage(): boolean {
  return useContext(GuestLinkPageContext);
}
