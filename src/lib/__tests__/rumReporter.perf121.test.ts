import { describe, expect, it, vi, afterEach } from 'vitest';
import { buildGuestWebVitalPayload, sendGuestWebVitals } from '../rumReporter';

describe('PERF-121: Guest RUM reporter sends buildSha and tenantSlug', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('includes release buildSha and tenantSlug on guest web-vital payloads without query strings or guest PII', () => {
    const payload = buildGuestWebVitalPayload(
      { lcpMs: 1420, inpMs: 85, cls: 0.02, ttfbMs: 180 },
      '/homes/palm-villa/12?email=guest@example.com&phone=9999999999',
      'a1b2c3d',
      'Palm-Villa',
    );

    expect(payload).toEqual({
      portal: 'guest',
      routePath: '/homes/palm-villa/12',
      buildSha: 'a1b2c3d',
      tenantSlug: 'palm-villa',
      lcpMs: 1420,
      inpMs: 85,
      cls: 0.02,
      ttfbMs: 180,
    });
    expect(JSON.stringify(payload)).not.toContain('guest@example.com');
    expect(JSON.stringify(payload)).not.toContain('9999999999');
  });

  it('posts payload carrying buildSha and tenantSlug to /api/public/web-vitals', () => {
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchSpy);

    const payload = buildGuestWebVitalPayload({ lcpMs: 1800 }, '/search', 'deadbeef', 'atlas-showcase');
    sendGuestWebVitals('https://api.atlaspms.in/', payload);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://api.atlaspms.in/api/public/web-vitals');
    const parsed = JSON.parse(init.body);
    expect(parsed.portal).toBe('guest');
    expect(parsed.buildSha).toBe('deadbeef');
    expect(parsed.tenantSlug).toBe('atlas-showcase');
    expect(parsed.lcpMs).toBe(1800);
  });
});
