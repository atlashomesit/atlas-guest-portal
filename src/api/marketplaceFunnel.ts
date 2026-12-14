import { buildApiUrl } from './client';
import { getCurrentOriginHost } from '@/lib/originHost';

export type MarketplaceFunnelEventType =
  | 'SearchImpression'
  | 'ListingOpen'
  | 'BookingStarted';

export interface MarketplaceFunnelEventInput {
  eventType: MarketplaceFunnelEventType;
  listingId?: number;
  listingIds?: number[];
  city?: string | null;
  sessionId?: string;
}

const SESSION_STORAGE_KEY = 'atlas_mkt_funnel_session_id';
const sentImpressionKeys = new Set<string>();

export function getOrCreateFunnelSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (existing) return existing;
    const created = `mkt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, created);
    return created;
  } catch {
    return `mkt-${Date.now().toString(36)}`;
  }
}

export function resetFunnelDedupeForTests(): void {
  sentImpressionKeys.clear();
}

/**
 * MKT-079: Fire-and-forget telemetry to POST /marketplace/events
 * (handled by Atlas.Api MarketplaceFunnelController.RecordEvent).
 */
export async function recordMarketplaceFunnelEvent(
  input: MarketplaceFunnelEventInput,
): Promise<void> {
  const validListingId =
    typeof input.listingId === 'number' && Number.isFinite(input.listingId) && input.listingId > 0
      ? Math.trunc(input.listingId)
      : undefined;

  const validListingIds = Array.isArray(input.listingIds)
    ? Array.from(
        new Set(
          input.listingIds
            .map((id) => Number(id))
            .filter((id) => Number.isFinite(id) && id > 0)
            .map((id) => Math.trunc(id)),
        ),
      ).slice(0, 50)
    : undefined;

  if (!validListingId && (!validListingIds || validListingIds.length === 0)) {
    return;
  }

  const sessionId = input.sessionId || getOrCreateFunnelSessionId();
  const city = input.city?.trim() || undefined;

  if (input.eventType === 'SearchImpression') {
    const dedupeKey = `${sessionId}|${city || ''}|${(validListingIds ?? [validListingId]).join(',')}`;
    if (sentImpressionKeys.has(dedupeKey)) {
      return;
    }
    sentImpressionKeys.add(dedupeKey);
  }

  const originHost = getCurrentOriginHost();

  try {
    await fetch(buildApiUrl('/marketplace/events'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        eventType: input.eventType,
        listingId: validListingId,
        listingIds: validListingIds,
        city,
        sessionId,
        ...(originHost ? { originHost } : {}),
      }),
    });
  } catch {
    // Non-blocking analytics: never break guest navigation or checkout
  }
}
