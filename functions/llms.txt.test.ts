import { describe, it, expect, vi, afterEach } from 'vitest';
import { onRequestGet } from './llms.txt';

describe('BNB-109: functions/llms.txt Cloudflare Pages proxy', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('forwards normalized X-Forwarded-Host, derived ?slug=, and X-Tenant-Slug for *.atlastays.com subdomains', async () => {
    const fetchMock = vi.fn(async () => new Response('# Hillside B&B\n', { status: 200 }));
    global.fetch = fetchMock as unknown as typeof fetch;

    const req = new Request('https://hillside.atlastays.com/llms.txt', {
      headers: { 'x-forwarded-host': 'hillside.atlastays.com:443, cloudflare-edge.internal' },
    });
    const res = await onRequestGet({
      request: req,
      env: { API_BASE_URL: 'https://api.atlaspms.in/' },
    });

    expect(res.status).toBe(200);
    expect(await res.text()).toContain('# Hillside B&B');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.atlaspms.in/api/public/llms.txt?slug=hillside');
    const headers = init.headers as Record<string, string>;
    expect(headers['X-Forwarded-Host']).toBe('hillside.atlastays.com');
    expect(headers['X-Tenant-Slug']).toBe('hillside');
  });

  it('supports *.atlastay.in subdomains and excludes reserved subdomains like www/app/api/ops', async () => {
    const fetchMock = vi.fn(async () => new Response('# Coastal Stay\n', { status: 200 }));
    global.fetch = fetchMock as unknown as typeof fetch;

    await onRequestGet({
      request: new Request('https://coastal.atlastay.in/llms.txt'),
      env: { API_BASE_URL: 'https://api.atlaspms.in' },
    });
    const [url1, init1] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url1).toBe('https://api.atlaspms.in/api/public/llms.txt?slug=coastal');
    expect((init1.headers as Record<string, string>)['X-Tenant-Slug']).toBe('coastal');

    await onRequestGet({
      request: new Request('https://www.atlastays.com/llms.txt'),
      env: { API_BASE_URL: 'https://api.atlaspms.in' },
    });
    const [url2, init2] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url2).toBe('https://api.atlaspms.in/api/public/marketplace/llms.txt');
    expect((init2.headers as Record<string, string>)['X-Tenant-Slug']).toBeUndefined();

    await onRequestGet({
      request: new Request('https://app.atlastays.com/llms.txt'),
      env: { API_BASE_URL: 'https://api.atlaspms.in' },
    });
    const [url3, init3] = fetchMock.mock.calls[2] as [string, RequestInit];
    expect(url3).toBe('https://api.atlaspms.in/api/public/llms.txt');
    expect((init3.headers as Record<string, string>)['X-Tenant-Slug']).toBeUndefined();
  });

  it('forwards clean X-Forwarded-Host without port for custom domains without inventing a slug', async () => {
    const fetchMock = vi.fn(async () => new Response('# Custom Domain Stay\n', { status: 200 }));
    global.fetch = fetchMock as unknown as typeof fetch;

    const req = new Request('https://stayhillside.com:8443/llms.txt', {
      headers: { 'x-forwarded-host': 'stayhillside.com:8443, proxy.local' },
    });
    const res = await onRequestGet({
      request: req,
      env: { VITE_API_BASE_URL: 'https://api.atlaspms.in' },
    });

    expect(res.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.atlaspms.in/api/public/llms.txt');
    const headers = init.headers as Record<string, string>;
    expect(headers['X-Forwarded-Host']).toBe('stayhillside.com');
    expect(headers['X-Tenant-Slug']).toBeUndefined();
  });

  it('lets explicit ?slug= query param win over subdomain host', async () => {
    const fetchMock = vi.fn(async () => new Response('# Explicit Host\n', { status: 200 }));
    global.fetch = fetchMock as unknown as typeof fetch;

    const res = await onRequestGet({
      request: new Request('https://hillside.atlastays.com/llms.txt?slug=override-stay'),
      env: { API_BASE_URL: 'https://api.atlaspms.in' },
    });

    expect(res.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.atlaspms.in/api/public/llms.txt?slug=override-stay');
    const headers = init.headers as Record<string, string>;
    expect(headers['X-Tenant-Slug']).toBe('override-stay');
    expect(headers['X-Forwarded-Host']).toBe('hillside.atlastays.com');
  });

  it('returns 404 plain text when upstream returns 404', async () => {
    const fetchMock = vi.fn(async () => new Response('Tenant not found.', { status: 404 }));
    global.fetch = fetchMock as unknown as typeof fetch;

    const res = await onRequestGet({
      request: new Request('https://unknown-host.example/llms.txt'),
      env: { API_BASE_URL: 'https://api.atlaspms.in' },
    });

    expect(res.status).toBe(404);
    expect(res.headers.get('Content-Type')).toContain('text/plain');
    expect(await res.text()).toBe('Tenant llms.txt not found.');
  });

  it('prefers ATLAS_API_BASE_URL and accepts ?tenantSlug= query param', async () => {
    const fetchMock = vi.fn(async () => new Response('# Atlas Tenant\n', { status: 200 }));
    global.fetch = fetchMock as unknown as typeof fetch;

    const res = await onRequestGet({
      request: new Request('https://atlastays.com/llms.txt?tenantSlug=atlas'),
      env: {
        ATLAS_API_BASE_URL: 'https://custom-api.atlaspms.in/',
        API_BASE_URL: 'https://fallback-api.atlaspms.in',
      },
    });

    expect(res.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://custom-api.atlaspms.in/api/public/llms.txt?slug=atlas');
    expect((init.headers as Record<string, string>)['X-Tenant-Slug']).toBe('atlas');
  });
});
