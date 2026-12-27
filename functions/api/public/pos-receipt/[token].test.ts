import { describe, it, expect, vi, afterEach } from 'vitest';
import { onRequestGet } from './[token]';

describe('STAY-004: functions/api/public/pos-receipt/[token] Cloudflare Pages proxy', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('proxies host-domain POS receipt HTML to Atlas.Api with no-store and omits X-Tenant-Slug', async () => {
    const receiptHtml = '<!doctype html><html><body><h1>Destiny Leisure</h1><p>Order POS-1001</p></body></html>';
    const fetchMock = vi.fn(async () =>
      new Response(receiptHtml, {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
        },
      }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const req = new Request('https://destiny-leisure.atlastays.com/api/public/pos-receipt/tok-abc.123', {
      headers: {
        Accept: 'text/html',
        'X-Tenant-Slug': 'atlas',
      },
    });

    const res = await onRequestGet({
      request: req,
      params: { token: 'tok-abc.123' },
      env: { API_BASE_URL: 'https://api.atlaspms.in/' },
    });

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.text()).toBe(receiptHtml);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [targetUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(targetUrl).toBe('https://api.atlaspms.in/api/public/pos-receipt/tok-abc.123');

    const headers = init.headers as Record<string, string>;
    expect(headers['X-Tenant-Slug']).toBeUndefined();
    expect(headers['x-tenant-slug']).toBeUndefined();
    expect(headers['Accept']).toBe('text/html');
  });

  it('URL-encodes the token and preserves upstream 404 status, Content-Type, and Cache-Control: no-store', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ message: 'This link is not valid any more.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const res = await onRequestGet({
      request: new Request('https://stay.destinyleisure.in/api/public/pos-receipt/a+b/c'),
      params: { token: 'a+b/c' },
      env: { ATLAS_API_BASE_URL: 'https://api.atlaspms.in' },
    });

    expect(res.status).toBe(404);
    expect(res.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toEqual({ message: 'This link is not valid any more.' });

    const [targetUrl] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(targetUrl).toBe('https://api.atlaspms.in/api/public/pos-receipt/a%2Bb%2Fc');
  });

  it('falls back to pathname token when params is absent and returns 404 when token is empty', async () => {
    const fetchMock = vi.fn(async () =>
      new Response('<html>ok</html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const okRes = await onRequestGet({
      request: new Request('https://stay.destinyleisure.in/api/public/pos-receipt/path-tok-99'),
      env: { VITE_API_BASE_URL: 'https://api.atlaspms.in' },
    });
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('Cache-Control')).toBe('no-store');
    expect((fetchMock.mock.calls[0] as [string])[0]).toBe('https://api.atlaspms.in/api/public/pos-receipt/path-tok-99');

    const emptyRes = await onRequestGet({
      request: new Request('https://stay.destinyleisure.in/api/public/pos-receipt/'),
      params: { token: '   ' },
      env: { API_BASE_URL: 'https://api.atlaspms.in' },
    });
    expect(emptyRes.status).toBe(404);
    expect(emptyRes.headers.get('Cache-Control')).toBe('no-store');
  });

  it('returns 502 with Cache-Control: no-store when upstream fetch fails', async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error('upstream unreachable');
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const res = await onRequestGet({
      request: new Request('https://destiny-leisure.atlastays.com/api/public/pos-receipt/tok-502'),
      params: { token: 'tok-502' },
      env: { API_BASE_URL: 'https://api.atlaspms.in' },
    });

    expect(res.status).toBe(502);
    expect(res.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toEqual({ error: 'pos_receipt_upstream_unavailable' });
  });
});
