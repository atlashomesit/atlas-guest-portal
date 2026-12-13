/**
 * GUEST-101: Combined wording, label, and 393px mobile layout polish helpers
 * across Home, Search, and Listing Detail.
 */

export const MOBILE_393_CLASSNAMES = {
  pageContainer: 'mx-auto w-full max-w-6xl px-3 sm:px-6 overflow-x-hidden',
  cardTitle: 'text-base sm:text-lg font-semibold leading-snug break-words',
  priceRow: 'flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1',
  primaryCta: 'w-full sm:w-auto min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-xl',
} as const;

export function formatGuestCountLabel(adults: number, children = 0): string {
  const safeAdults = Math.max(1, Math.floor(adults));
  const safeChildren = Math.max(0, Math.floor(children));
  const total = safeAdults + safeChildren;
  if (safeChildren === 0) {
    return `${safeAdults} ${safeAdults === 1 ? 'guest' : 'guests'}`;
  }
  return `${total} guests (${safeAdults} ${safeAdults === 1 ? 'adult' : 'adults'}, ${safeChildren} ${safeChildren === 1 ? 'child' : 'children'})`;
}

export function formatNightsLabel(nights: number): string {
  const n = Math.max(1, Math.floor(nights));
  return `${n} ${n === 1 ? 'night' : 'nights'}`;
}

/**
 * GUEST-118: Deduplicate repeated city/region segments in comma-separated location pills
 * (e.g. "Munnar, Kerala, Munnar" -> "Munnar, Kerala").
 */
export function dedupeLocationCity(location: string): string {
  const parts = location
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const part of parts) {
    const key = part.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(part);
    }
  }
  return unique.join(', ');
}

/**
 * GUEST-118: Extract the host avatar initial from a display name, stripping any
 * "Listed by " prefix so "Listed by QA Fixture bnb" yields "Q", never "L".
 */
export function getHostAvatarInitial(displayName: string): string {
  const cleaned = displayName.replace(/^listed\s+by\s+/i, '').trim();
  return (cleaned.charAt(0) || 'H').toUpperCase();
}
