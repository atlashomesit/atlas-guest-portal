import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  recordMarketplaceFunnelEvent,
  getOrCreateFunnelSessionId,
  resetFunnelDedupeForTests,
} from './marketplaceFunnel';

describe('MKT-079: marketplaceFunnel', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ recorded: 1 }) });
    window.sessionStorage.clear();
    resetFunnelDedupeForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('posts SearchImpression with listingIds, city, and sessionId to /marketplace/events', async () => {
    await recordMarketplaceFunnelEvent({
      eventType: 'SearchImpression',
      listingIds: [101, 102, 103],
      city: 'Hyderabad',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/marketplace/events');
    expect(init.method).toBe('POST');
    const body = JSON.parse(init.body);
    expect(body.eventType).toBe('SearchImpression');
    expect(body.listingIds).toEqual([101, 102, 103]);
    expect(body.city).toBe('Hyderabad');
    expect(typeof body.sessionId).toBe('string');
    expect(body.sessionId.length).toBeGreaterThan(0);
  });

  it('deduplicates identical SearchImpression batches within the same session', async () => {
    await recordMarketplaceFunnelEvent({
      eventType: 'SearchImpression',
      listingIds: [101, 102],
      city: 'Goa',
    });
    await recordMarketplaceFunnelEvent({
      eventType: 'SearchImpression',
      listingIds: [101, 102],
      city: 'Goa',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('posts ListingOpen and BookingStarted with listingId', async () => {
    await recordMarketplaceFunnelEvent({
      eventType: 'ListingOpen',
      listingId: 55,
    });
    await recordMarketplaceFunnelEvent({
      eventType: 'BookingStarted',
      listingId: 55,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      eventType: 'ListingOpen',
      listingId: 55,
    });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({
      eventType: 'BookingStarted',
      listingId: 55,
    });
  });

  it('does not throw when fetch rejects', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network down'));
    await expect(
      recordMarketplaceFunnelEvent({ eventType: 'ListingOpen', listingId: 77 }),
    ).resolves.toBeUndefined();
  });

  it('reuses a stable sessionId across calls', () => {
    const a = getOrCreateFunnelSessionId();
    const b = getOrCreateFunnelSessionId();
    expect(a).toBe(b);
  });
});
