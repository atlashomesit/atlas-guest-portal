import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearRuntimeConfig, setRuntimeConfig } from '@/runtime-config';
import {
  GUEST_BREAKDOWN_TIMEOUT_MS,
  GuestPriceBreakdownTimeoutError,
  clearGuestPriceBreakdownCache,
  fetchGuestPriceBreakdown,
} from './pricingClient';

const ok = () =>
  new Response(JSON.stringify({ baseAmount: 3000, finalAmount: 3000, gstPercent: 0, gstAmount: 0, nights: 1 }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

beforeEach(() => {
  clearGuestPriceBreakdownCache();
  setRuntimeConfig({ apiBaseUrl: 'https://api.test' });
});
afterEach(() => {
  clearRuntimeConfig();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('GUEST-193 guest-breakdown cache, sharing and timeout', () => {
  it('answers a revisit from a 30s cache with no second request', async () => {
    const f = vi.fn(async () => ok());
    vi.stubGlobal('fetch', f);
    await fetchGuestPriceBreakdown(1, '2026-12-25', '2026-12-26', undefined, 7, 2, 't');
    const again = await fetchGuestPriceBreakdown(1, '2026-12-25', '2026-12-26', undefined, 7, 2, 't');
    expect(again.finalAmount).toBe(3000);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('never serves another stay or plan from the cache (GUEST-048 isolation)', async () => {
    const f = vi.fn(async () => ok());
    vi.stubGlobal('fetch', f);
    await fetchGuestPriceBreakdown(1, '2026-12-25', '2026-12-26', undefined, 7, 2, 't');
    await fetchGuestPriceBreakdown(1, '2026-12-27', '2026-12-28', undefined, 7, 2, 't');
    await fetchGuestPriceBreakdown(1, '2026-12-25', '2026-12-26', undefined, 8, 2, 't');
    await fetchGuestPriceBreakdown(1, '2026-12-25', '2026-12-26', undefined, 7, 3, 't');
    expect(f).toHaveBeenCalledTimes(4);
  });

  it('an explicit retry bypasses the cache', async () => {
    const f = vi.fn(async () => ok());
    vi.stubGlobal('fetch', f);
    await fetchGuestPriceBreakdown(1, '2026-12-25', '2026-12-26');
    await fetchGuestPriceBreakdown(1, '2026-12-25', '2026-12-26', undefined, null, null, null, null, null, null, { bypassCache: true });
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('shares one in-flight request, and a caller that moves on does not abort it (no ERR_ABORTED)', async () => {
    let resolveFetch!: (r: Response) => void;
    let seenSignal: AbortSignal | undefined;
    const f = vi.fn((_u: string, init?: RequestInit) => {
      seenSignal = init?.signal ?? undefined;
      return new Promise<Response>((res) => { resolveFetch = res; });
    });
    vi.stubGlobal('fetch', f);
    const first = new AbortController();
    const p1 = fetchGuestPriceBreakdown(1, '2026-12-25', '2026-12-26', first.signal);
    const p1Settled = p1.catch((e) => e);
    const p2 = fetchGuestPriceBreakdown(1, '2026-12-25', '2026-12-26');
    first.abort();
    expect(((await p1Settled) as Error).name).toBe('AbortError');
    expect(seenSignal?.aborted).toBe(false);
    resolveFetch(ok());
    expect((await p2).finalAmount).toBe(3000);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('a slow quote ends in a timeout error, not an endless wait', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn((_u: string, init?: RequestInit) => new Promise<Response>((_res, rej) => {
      init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')));
    })));
    const p = fetchGuestPriceBreakdown(1, '2026-12-25', '2026-12-26').catch((e) => e);
    await vi.advanceTimersByTimeAsync(GUEST_BREAKDOWN_TIMEOUT_MS + 1);
    expect(await p).toBeInstanceOf(GuestPriceBreakdownTimeoutError);
  });
});
