import { isDataSaverPreferred } from './DataSaverBanner';
import { fetchListingById } from '@/api/listingClient';

// PERF-126: speculatively prefetch the property pages a guest is likely to tap next.
// Browsers that support the Speculation Rules API fetch the listed same-origin URLs at
// "moderate" eagerness (on hover / pointer-down near a link). Browsers without support
// ignore the script element, so nothing breaks there.
// Data-saver guests (navigator.connection.saveData, or 2g/slow-2g) never get a prefetch.

export const SPECULATION_RULES_SCRIPT_ID = 'atlas-speculation-rules';
export const SPECULATION_RULES_MAX_URLS = 6;

export interface SpeculationNavigatorLike {
  connection?: { saveData?: boolean; effectiveType?: string };
}

export function cleanSpeculationUrls(urls: string[]): string[] {
  return Array.from(new Set(urls.filter((u) => typeof u === 'string' && u.startsWith('/'))))
    .slice(0, SPECULATION_RULES_MAX_URLS);
}

export function buildSpeculationRules(urls: string[]): string {
  return JSON.stringify({
    prefetch: [{ source: 'list', urls: cleanSpeculationUrls(urls), eagerness: 'moderate' }],
  });
}

// Returns true when a speculation rules script was written into the document.
export function installSpeculationRules(
  urls: string[],
  nav: SpeculationNavigatorLike | null | undefined = typeof navigator !== 'undefined'
    ? (navigator as unknown as SpeculationNavigatorLike)
    : null,
  doc: Document | null = typeof document !== 'undefined' ? document : null,
): boolean {
  if (!doc || !doc.head) return false;
  const existing = doc.getElementById(SPECULATION_RULES_SCRIPT_ID);
  if (isDataSaverPreferred(nav)) {
    existing?.remove();
    return false;
  }
  if (cleanSpeculationUrls(urls).length === 0) {
    existing?.remove();
    return false;
  }
  const script = existing ?? doc.createElement('script');
  script.id = SPECULATION_RULES_SCRIPT_ID;
  script.setAttribute('type', 'speculationrules');
  script.textContent = buildSpeculationRules(urls);
  if (!existing) doc.head.appendChild(script);
  return true;
}

export const LISTING_API_PREFETCH_MAX = 3;

// PERF-126 (API half): warm the shared dedupedJsonFetch cache with the listing detail GET for the
// first few visible cards, so the property page's own fetchListingById joins an in-flight or fresh
// response. Never under Save-Data / 2g. Failures are swallowed (best-effort).
export function prefetchListingDetails(
  ids: Array<number | string>,
  nav: SpeculationNavigatorLike | null | undefined = typeof navigator !== 'undefined'
    ? (navigator as unknown as SpeculationNavigatorLike)
    : null,
  fetcher: (id: number | string) => Promise<unknown> = (id) => fetchListingById(id),
): number {
  if (isDataSaverPreferred(nav)) return 0;
  const unique = Array.from(new Set(ids.filter((i) => i !== null && i !== undefined && `${i}` !== '')))
    .slice(0, LISTING_API_PREFETCH_MAX);
  for (const id of unique) {
    try {
      void Promise.resolve(fetcher(id)).catch(() => undefined);
    } catch {
      // best-effort
    }
  }
  return unique.length;
}
