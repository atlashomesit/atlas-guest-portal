/**
 * GUEST-166: Normalize and read the exact booking website domain (`originHost`)
 * so direct, marketplace, embed, day-use, and funnel traffic carry canonical host attribution.
 *
 * Returns lowercase hostname stripped of leading `www.` and trailing `.`, or `undefined`
 * when unavailable (e.g. SSR or blank hostname).
 */
export function normalizeOriginHost(hostname: string | null | undefined): string | undefined {
  if (typeof hostname !== 'string') return undefined;
  const normalized = hostname.trim().toLowerCase().replace(/^www\./, '').replace(/\.+$/, '');
  return normalized.length > 0 ? normalized : undefined;
}

export function getCurrentOriginHost(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    return normalizeOriginHost(window.location?.hostname);
  } catch {
    return undefined;
  }
}
