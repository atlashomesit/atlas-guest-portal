import { describe, it, expect, vi, afterEach } from 'vitest';
import { onRequestGet } from './availability';

describe('BNB-117: functions/api/public/availability Cloudflare Pages proxy', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('proxies *.atlastays.com subdomain with derived tenantSlug, X-Tenant-Slug, X-Forwarded-Host, and checkIn/checkOut params', async () => {
    const payload = { tenantSlug: 'hillside', availabilityStatus: 'verified', listings: [{ id: 1, available: true }] };
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const req = new Request('https://hillside.atlastays.com/api/public/availability?checkIn=2026-12-20&checkOut=2026-12-22', {
      headers: { 'x-forwarded-host': 'hillside.atlastays.com:443, cf-edge' },
    });
    const res = await onRequestGet({
      request: req,
      env: { API_BASE_URL: 'https://api.atlaspms.in/' },
    });

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('application/json');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=60');
    expect(await res.json()).toEqual(payload);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [targetUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const parsed = new URL(targetUrl);
    expect(parsed.origin + parsed.pathname).toBe('https://api.atlaspms.in/api/public/availability');
    expect(parsed.searchParams.get('tenantSlug')).toBe('hillside');
    expect(parsed.searchParams.get('checkIn')).toBe('2026-12-20');
    expect(parsed.searchParams.get('checkOut')).toBe('2026-12-22');

    const headers = init.headers as Record<string, string>;
    expect(headers['X-Forwarded-Host']).toBe('hillside.atlastays.com');
    expect(headers['X-Tenant-Slug']).toBe('hillside');
    expect(headers['Accept']).toBe('application/json');
  });

  it('proxies custom domain without inventing a slug and forwards normalized X-Forwarded-Host', async () => {
    const payload = { tenantSlug: 'custom-villa', availabilityStatus: 'verified', listings: [] };
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const req = new Request('https://stayhillside.in/api/public/availability?checkIn=2026-12-20&checkOut=2026-12-23', {
      headers: { 'x-forwarded-host': 'stayhillside.in:8443, proxy.local' },
    });
    const res = await onRequestGet({
      request: req,
      env: { ATLAS_API_BASE_URL: 'https://api.atlaspms.in' },
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(payload);
    const [targetUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const parsed = new URL(targetUrl);
    expect(parsed.searchParams.get('tenantSlug')).toBeNull();
    expect(parsed.searchParams.get('checkIn')).toBe('2026-12-20');
    const headers = init.headers as Record<string, string>;
    expect(headers['X-Forwarded-Host']).toBe('stayhillside.in');
    expect(headers['X-Tenant-Slug']).toBeUndefined();
  });

  it('respects explicit tenantSlug query param over host subdomain', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ tenantSlug: 'override-bnb', listings: [] }), { status: 200 }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const res = await onRequestGet({
      request: new Request('https://coastal.atlastay.in/api/public/availability?tenantSlug=override-bnb&checkIn=2026-12-20&checkOut=2026-12-21'),
      env: { VITE_API_BASE_URL: 'https://api.atlaspms.in' },
    });

    expect(res.status).toBe(200);
    const [targetUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const parsed = new URL(targetUrl);
    expect(parsed.searchParams.get('tenantSlug')).toBe('override-bnb');
    expect((init.headers as Record<string, string>)['X-Tenant-Slug']).toBe('override-bnb');
  });

  it('passes through exact upstream 404 JSON status without rewriting to 200', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ error: 'tenant_not_found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const res = await onRequestGet({
      request: new Request('https://unknown-host.example/api/public/availability?checkIn=2026-12-20&checkOut=2026-12-22'),
      env: { API_BASE_URL: 'https://api.atlaspms.in' },
    });

    expect(res.status).toBe(404);
    expect(res.headers.get('Content-Type')).toContain('application/json');
    expect(res.headers.get('Cache-Control')).not.toBe('public, max-age=60');
    expect(await res.json()).toEqual({ error: 'tenant_not_found' });
  });

  it('returns 502 JSON availability_upstream_unavailable on network failure', async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error('network down');
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const res = await onRequestGet({
      request: new Request('https://hillside.atlastays.com/api/public/availability?checkIn=2026-12-20&checkOut=2026-12-22'),
      env: { API_BASE_URL: 'https://api.atlaspms.in' },
    });

    expect(res.status).toBe(502);
    expect(res.headers.get('Content-Type')).toContain('application/json');
    expect(await res.json()).toEqual({ error: 'availability_upstream_unavailable' });
  });
});
