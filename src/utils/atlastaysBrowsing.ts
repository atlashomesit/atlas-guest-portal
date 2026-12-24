// GUEST-202 / MKT-113: tells a guest browsing inside atlastays.com from one who opened a link a host shared.
// Both URLs carry ?tenant=, so the difference is where this page load started. Nothing is stored or sent.
const BROWSE_PATH = /^\/(search|destinations|explore|favorites|homestays-in-[a-z-]+)?\/?$/;

function isBrowsePage(url: URL): boolean {
  return BROWSE_PATH.test(url.pathname) && !url.searchParams.has("tenant");
}

/** True when this page load began on an atlastays.com browsing page, or was opened from one. */
export function isBrowsingAtlastays(): boolean {
  const entry = performance.getEntriesByType?.("navigation")[0]?.name || window.location.href;
  if (isBrowsePage(new URL(entry, window.location.origin))) return true;
  if (!document.referrer) return false;
  const from = new URL(document.referrer);
  return from.origin === window.location.origin && isBrowsePage(from);
}
